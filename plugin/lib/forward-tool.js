import { reportFailure } from './errors.js'
import { asksForwardSticker, asksToShowPick, declinesSticker } from './context.js'
import { CHAT_MAX_IMAGES } from './image-limits.js'
import { normalize } from './onebot.js'
import { canRead, ForwardReader } from './forward.js'

// The main model receives only turn-local choices. A tool argument never becomes a QQ resource ID.
export function forwardChoices(items, history, compare = false) {
  const quoted = items.map((x) => x.ref).filter((x) => x?.forward)
  const candidates = [
    ...(!quoted.length || compare ? history.filter((x) => x.forwardStatus && !x.mine) : []),
    ...quoted,
  ]
  const unique = new Map()
  for (const row of candidates) {
    if (row.mine || !row.mid || !row.id) continue
    unique.set(row.id, {
      id: row.id,
      mid: row.mid,
      uid: row.uid,
      nick: row.nick,
      ts: row.ts,
      quoted: quoted.includes(row),
      index: history.indexOf(row) + 1,
    })
  }
  return [...unique.values()].reverse()
}

function followUpWindow(text) {
  return /(?:这|刚才|上面|刚刚)(?:个|条|段|份)?(?:聊天记录|转发|合并消息|对话记录)/.test(text)
    && asksForwardSticker(text) ? 120000 : 30000
}

const retryPrompt = (text = '') => text === '[叫了你一声]' ||
  /^(?:你)?(?:再|重新)(?:好好)?(?:想想|想一想|想一下|想一次|考虑一下|选选|选一次|挑挑|试试|来一次)[啊呀吧呢嘛呗喵\s！？?!。]*$/.test(text.trim())

// A re-mention can resume an outstanding request for this exact package.
// Use the already filtered room history. Never infer a request from the forwarded content.
export function repeatedStickerRequest(db, m, history) {
  if (!m.group || !m.at || m.other || m.all || !m.ref?.forward || m.ref.mine ||
      m.ref.room !== m.room || !retryPrompt(m.rawText || m.text)) return
  const now = Date.now()
  let next
  for (let i = history.length - 1; i >= 0; --i) {
    const x = history[i]
    if (now - x.ts > 15 * 60000) break
    if (x.mine) {
      if (x.text.startsWith('[表情]')) {
        const sent = db.detail(x.id)
        if (sent.toUid === m.uid && sent.forwardSources?.includes(m.ref.id)) return
      }
      continue
    }
    if (x.uid === m.uid && !x.other && !x.all) {
      if (declinesSticker(x.text) || /^(?:算了|不用了|取消|别发了)/.test(x.text)) return
      if (x.quoteId === m.ref.id && !db.detail(x.id).replyRemoved) {
        if (asksForwardSticker(x.text)) return x.id
        if (x.at && next?.uid === x.uid && !next.quoteId && !next.other && !next.all &&
            next.ts - x.ts <= followUpWindow(next.text) && asksForwardSticker(next.text)) return next.id
        if (!retryPrompt(x.text)) return
      }
    }
    next = x
  }
}

// Bind a short follow-up only to the preceding human message in this room.
export function stickerContinuation(db, m, config) {
  if (!m.group || m.reply || m.other || m.all || m.poke || m.image || m.video || m.forwards) return
  const prev = db.one(
    'SELECT id,uid,ts FROM chat WHERE room=? AND id<? AND mine=0 ORDER BY id DESC LIMIT 1',
    m.room, m.seq,
  )
  const text = m.rawText || m.text
  const showPick = !asksForwardSticker(text) && asksToShowPick(text)
  if (!prev || prev.uid !== m.uid || Date.now() - prev.ts > (showPick ? 120000 : followUpWindow(text)) ||
      prev.id <= db.contextStart(m.room) || declinesSticker(text)) return
  const d = db.detail(prev.id)
  if (!d.at || !d.quoteId || d.memoryHidden || d.replyRemoved || d.quoteId >= prev.id) return
  const row = db.one('SELECT uid FROM chat WHERE id=? AND room=? AND mine=0', d.quoteId, m.room)
  if (!row || !db.detail(d.quoteId).forward ||
      !canRead(db, {room:m.room,target:m.target,uid:row.uid,seq:d.quoteId}, config, m.uid)) return
  if (showPick) {
    // "发出来" by itself may refer to anything. Require our immediately preceding
    // text reply about a sticker, addressed to this speaker and this one forward.
    const last = db.one('SELECT id,text FROM chat WHERE room=? AND id>? AND id<? AND mine=1 ORDER BY id DESC LIMIT 1',
      m.room, prev.id, m.seq)
    if (!last || !/(?:这张|那张|表情|斗图)/.test(last.text)) return
    const reply = db.detail(last.id)
    if (reply.memoryHidden || reply.art || reply.generated || reply.source !== prev.id || reply.toUid !== m.uid ||
        reply.forwardSources?.length !== 1 || reply.forwardSources[0] !== d.quoteId) return
    return { anchor: prev.id, id: d.quoteId, showPick: true }
  }
  return { anchor: prev.id, id: d.quoteId }
}

// A reply to our own review can refer to a different package than the most recent one.
// Resolve only the single source recorded on that delivered reply, never an ID from text.
export function reviewSource(db, m, config) {
  const ref = m.ref
  const link = m.stickerLink && stickerContinuation(db, m, config)
  if (m.stickerLink && (link?.anchor !== m.stickerLink.anchor || link?.id !== m.stickerLink.id)) return
  if (!link && (!ref?.mine || ref.room !== m.room || !ref.id || ref.id <= db.contextStart(m.room))) return
  const detail = db.detail(link?.anchor || ref.id)
  const ids = link ? [link.id] : detail.forwardSources || [detail.forwardSource]
  if (detail.memoryHidden || ids.length !== 1 || !Number.isSafeInteger(ids[0]) || ids[0] >= (link?.anchor || ref.id)) return
  const source = db.one(
    "SELECT id,mid,uid FROM chat WHERE id=? AND room=? AND mine=0 AND reason NOT IN ('工作','管理')",
    ids[0], m.room,
  )
  if (!source?.mid || !db.detail(source.id).forward ||
      !canRead(db, {room:m.room, target:m.target, uid:source.uid, seq:source.id}, config, m.uid)) return
  return { ...source, reaction: true }
}

export const readGuide =
  '\n需要转发原文时单独只输出一行：【读转发】1（用可补读列表中的实际编号替换 1）。问及其中的事先查看再答，对比时逐条核对。不确定请对方引用，勿猜。'
export const resultGuide = '\n按已有材料作答，勿透露工具编号，未读到的部分如实说明。'

export function forwardMenu(choices, who) {
  return choices?.length
    ? choices.map((x, i) => ({
        编号: x.number ?? i + 1,
        来源: x.quoted ? '本轮引用' : '近期对话第' + x.index + '条',
        转发者: who(x.uid, x.nick),
        时间: new Date(x.ts).toLocaleTimeString('zh-CN', { hour12: false }),
      }))
    : undefined
}

// Only the live turn holds QQ descriptors. Rows carry page-local attachment numbers.
export async function attachForward(turn, source, result, images) {
  const value = {
    来源: source.current ? '本轮消息 ' + source.id : source.quoted ? '本轮引用' : '近期对话第' + source.index + '条',
    转发者: source.uid,
    内容: result.rows,
    限制: result.meta.reason || undefined,
  }
  const pack = { id: source.id, number: source.number, value, result }
  turn.results.push(pack)
  await fillForward(pack, images, turn)
  return value
}

export async function fillForward({id, value, result}, images, turn = {}) {
  const {reader, pending, meta} = result
  if (!pending?.length || images.length >= CHAT_MAX_IMAGES) return
  const start = Date.now()
  reader.signal = AbortSignal.any([reader.parentSignal, AbortSignal.timeout(150000)])
  let budget = CHAT_MAX_IMAGES - images.length
  while (pending.length && budget > 0) {
    const part = pending[0]
    const {unit, row} = part
    try {
      reader.guard()
      if (unit.video && !part.frames) {
        if ((turn.pageVideos || 0) >= 2) break
        turn.pageVideos = (turn.pageVideos || 0) + 1
      }
      part.frames ??= await reader.media(unit)
      reader.guard()
      if (unit.nativeVideo) {
        row.内容 = unit.body
        reader.readable = true
        pending.shift()
        continue
      }
      if (!part.frames?.length) throw Error('无画面')
      const startIndex = (part.sent || 0) + 1
      const total = startIndex - 1 + part.frames.length
      row.内容 = unit.body
      row.附图 = part.frames.splice(0, budget).map(bytes => images.push(bytes))
      budget -= row.附图.length
      part.sent = startIndex - 1 + row.附图.length
      if (total > 1) {
        const range = startIndex === part.sent ? startIndex : startIndex + '–' + part.sent
        row.内容 += '（' + (unit.video ? '画面' : '分段') + range + '/' + total +
          (part.frames.length ? '，下页继续' : '') + '）'
      }
      reader.readable = true
      if (part.frames.length) break
    } catch (error) {
      reader.parentSignal.throwIfAborted()
      reader.validateRequest?.()
      row.内容 = unit.body + '（未能读取）'
      reader.fault(unit.video ? '部分视频不可读' : '部分图片不可读', error)
      budget--
      if (reader.signal.aborted) {
        reader.fault('转发读取超时')
        pending.shift()
        break
      }
    }
    pending.shift()
  }
  reader.validateRequest?.()
  meta.ms += Date.now() - start
  meta.reason = [...reader.problems].join('、') || null
  value.限制 = meta.reason || undefined
  meta.status = !reader.readable && !pending.length ? '未读到内容' :
    meta.reason || pending.length ? '部分已读' : '已阅读'
  reader.reportFaults?.(meta.status !== '未读到内容')
  reader.db.explain(id, { forward: { ...meta, readAt: Date.now() } })
}

export async function readForward(fish, job, request, source, config, mode, incoming) {
  const { db, bridge } = fish
  const { room, target } = request
  const signal = job.controller.signal
  const bot = bridge.self,
    session = bridge.session
  const seq = source.id
  job.forwardSource = seq
  const valid = () => {
    signal.throwIfAborted()
    if (
      !fish.alive ||
      bridge.self !== bot ||
      bridge.session !== session ||
      room !== bot + ':' + target ||
      db.memoryMode(room) !== mode ||
      fish.muted(room) ||
      !canRead(db, request, config) ||
      !canRead(db, { room, target, uid: source.uid, seq }, config, request.uid)
    )
      return false
    return !!db.one(
      `SELECT 1 FROM chat c JOIN dialogue d ON d.id=c.id
       WHERE c.id=? AND c.room=? AND c.mid=? AND c.uid=? AND c.mine=0
       AND c.reason NOT IN ('工作','管理') AND json_type(d.data,'$.forward')='object'`,
      seq,
      room,
      source.mid,
      source.uid,
    )
  }
  const guard = () => {
    if (!valid()) job.controller.abort()
    signal.throwIfAborted()
  }
  guard()
  const prior = db.detail(seq).forward
  const start = Date.now()
  if (!source.reaction)
    db.explain(seq, { forward: { status: incoming ? '阅读中' : '补读中', reason: null, readAt: start } })
  let saved = false
  try {
    let result, readError,
      failure = 'QQ 未能找回原消息，可能已过期或被清理。'
    try {
      if (incoming) {
        result = await new ForwardReader(fish, incoming, signal, guard).run()
      } else {
        const mid = source.mid
        const raw = await bridge.action('get_msg', {
          message_id: Number.isSafeInteger(+mid) && String(+mid) === mid ? +mid : mid,
        })
        guard()
        if (raw && String(raw.message_id) === mid && (raw.self_id == null || String(raw.self_id) === bot)) {
          const data = normalize(
            { ...raw, post_type: 'message', user_id: raw.user_id ?? raw.sender?.user_id },
            bot,
          )
          if (data?.uid === source.uid && data.room === room && data.mid === mid) {
            failure = '找到了原消息，但 QQ 没有返回可读取的转发内容。'
            if (data.forwards?.length) {
              const reader = new ForwardReader(fish, { ...data, seq }, signal, guard)
              result = await reader.run()
            }
          } else failure = '原消息的会话或发送人不匹配，已停止补读。'
        }
      }
    } catch (error) {
      guard()
      readError = error
      if (/超时|timeout/i.test(error?.message || '')) failure = 'QQ 回查原消息超时，请稍后重试。'
    }
    guard()
    if (!result) reportFailure(db, '合并转发', failure, readError, signal)
    result ??= { images: [], meta: { status: '未读到内容', reason: failure, ms: Date.now() - start } }
    // Reuse the quoted review for context. Do not download its media or change its read receipt.
    if (source.reaction) return { textParts: result.textParts || [], meta: result.meta }
    // Do not persist the transfer body, attachment buffers or prior generated summaries here.
    db.explain(seq, { forward: { ...result.meta, summary: null, model: null, readAt: Date.now() } })
    saved = true
    return result
  } finally {
    if (!source.reaction && !saved && db.db.isOpen && db.detail(seq).forward?.readAt === start)
      db.explain(seq, {
        forward: { status: prior.status, reason: prior.reason || null, readAt: prior.readAt || null },
      })
  }
}
