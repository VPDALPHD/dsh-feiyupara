import { setTimeout as delay } from 'node:timers/promises'
import { readPicture } from './chat-images.js'
import { normalize } from './onebot.js'
import { qqBytes } from './media.js'
import { mediaType } from './store.js'
import { quoted } from './profiles.js'
import { digest } from './catalog.js'

// Only actual QQ reply segments can create a binding. Keep media promises local
// to this incoming message, shared by the parallel judge and reply paths.
const sources = new WeakMap()
const bounded = (promise, ms) => Promise.race([promise, delay(ms, undefined, { ref: false })])
const ownLabel = (x) => (x.mine ? '你自己' : null)
const imagesOf = (m) => m?.chatPictures || m?.pictures || []

function permitted(fish, x, state) {
  const { db, bridge } = fish
  if (
    !fish.alive ||
    !db.db.isOpen ||
    db.config !== state.config ||
    bridge.self !== state.bot ||
    bridge.session !== state.session ||
    db.contextStart(x.room) !== state.floor ||
    !x.room.startsWith(state.bot + ':') ||
    x.seq <= state.floor
  )
    return false
  const detail = db.detail(x.seq)
  if (
    detail.replyRemoved ||
    detail.memoryHidden ||
    !db.one('SELECT 1 FROM chat WHERE room=? AND id=?', x.room, x.seq)
  )
    return false
  const r = x.ref
  if (!r) return true
  if (db.config.blocked.includes(r.uid) || r.room !== x.room || r.mid !== x.reply) return false
  return (
    r.remote ||
    (r.id > state.floor &&
      r.id < x.seq &&
      !db.detail(r.id).memoryHidden &&
      !!db.one(
        "SELECT 1 FROM chat WHERE id=? AND room=? AND mid=? AND uid=? AND reason NOT IN ('工作','管理')",
        r.id,
        x.room,
        x.reply,
        r.uid,
      ))
  )
}

async function bind(fish, x, s) {
  const { db } = fish
  let remote
  if (!x.ref && x.quoteLookup) {
    remote = await bounded(x.quoteLookup, 2400)
    if (
      !remote ||
      !permitted(fish, x, s) ||
      remote.room !== x.room ||
      remote.mid !== x.reply ||
      db.config.blocked.includes(remote.uid) ||
      remote.forwards ||
      /^\s*\/dsh(?:\s|$)/i.test(remote.text)
    )
      return
    if (s.floor) {
      const boundary = db.one('SELECT ts FROM chat WHERE room=? AND id=?', x.room, s.floor)
      if (!boundary || !(remote.ts > boundary.ts)) return
    }
    x.ref = {
      uid: remote.uid,
      nick: remote.nick,
      mine: remote.uid === s.bot,
      room: x.room,
      mid: x.reply,
      remote: true,
      text: remote.text,
      ...(remote.txtFiles ? {txtFiles: remote.txtFiles} : {}),
      ts: remote.ts,
    }
    db.explain(x.seq, { quoteUid: remote.uid, quoteMine: x.ref.mine })
  }
  const r = x.ref
  if (!r || !permitted(fish, x, s)) return
  const meta = r.remote ? {} : db.detail(r.id)
  const entry = fish.sight.entries.get(r.id)
  const pics = remote ? imagesOf(remote) : entry?.pictures || []
  s.pics = pics
  s.art = meta.art
  s.count =
    Number(meta.photoCount) ||
    pics.length ||
    r.text?.match(/\[(?:图片|动画表情)\]/g)?.length ||
    (meta.art || meta.geometry ? 1 : 0)
  s.entry = entry
  r.pictureCount = s.count
  r.originalMentions = remote?.atTargets || meta.atTargets || meta.mentions?.map((id) => ({ id }))
  if (!r.originalMentions?.length && meta.mention) r.originalMentions = [{ id: meta.mention }]
}
export async function prepareQuotes(fish, items, signal) {
  await Promise.all(
    items
      .filter((x) => x.reply && !x.probe)
      .map(async (x) => {
        if (!sources.has(x)) {
          const s = {
            config: fish.db.config,
            bot: fish.bridge.self,
            session: fish.bridge.session,
            floor: fish.db.contextStart(x.room),
            frames: new Map(),
          }
          sources.set(x, s)
          s.ready = bind(fish, x, s)
        }
        const s = sources.get(x)
        await s.ready
        signal.throwIfAborted()
        if (!permitted(fish, x, s)) throw new Error('引用消息已失效')
      }),
  )
}

async function fetchAlbum(fish, x, s) {
  const r = x.ref
  if (!r.id || !/^-?\d+$/.test(r.mid) || !Number.isSafeInteger(+r.mid)) return []
  const raw = await bounded(fish.bridge.action('get_msg', { message_id: Number(r.mid) }), 2200)
  if (
    !raw ||
    !permitted(fish, x, s) ||
    String(raw.message_id) !== r.mid ||
    (raw.self_id != null && String(raw.self_id) !== s.bot)
  )
    return []
  const restored = normalize(
    { ...raw, post_type: 'message', user_id: raw.user_id ?? raw.sender?.user_id },
    s.bot,
    { history: true },
  )
  return restored?.room === x.room && restored.uid === r.uid && !restored.forwards ? imagesOf(restored) : []
}

async function frame(fish, x, s, slot) {
  const ctrl = AbortSignal.timeout(4600)
  let bytes
  if (!slot) {
    if (s.entry?.preview) return s.entry.preview
    if (s.entry?.animated) bytes = s.entry.animated
    if (!bytes && s.art)
      try {
        bytes = Buffer.from(fish.db.art(s.art).bytes)
      } catch {}
  }
  if (!bytes && s.pics[slot]) bytes = await qqBytes(s.pics[slot], ctrl).catch(() => null)
  if (!bytes && !x.ref.remote && permitted(fish, x, s)) {
    s.album ??= fetchAlbum(fish, x, s).catch(() => [])
    const pic = (await s.album)[slot]
    if (pic) bytes = await qqBytes(pic, ctrl)
  }
  if (bytes && mediaType(bytes) && permitted(fish, x, s)) return (await fish.still(bytes, ctrl)).bytes
}
async function picture(fish, x, s, slot, small) {
  const thumb = () => (x.ref.id ? readPicture(fish.db, x.room, x.ref.id, slot)?.bytes : undefined)
  const preview = small && thumb()
  if (preview) return preview
  if (!s.frames.has(slot))
    s.frames.set(
      slot,
      frame(fish, x, s, slot).catch(() => null),
    )
  const bytes = await bounded(s.frames.get(slot), small ? 1650 : 4800)
  if (!permitted(fish, x, s)) return
  if (!bytes) return thumb()
  if (!small) return bytes
  return (
    thumb() ||
    (await bounded(
      fish.chatImages.encode(digest(bytes), bytes).catch(() => thumb()),
      1400,
    ))
  )
}

// Each original is read once per request, including when several people reply
// to it. Preserve slot numbers if a middle picture fails, never borrow a neighbour.
export function quoteAlbum(fish, items) {
  const albums = new Map()
  const present = new Set(items.map(x => x.seq))
  for (const x of items) {
    const s = sources.get(x)
    if (!s?.count || x.ref?.forward || present.has(x.ref?.id) || !permitted(fish, x, s)) continue
    if (!albums.has(x.reply)) albums.set(x.reply, { s, x, ids: [] })
    albums.get(x.reply).ids.push(x.seq)
  }
  const slots = []
  for (const album of albums.values()) {
    for (let slot = 0; slot < album.s.count; slot++) slots.push({ ...album, slot })
  }
  return slots
}

export async function quotePictures(fish, slots, signal, limit) {
  const out = []
  // Drain at most one page. Limit concurrent original downloads and preserve source slots.
  const page = slots.splice(0, limit)
  for (let i = 0; i < page.length; i += 3) {
    signal.throwIfAborted()
    const batch = await Promise.all(page.slice(i, i + 3).map(async ({ x, s, slot, ids }) => {
      if (!permitted(fish, x, s)) throw Error('引用消息已失效')
      const bytes = await picture(fish, x, s, slot, false)
      s.frames.delete(slot)
      signal.throwIfAborted()
      if (!permitted(fish, x, s)) throw Error('引用消息已失效')
      if (bytes) return { bytes, slot, ids, ref: x.ref }
    }))
    out.push(...batch.filter(Boolean))
  }
  return out
}
export function describeQuote(x, who, media, small = false) {
  if (!x.reply) return quoted(x.ref, who, small ? 220 : 280)
  const r = x.ref
  if (!r) return { 状态: '引用原文未取到，勿猜' }
  const count = r.pictureCount
  const attached = media.filter((p) => p.ids.includes(x.seq)).length
  const text = r.text || ''
  return {
    原作者: ownLabel(r) || who(r.uid, r.nick),
    原消息序号: r.id,
    原文: small && text.length > 380 ? text.slice(0, 290) + '…（节选）…' + text.slice(-82) : text,
    原文提及: r.originalMentions?.length
      ? r.originalMentions
          .slice(0, 8)
          .map((t) =>
            t.id === 'all'
              ? '全体'
              : t.id === x.room.split(':')[0]
                ? '你自己'
                : t.id
                  ? who(t.id, t.name)
                  : '其他人',
          )
      : undefined,
    图片总数: count || undefined,
    画面: count > attached ? '未附' + (count - attached) + '张，勿猜未见部分' : undefined,
  }
}
export async function wakePreview(fish, x) {
  const thumb = readPicture(fish.db, x.room, x.seq, 0)
  const bytes = x.preview || x.cached
  if (!bytes && !thumb) return
  x.wakePreview =
    thumb?.bytes ||
    (await bounded(
      fish.chatImages.encode(digest(bytes), bytes).catch(() => null),
      1300,
    ))
}
