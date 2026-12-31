import { recordAction } from './actions.js'
import { closedPlan } from './memory-threads.js'
import { allowed, clean, qq } from './config.js'
import { norm, secret, day, similarity } from './cues.js'
import { people, personCode, publicName } from './profiles.js'
import { stickerPlan } from './context.js'

import {
  initIntentions,
  safeSource,
  useful,
  cleanIdea,
  publicIdea,
  schedule,
  expiry,
  openChat,
  plans,
  capacity,
  overlap,
  canRoute,
  currentPlan,
  forRoom,
  refusal,
  localTime,
} from './intent.js'

// Plans are deliberately separate from facts and relationship profiles.
// Keeping references instead of copies lets removal of either message invalidate it.
export function initReunions(db) {
  db.db.exec(`CREATE TABLE IF NOT EXISTS reunions (
    source INTEGER PRIMARY KEY, room TEXT NOT NULL, uid TEXT NOT NULL, clue INTEGER NOT NULL,
    art INTEGER NOT NULL DEFAULT 0, occasion TEXT NOT NULL, idea TEXT NOT NULL,
    created INTEGER NOT NULL, expires INTEGER NOT NULL, shown INTEGER NOT NULL DEFAULT 0,
    sent INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS reunions_for_member ON reunions(room,uid,sent,expires);
  CREATE INDEX IF NOT EXISTS reunions_by_clue ON reunions(clue);
  CREATE INDEX IF NOT EXISTS reunions_by_art ON reunions(art);
  CREATE INDEX IF NOT EXISTS reunions_expiry ON reunions(expires);
  CREATE TRIGGER IF NOT EXISTS forget_reunion AFTER DELETE ON chat BEGIN
    DELETE FROM reunions WHERE source=old.id OR clue=old.id;
  END;
  CREATE TRIGGER IF NOT EXISTS forget_reunion_art AFTER DELETE ON art BEGIN
    DELETE FROM reunions WHERE art=old.id;
  END;
  CREATE TRIGGER IF NOT EXISTS hide_reunion_art AFTER UPDATE OF enabled ON art WHEN new.enabled=0 BEGIN
    DELETE FROM reunions WHERE art=old.id;
  END;`)
  initIntentions(db)
}

export const future =
  /等.{0,18}(?:回|来|上|到|下|出|好|醒|了|完|开|再)|回头|下次|到时候|届时|回来|再见到|说好|约好|约定|答应|留着|留给|改天|有空|关机|下线|维护|考试|比赛|生日|出差|放假|面试|出发|休假|请假|闭关|不在|忙完|上线|醒来|稍后|晚点|明[早晚天]|今晚|一会儿/
export const declinesCollection = (m) =>
  /(?:别|不要|不许|禁止|不准|不能|不可以|不让|勿).{0,5}(?:偷|存图|存这|保存|收藏|转发|外传|拿图)/.test(
    m.rawText || m.text || '',
  )
const hh = (ts) =>
  new Date(ts).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
function lines(db, room, before, now) {
  const recent = `SELECT c.id,c.ts,c.uid,c.nick,c.text,json_extract(d.data,'$.mentions') mentions,
    json_extract(d.data,'$.quoteUid') quoteUid
    FROM chat c LEFT JOIN dialogue d ON d.id=c.id
    WHERE c.room=? AND c.id>? AND c.id<=? AND c.ts>=? AND ${safeSource}`
  const start = db.contextStart(room)
  const main = db.all(recent + ' ORDER BY c.id DESC LIMIT 480', room, start, before, now - day)
  // A fast group may have filled the entire window since the owner spoke.
  if (main.length === 480 && db.config.owner)
    main.push(
      ...db.all(
        recent + ' AND c.uid=? ORDER BY c.id DESC LIMIT 48',
        room,
        start,
        main.at(-1).id - 1,
        now - day,
        db.config.owner,
      ),
    )
  return main
}

// Only names unambiguously attested in this group, QQ mentions, or the actual
// author can be a target. The model gets the same short codes used for attribution.
function cast(db, m) {
  const bot = m.room.split(':')[0]
  const records = db.all(
    `WITH recent AS (
       SELECT c.uid,c.nick,c.id FROM chat c LEFT JOIN dialogue d ON d.id=c.id
       WHERE c.room=? AND c.id>? AND c.id<=? AND ${safeSource} ORDER BY c.id DESC LIMIT 3000
     )
     SELECT r.uid,r.nick,p.alias,max(r.id) lastId FROM recent r
     LEFT JOIN qq_profiles p ON p.uid=r.uid AND p.bot=?
     GROUP BY r.uid ORDER BY lastId DESC`,
    m.room,
    db.contextStart(m.room),
    m.seq,
    bot,
  )
  const valid = (uid) => qq(uid) && uid !== bot && !db.config.blocked.includes(uid)
  const names = new Map(),
    aliases = {},
    nick = new Map()
  const add = (s, uid) => {
    const key = norm(s)
    if (
      key.length < 2 ||
      key.length > 26 ||
      secret.test(s) ||
      /朋友|群友|成员|管理员|系统|主人|主子|饲主/.test(key)
    )
      return
    names.set(key, names.has(key) && names.get(key) !== uid ? '' : uid)
  }
  for (const r of records) {
    if (!valid(r.uid)) continue
    if (secret.test(r.nick)) r.nick = '朋友'
    nick.set(r.uid, publicName(r.nick))
    if (r.alias && !secret.test(r.alias)) aliases[r.uid] = r.alias
    add(r.nick, r.uid)
    if (r.alias) add(r.alias, r.uid)
  }
  const who = people(db.config, records, aliases)
  return { valid, names, nick, who }
}

export const laterGuide =
  '旁听也可起意，只在很想关心、追进展或留梗时附一行【约定】clue=当前id或本群旧话序号 | target=涉及对象短码 | idea=你的打算和缘由 | when=return | audience=here。return 等本人，topic 还需话题吻合，time 另填七天内 at=YYYY-MM-DD HH:mm 或 afterMinutes=正整数。here 留本会话（图仅限此），private 本人私聊，person 跨会话须加适合公开的 portable，不含来源、原话和私事。别代传、承诺必达、写指令或短码到想法里。'

// Never serialize raw rows selected by the long-range local association scan.
// Old events may contribute a controlled topic cue, not a second transcript.
const eventLabels=[
  [/维护|检修/,'在维护'], [/出差|出发|旅途/,'出行'], [/考试|备考/,'考试'],
  [/请假|休假|放假/,'休假'], [/生日|生辰/,'生日'], [/比赛|参赛/,'比赛'],
  [/面试/,'面试'], [/睡觉|休息|醒来|睡醒/,'休息'], [/关机|下线|闭关|不在/,'暂离'],
  [/回来|上线|回群/,'回来'], [/忙完|下班/,'忙完'], [/说好|约好|约定|答应/,'约定'],
  [/留着|留给|下次|以后|回头|有空|改天/,'下次互动'],
]
function eventTags(text) {
  if(!text || secret.test(text) || /没|不再|并非|不是|取消|别再/.test(text))return
  return eventLabels.filter(([rx])=>rx.test(text)).map(([,label])=>label).slice(0,2).join('、') || undefined
}
export function sceneHints(frame,history=[],items=[],seen=new Set()) {
  if (!frame?.view?.length) return
  const current=new Set(items.map(x=>x.seq))
  const hints=[]
  for(const line of frame.view){
    const id=line.序号
    if(seen.has(id)) continue
    const index=history.findIndex(x=>x.id===id)
    const here=current.has(id)
    const label=eventTags(line.原话)
    if(!here && index<0 && !label)continue
    seen.add(id)
    if(frame.brief && here && line.涉及对象.length<2){
      hints.push({序号:id})
      continue
    }
    hints.push({序号:id,线索:here?'本轮':index>=0?'历史第'+(index+1)+'条':label,
      时间:here||index>=0?undefined:line.时间,说话者:here?undefined:line.说话者,涉及对象:line.涉及对象})
  }
  return hints.length?hints:undefined
}

export function formatSceneHints(hints) {
  if (!Array.isArray(hints) || !hints.length) return ''
  return hints
    .map((h) => {
      if (typeof h === 'string') return `- ${h}`
      if (!h || typeof h !== 'object') return ''
      if (h.序号 != null) {
        const meta = [h.时间, h.线索].filter(Boolean).join(' · ')
        const parts = [`#${h.序号}${meta ? `（${meta}）` : ''}`]
        if (h.说话者) parts.push(`说话者：${h.说话者}`)
        if (Array.isArray(h.涉及对象) && h.涉及对象.length) parts.push(`涉及：${h.涉及对象.join('、')}`)
        return `- ${parts.join(' ')}`
      }
      const fallback = [h.主题 || h.摘要, h.进展].filter(Boolean).join('：')
      return fallback ? `- ${fallback}` : ''
    })
    .filter(Boolean)
    .join('\n')
}

// Most messages need only the author and structured QQ references. Use the
// wider scene only when recovering who an older story or collected picture concerns.
function currentFrame(db, m, now) {
  const text = clean(m.rawText || m.text, 200)
  if (!useful(text) || m.poke || m.all || m.imageOnly || refusal.test(text)) return
  const bot = m.room.split(':')[0]
  const ids = [
    ...new Set(
      [m.uid, ...(m.mentions || []), m.ref?.uid].filter(
        (u) => qq(u) && u !== bot && !db.config.blocked.includes(u),
      ),
    ),
  ].slice(0, 5)
  const who = people(db.config, [m, m.ref])
  const row = { id: m.seq, ids, uid: m.uid, text, ts: now }
  return {
    room: m.room,
    through: m.seq,
    rows: [row],
    names: new Map(),
    brief: true,
    view: [{ 序号: m.seq, 时间: hh(now), 说话者: who(m.uid), 原话: text, 涉及对象: ids.map((u) => who(u)) }],
  }
}
export function sceneFrame(db, m, hasImage = false, now = Date.now()) {
  if (
    !openChat(db, m) ||
    !db.canLearn(m.room) ||
    !db.config.learn ||
    m.declined ||
    m.poke ||
    m.all ||
    (hasImage && declinesCollection(m)) ||
    refusal.test(m.rawText || m.text)
  )
    return
  if (!hasImage && (!m.group || !future.test(m.rawText || m.text))) return currentFrame(db, m, now)
  const roster = cast(db, m)
  const rows = []
  for (const r of lines(db, m.room, m.seq, now)) {
    if (!roster.valid(r.uid) || !useful(r.text)) continue
    const text = clean(r.text.replace(/\s*\[(?:图片描述|收到表情) · .+$/u, ''), 200)
    const mentions = r.mentions ? JSON.parse(r.mentions) : []
    const named = new Set((Array.isArray(mentions) ? mentions : []).map(String).filter(roster.valid))
    if (r.quoteUid && roster.valid(String(r.quoteUid))) named.add(String(r.quoteUid))
    if (/^\[(?:图片|动画表情|表情\d*|其他消息|视频|分享卡片)\]$/.test(text) && !named.size) continue
    const hint = future.test(text)
    if (!hint && !named.size && rows.length >= 8 && now - r.ts > 2 * 3600000 && r.uid !== db.config.owner)
      continue
    const plain = norm(text)
    for (const [name, uid] of roster.names) if (uid && plain.includes(name)) named.add(uid)
    const others = [...named].filter((x) => x !== r.uid).slice(0, 4)
    if (r.id !== m.seq && !hint && !others.length && (plain.length < 4 || rows.length >= 6)) continue
    const ids = [...others, r.uid]
    rows.push({
      id: r.id,
      text,
      ids,
      uid: r.uid,
      ts: r.ts,
      score:
        (hint ? 5 : 0) +
        (others.length ? 6 : 0) +
        (r.uid === db.config.owner ? 1 : 0) +
        (r.id === m.seq ? 14 : 0) +
        1 / (1 + (now - r.ts) / 3600000),
    })
  }
  if (!rows.length) return
  const chosen = rows
    .sort((a, b) => b.score - a.score || b.id - a.id)
    .slice(0, 6)
    .sort((a, b) => a.id - b.id)
  return {
    room: m.room,
    through: m.seq,
    rows: chosen,
    names: roster.names,
    view: chosen.map((x) => ({
      序号: x.id,
      时间: hh(x.ts),
      说话者: roster.who(x.uid),
      原话: x.text,
      涉及对象: x.ids.map((uid) => roster.who(uid, roster.nick.get(uid))),
    })),
  }
}

export function laterSpec(raw) {
  if (!raw || typeof raw !== 'object' || !Number.isSafeInteger(Number(raw.clue)) || Number(raw.clue) <= 0)
    return
  const timing = schedule(raw)
  const idea = cleanIdea(raw.idea)
  const audience = raw.audience ?? 'here'
  if (!timing || !idea || !['here', 'private', 'person'].includes(audience)) return
  const target = String(raw.target || '')
    .trim()
    .toLowerCase()
    .match(/(?:^|\[)([a-f\d]{10})\]?$/)?.[1]
  if (target)
    return {
      clue: Number(raw.clue),
      target,
      ...timing,
      idea,
      audience,
      portable: audience === 'person' ? publicIdea(raw.portable) : '',
    }
}
// Some models say the plan out loud but omit the optional structured field.
// Recover only their own specific intention, with an unambiguous third person.
export function spokenPlan(frame, lines) {
  const text = clean(lines?.join(' '), 126)
  if (!frame || !useful(text) || /[?？]|不(?:想|会|要|打算|准备|给)|算了|开玩笑的|别发|转告|提醒/.test(text))
    return
  if (
    !/(?:等|下次|回头).{0,20}(?:回来|来[了时]|上线|上来|露面|醒|冒泡|忙完|出现|见[到面]|回群|出关|露头).{0,28}(?:给|发|逗|气|笑|送|拿|看|玩|吓|炫耀)/.test(
      text,
    )
  )
    return
  const plain = norm(text)
  const named = new Set(
    [...frame.names].filter(([name, uid]) => uid && plain.includes(name)).map(([, uid]) => uid),
  )
  const clues = frame.rows.filter(
    (r) => future.test(r.text) && r.ids.length === 2 && (!named.size || named.has(r.ids[0])),
  )
  if (
    new Set(clues.map((x) => x.ids[0])).size !== 1 ||
    named.size > 1 ||
    (!named.size && !/他|她|它/.test(text))
  )
    return
  const clue = clues.at(-1)
  return laterSpec({ clue: clue.id, when: 'return', target: personCode(clue.ids[0]), idea: text })
}

export function rememberLater(db, m, frame, spec, art = 0, now = Date.now()) {
  if (
    !spec ||
    !frame ||
    !openChat(db, m) ||
    m.declined ||
    !db.canLearn(m.room) ||
    !db.config.learn ||
    frame.room !== m.room ||
    frame.through < m.seq ||
    (art && (!db.config.collect || declinesCollection(m)))
  )
    return
  const ref = frame.rows.find((x) => x.id === spec.clue)
  if (!ref || Math.min(m.seq, ref.id) <= db.contextStart(m.room)) return
  const matches = ref.ids.filter((u) => personCode(u) === spec.target)
  if (matches.length !== 1) return
  const uid = matches[0]
  const bot = m.room.split(':')[0]
  if (
    !qq(uid) ||
    uid === bot ||
    db.config.blocked.includes(uid) ||
    (spec.when === 'time' && !(spec.dueAt > now && spec.dueAt <= now + 7 * day)) ||
    (spec.audience === 'private' && (!allowed(db.config, 'p:' + uid) || (art && m.group)))
  )
    return
  const source = db.one(
    `SELECT c.ts,c.uid,c.text,json_extract(d.data,'$.art') art FROM chat c LEFT JOIN dialogue d ON c.id=d.id
     WHERE c.room=? AND c.id=? AND ${safeSource}`,
    m.room,
    m.seq,
  )
  const clue = db.one(
    `SELECT c.uid,c.text FROM chat c LEFT JOIN dialogue d ON c.id=d.id
     WHERE c.room=? AND c.id=? AND ${safeSource}`,
    m.room,
    ref.id,
  )
  if (
    !source ||
    source.uid !== m.uid ||
    !clue ||
    db.config.blocked.includes(clue.uid) ||
    !useful(source.text) ||
    !useful(clue.text) ||
    (art && (source.art !== art || !db.one('SELECT 1 FROM art WHERE id=? AND enabled=1', art)))
  )
    return
  if (refusal.test(source.text) || db.detail(m.seq).intentionChange) return
  const portable = !art && spec.audience === 'person' ? publicIdea(spec.portable, source.text, clue.text) : ''
  const audience = portable ? 'person' : spec.audience === 'private' ? 'private' : 'here'
  const dueAt = spec.dueAt || 0
  // A picture may arrive hours after a text-only intention. Enrich the same
  // encounter instead of scheduling two jokes for the same person and event.
  const prior = db.one(
    `SELECT source,clue,art,sent,state,audience,edited FROM reunions WHERE room=? AND uid=? AND expires>? AND watch=0
    AND (clue=? OR (art<>0 AND art=?)) ORDER BY sent DESC,art DESC LIMIT 1`,
    m.room,
    uid,
    now,
    ref.id,
    art,
  )
  if (
    prior &&
    (prior.sent ||
      prior.state !== 'open' ||
      prior.edited ||
      prior.art ||
      !art ||
      (prior.audience === 'private' && m.group))
  )
    return
  if (
    !prior &&
    (!capacity(db, bot, uid, now) ||
      db
        .all(
          `SELECT idea FROM reunions WHERE room GLOB ? AND uid=? AND state='open' AND sent=0 AND expires>?`,
          bot + ':*',
          uid,
          now,
        )
        .some((r) => similarity(r.idea, spec.idea) > 0.65))
  )
    return
  const expires = expiry(spec.when, dueAt, now)
  const wrote = prior
    ? db.run(
        `UPDATE OR IGNORE reunions SET source=?,art=?,occasion=?,idea=?,created=?,expires=?,shown=0,
        audience=?,portable=?,dueAt=?,revision=revision+1
        WHERE source=? AND sent=0 AND art=0`,
        m.seq,
        art,
        spec.when,
        spec.idea,
        now,
        expires,
        audience,
        portable,
        dueAt,
        prior.source,
      )
    : db.run(
        `INSERT OR IGNORE INTO reunions(source,room,uid,clue,art,occasion,idea,created,expires,audience,portable,dueAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        m.seq,
        m.room,
        uid,
        ref.id,
        art,
        spec.when,
        spec.idea,
        now,
        expires,
        audience,
        portable,
        dueAt,
      )
  if (wrote.changes) {
    recordAction(db,m.room,m.seq,'互动计划',dueAt?'已记下，预计 '+localTime(dueAt)+' 左右找机会聊':'已记下，等待合适场景')
    db.explain(m.seq, { later: { clue: ref.id, art, when: spec.when, audience, dueAt } })
    db.log(
      '惦记',
      art
        ? '为下次互动留了表情 #' + art
        : dueAt
          ? '想在 ' + localTime(dueAt) + ' 左右找人聊聊'
          : '记下一个以后再聊的想法',
    )
    return true
  }
}

// Read-only rooms can refer to an existing idea, but must not write new memories
// or change its persisted status. Keep dismissals local to this running instance.
const readonlySeen = new WeakMap()
function hiddenInSession(db, r, now) {
  const map = readonlySeen.get(db)
  const value = map?.get(r.source)
  return !!(value && value.revision === r.revision && value.until > now)
}
// A mention or matching nickname is never evidence that the intended person arrived.
export function recallLater(db, m, now = Date.now(), source) {
  if (
    !openChat(db, m) ||
    m.poke ||
    m.all ||
    m.declined ||
    m.changedPlan ||
    (!m.at && !m.ref?.mine && (m.other || m.reply)) ||
    !useful(m.rawText || m.text) ||
    refusal.test(m.rawText || m.text)
  )
    return
  const bot = m.room.split(':')[0]
  return plans(
    db,
    bot,
    `r.uid=? AND r.source<? AND r.clue<? AND r.edited<? AND r.watch=0
    AND r.dueAt<=? AND (r.shown=0 OR r.shown<?)`,
    [m.uid, m.seq, m.seq, m.seq, now, now - 20 * 60000],
    now,
  )
    .filter(
      (r) =>
        (!source || source === r.source) &&
        !closedPlan(db,r) &&
        !hiddenInSession(db, r, now) &&
        canRoute(db, r, m.room) &&
        (!r.art ||
          (db.roomConfig(m.room).stickers &&
            r.last < now - 120000 &&
            stickerPlan(db.config, m, '闲聊', [], 1, true).reunion &&
            m.incomingArt !== r.art)) &&
        (r.occasion !== 'return' || r.sender !== m.uid || now - r.created >= 10 * 60000),
    )
    .map((row) => {
      const r = forRoom(row, m.room)
      const n = overlap(m.rawText || m.text, r.idea + ' ' + r.original)
      return { ...r, overlap: n, score: (r.occasion === 'time' ? 3 : r.occasion === 'return' ? 2 : 0) + n }
    })
    .sort((a, b) => b.score - a.score || b.created - a.created)[0]
}

export function laterView(r) {
  if (!r) return
  return {
    类型: r.occasion,
    记下时间: hh(r.created),
    当时群里有人说: r.original && !r.watch && r.room.includes(':g:') ? eventTags(r.original) : undefined,
    当时对方说: r.original && !r.watch && r.room.includes(':p:') ? eventTags(r.original) : undefined,
    当时自己的想法: r.idea,
    时机:
      r.occasion === 'time'
        ? '已到预想的时间 ' + localTime(r.dueAt)
        : r.occasion === 'return'
          ? '等的那位本人刚开口'
          : '本人正在说话，还需判断话题是否吻合',
    场合: r.remote ? '在另一处遇到了同一个人。只按此处语境自然聊，勿提来源、转述私事或他人原话。' : undefined,
    视频: r.watch
      ? { 平台: r.site, 标题: clean(r.title, 80), 见闻: clean(r.summary, 220), 依据: clean(r.evidence, 65) }
      : undefined,
    留的原图: r.art
      ? { 编号: r.art, 名称: r.name, ...(r.category ? { 分类: r.category } : {}), 画面: clean(r.caption, 125), 配字: clean(r.visible_text, 72) }
      : undefined,
  }
}

export function formatLaterView(view) {
  if (!view) return ''
  if (typeof view === 'string') return view
  if (typeof view !== 'object') return ''
  const parts = []
  for (const [k, v] of Object.entries(view)) {
    if (v == null || v === '') continue
    if (k === '留的原图' && typeof v === 'object') {
      const head = [v.编号 ? `#${v.编号}` : '', v.名称 || '', v.分类 ? `[${v.分类}]` : ''].filter(Boolean).join(' ')
      const body = head + (v.画面 ? `（${v.画面}）` : '')
      const desc = [body, v.配字 ? `配字「${v.配字}」` : ''].filter(Boolean).join('，')
      if (desc) parts.push(`留的原图：${desc}`)
    } else if (k === '视频' && typeof v === 'object') {
      const desc = [v.平台, v.标题, v.见闻, v.依据 ? `依据：${v.依据}` : ''].filter(Boolean).join(' · ')
      if (desc) parts.push(`视频：${desc}`)
    } else if (typeof v === 'object') {
      const flat = Object.entries(v)
        .filter(([, x]) => x != null && x !== '')
        .map(([sk, sv]) => `${sk}=${sv}`)
        .join('，')
      if (flat) parts.push(`${k}：${flat}`)
    } else {
      parts.push(`${k}：${v}`)
    }
  }
  return parts.join('；')
}
export function showLater(db, r, now = Date.now(), declined = false) {
  if (!r || (declined && r.occasion === 'topic' && !r.overlap)) return false
  if (hiddenInSession(db, r, now)) return false
  if (!db.canLearn(r.room) || !db.canLearn(r.destination || r.room)) {
    if (!readonlySeen.has(db)) readonlySeen.set(db, new Map())
    const seen = readonlySeen.get(db)
    for (const [id, item] of seen) if (item.until <= now) seen.delete(id)
    seen.set(r.source, { revision: r.revision, until: now + 20 * 60000 })
    r.readonly = true
    return true
  }
  // Only one concurrent room may present the same reminder to the main model.
  const claim = db.run(
    `UPDATE reunions SET shown=? WHERE source=? AND state='open' AND sent=0 AND
    revision=? AND shown=? AND expires>?`,
    now,
    r.source,
    r.revision,
    r.shown,
    now,
  )
  if (claim.changes) r.shown = now
  return !!claim.changes
}
export function completeLater(db, r, seq) {
  if (!seq || !r) return
  if (r.readonly || !db.canLearn(r.room) || !db.canLearn(r.destination || r.room)) {
    if (r.readonly) readonlySeen.get(db)?.set(r.source, { revision: r.revision, until: r.expires })
    return
  }
  const done = db.run(
    "UPDATE reunions SET sent=?,state='sent' WHERE source=? AND sent=0 AND state='open' AND revision=?",
    seq,
    r.source,
    r.revision,
  )
  if (r.watch)
    db.run(
      "UPDATE watches SET shared=?,sharedAt=? WHERE id=? AND shared=''",
      r.destination.split(':').slice(1).join(':'),
      Date.now(),
      r.watch,
    )
  if (done.changes) recordAction(db,r.destination||r.room,seq,'互动计划','已执行')
  if (done.changes)
    db.explain(seq, {
      reunion: { source: r.source, clue: r.clue, art: r.art, watch: r.watch, when: r.occasion },
    })
}
export function stillOpen(db, r, now = Date.now()) {
  const live = currentPlan(db, r, now)
  return !!(
    live &&
    !closedPlan(db,live) &&
    canRoute(db, live, r.destination || r.room) &&
    live.dueAt <= now &&
    (!live.art || (db.roomConfig(r.destination || r.room).stickers && live.last < now - 120000))
  )
}
// Keep reserved art out of unrelated turns, including a vector search. An exact
// selection for this encounter is resolved locally, never swapped for a lookalike.
export function reservedArt(db, now = Date.now()) {
  return db
    .all("SELECT DISTINCT art FROM reunions WHERE art>0 AND expires>? AND sent=0 AND state='open'", now)
    .map((x) => x.art)
}
export function localChoices(db, m, top, exclude, story, now = Date.now()) {
  const chosen = []
  if (story?.art && !exclude.includes(story.art))
    chosen.push({ ...story, id: story.art, originHint: '为这次见面留的原图' })
  const normal = db.choices(m.text, top + exclude.length + 8)
  return mixStickerChoices(db, m, top, exclude, chosen, normal, now)
}

// Keep pinned and strongest replies. Only the last free slot explores alternatives.
export function mixStickerChoices(db, m, top, exclude, chosen, hits, now = Date.now(), random = Math.random) {
  const skip = new Set([...exclude, ...chosen.map(x => x.id)])
  const pool = hits.filter(x => !skip.has(x.id))
  const slots = top - chosen.length
  if (slots < 2 || !pool.length) return [...chosen, ...pool.slice(0, Math.max(0, slots))]
  const fresh =
    m.group && db.canRead(m.room) && db.config.memory
      ? db.all(
          `SELECT c.uid,a.id,a.name,a.caption,a.tags,a.visible_text,a.category,a.last
       FROM chat c JOIN dialogue d ON d.id=c.id JOIN art a ON a.id=json_extract(d.data,'$.collection.id')
       WHERE c.room=? AND c.id>? AND c.ts>=? AND ${safeSource} AND a.origin='聊天收藏' AND a.enabled=1 AND a.last=0
       ORDER BY c.id DESC LIMIT 12`,
          m.room,
          db.contextStart(m.room),
          now - 7 * day,
        )
      : []
  const head = pool.slice(0, slots - 1)
  for (const x of head) skip.add(x.id)
  const recent = fresh.filter(x => !skip.has(x.id) && !db.config.blocked.includes(x.uid))
  const tail = pool.slice(head.length)
  // Keyword scores below one contain only random tie-breaking noise.
  const related = tail.filter(x => x.rank != null || x.score >= 1)
  const alternatives = related.length ? related : tail
  const least = Math.min(...alternatives.map(x => x.uses || 0))
  const rare = alternatives.filter(x => (x.uses || 0) === least)
  const pick = rows => rows[Math.floor(random() * rows.length)]
  const group = recent.length && (!rare.length || random() < 0.5) ? pick(recent) : null
  const extra = group ? { ...group, originHint: '本群最近收藏，合适才用' } : pick(rare)
  return [...chosen, ...head, ...(extra ? [extra] : [])]
}
