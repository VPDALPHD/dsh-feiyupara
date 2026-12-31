import { dateSpan, day, secret } from './cues.js'
import { allowedPractice, original, simpleSource } from './method-feedback.js'
import { activeMethod } from './method-replay.js'
import { locate } from './method-text.js'
import { formatDateTime } from './protocol.js'

function current(db, methods, room, now) {
  const request = methods?.request
  if (!request || request.room !== room || !allowedPractice(db, room, request.uid)) return
  const r = original(db, room, request.uid, request.seq, now)
  if (!r || r.mid !== String(request.mid)) return
  const d = db.detail(r.id)
  if (d.other || d.all || d.mentions?.length) return
  return r
}

function track(methods, plan, row) {
  methods.stamp = plan.stamp
  methods.used ??= new Map()
  methods.used.set(row.id, row.text)
  methods.sources.add(row.id)
  for (const seq of plan.seqs) methods.sources.add(seq)
}

// Called by the ordinary delivery guard as authorisation may change while the model is answering.
export function stillSupported(db, methods, now = Date.now()) {
  if (!methods?.used) return true
  const { room, uid } = methods.request
  if (!current(db, methods, room, now) || activeMethod(db, room, uid, now)?.stamp !== methods.stamp)
    return false
  for (const [id, text] of methods.used) if (original(db, room, uid, id, now)?.text !== text) return false
  for (const [id, hit] of methods.receipts || [])
    if (
      !receiptOrigin(db, room, uid, hit, now) ||
      !db.one(
        'SELECT 1 FROM fish_actions WHERE id=? AND room=? AND seq=? AND ts=? AND kind=? AND result=?',
        id,
        room,
        hit.seq,
        hit.ts,
        hit.kind,
        hit.result,
      )
    )
      return false
  return true
}

// A shortened tool keyword must not erase a date or change the person named
// in the request. Intersect every applicable time restriction.
function windowFor(request, query, now) {
  const text = request.text + '\n' + query
  if (
    /(?:他|她|对方|别人|群友|谁)(?:们|的|当时|昨天|以前)?(?:说|写|讲|发|提|做|原话)|对比|逐条|分别|所有记录|全部原话|哪几条|@/.test(
      text,
    )
  )
    return
  const days = [dateSpan(request.text, now), dateSpan(query, now)].filter(Boolean)
  const from = Math.max(0, ...days.map((x) => x[0])),
    until = Math.min(now + 1, ...days.map((x) => x[1]))
  if (from < until) return { from, until }
}

export function historyPool(db, room, uid, id, now, { from = 0, until = now + 1 } = {}) {
  return db.all(
    `SELECT c.id,c.text,c.ts FROM chat c LEFT JOIN dialogue d USING(id)
      WHERE c.room=? AND c.uid=? AND c.mine=0 AND c.id<? AND c.id>? AND c.ts BETWEEN ? AND ?
      AND c.reason NOT IN ('管理','工作','睡眠','观察')
      AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0 AND coalesce(json_extract(d.data,'$.noLearn'),0)=0
      AND coalesce(json_extract(d.data,'$.replyRemoved'),0)=0 AND json_extract(d.data,'$.quoteId') IS NULL
      ORDER BY c.id DESC LIMIT 300`,
    room,
    uid,
    id,
    db.contextStart(room),
    Math.max(from, now - db.config.retention * day),
    until - 1,
  )
}

export function extraHistory(db, methods, room, query, matched, now) {
  if (!methods) return ''
  try {
    const request = current(db, methods, room, now)
    if (!request || !simpleSource(db.detail(request.id)) || secret.test(query)) return ''
    const { uid, id } = request
    const range = windowFor(request, query, now)
    if (!range) return ''
    // Don't award credit for finding the request itself, or an adjacent message.
    const previous = matched.filter((r) => r.id !== id)
    if (previous.length) {
      const [row] = previous
      if (
        previous.length === 1 &&
        row.id < id &&
        row.ts >= range.from &&
        row.ts < range.until &&
        !row.mine &&
        row.uid === uid &&
        row.text.toLowerCase().includes(query.toLowerCase()) &&
        original(db, room, uid, row.id, now)
      )
        (methods.targets ??= new Set()).add(row.id)
      return ''
    }
    const plan = activeMethod(db, room, uid, now)
    if (!plan) return ''
    const docs = historyPool(db, room, uid, id, now, range)
    const hit = locate(plan.programs, query, docs)
    if (!hit || !original(db, room, uid, hit.id, now) || !simpleSource(db.detail(hit.id))) return ''
    track(methods, plan, hit)
    ;(methods.targets ??= new Set()).add(hit.id)
    return (
      '\n本轮以前无精确命中。仅在提问者本人最近的消息中，按学到的线索组合找到一条待核对原话，不能当作已确认的答案。\n' +
      JSON.stringify({ 时间: formatDateTime(hit.ts), 原话: hit.text })
    )
  } catch (error) {
    db.log?.('记忆', '原话补查跳过 · ' + error.name)
    return ''
  }
}

// Work on the already downloaded file only. Never save excerpts, filenames or searches.
export function extraText(db, methods, room, entry, query, text, pageSize, now = Date.now()) {
  if (!methods || text.length > 128000 || entry.row.remote) return
  try {
    const request = current(db, methods, room, now)
    if (!request || entry.row.uid !== request.uid) return
    const doc = original(db, room, request.uid, entry.id, now)
    if (!doc || doc.mid !== entry.row.mid) return
    const plan = activeMethod(db, room, request.uid, now)
    if (!plan) return
    const lines = []
    for (const match of text.matchAll(/[^\r\n]+/g)) {
      if (match[0].length < 4) continue
      if (lines.length >= 1500) return
      lines.push({ text: match[0], offset: match.index })
    }
    const hit = locate(plan.programs, query, lines)
    if (!hit) return
    track(methods, plan, doc)
    return {
      page: Math.floor(hit.offset / pageSize) + 1,
      excerpt: hit.text,
      label: '全文无精确命中。按学到的线索组合找到的待核对原文，请结合上下文确认。',
    }
  } catch (error) {
    db.log?.('记忆', '附件补查跳过 · ' + error.name)
  }
}

// An outgoing media receipt points at the bot's message. Follow the original
// input as well. Without that verified link there is no personal example.
function receiptOrigin(db, room, uid, hit, now) {
  const source = original(db, room, uid, hit.origin, now)
  if (!source || !simpleSource(db.detail(source.id))) return
  if (hit.seq === hit.origin) return source
  const out = original(db, room, uid, hit.seq, now, 'fish')
  if (
    !out ||
    hit.seq <= hit.origin ||
    out.mid !== hit.mid ||
    !/^-?\d+$/.test(out.mid) ||
    ['主动', '分享', '偷图', '手动发送'].includes(out.reason)
  )
    return
  const d = db.detail(hit.seq),
    p = db.detail(hit.origin)
  if (
    d.source !== source.id ||
    d.toUid !== uid ||
    d.merged !== 1 ||
    d.phase !== 'QQ 已回执' ||
    p.other ||
    p.all ||
    p.mentions?.length
  )
    return
  return source
}

// Only the displayed receipt supplies the outcome. The text that led to a
// send can locate that receipt but can never substitute for it.
function receiptCandidates(db, request, range, { action, start, end }, now) {
  const rows = db.all(
    `SELECT a.id,a.seq,a.ts,a.kind,a.result,c.mid,p.id AS origin,p.text AS trigger,
       a.kind||' '||a.result AS text
     FROM fish_actions a JOIN chat c ON c.id=a.seq AND c.room=a.room
     LEFT JOIN dialogue d ON d.id=c.id
     JOIN chat p ON p.id=CASE WHEN c.mine=1 THEN json_extract(d.data,'$.source') ELSE c.id END
     WHERE a.room=? AND p.room=a.room AND p.uid=? AND p.mine=0 AND p.id>? AND c.id<?
       AND a.ts>=? AND a.ts<? AND instr(a.kind,?)
       AND (c.mine=0 OR (a.kind IN ('发送图片','发送表情','语音') AND c.id>p.id
         AND json_extract(d.data,'$.merged')=1 AND json_extract(d.data,'$.toUid')=p.uid
         AND json_extract(d.data,'$.phase')='QQ 已回执'))
       AND c.reason NOT IN ('管理','工作','睡眠','观察','主动','分享','偷图','手动发送')
       AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0 AND coalesce(json_extract(d.data,'$.noLearn'),0)=0
       AND coalesce(json_extract(d.data,'$.replyRemoved'),0)=0
     ORDER BY a.ts DESC,a.id DESC LIMIT 300`,
    request.room,
    request.uid,
    db.contextStart(request.room),
    request.id,
    Math.max(start, range.from, now - db.config.retention * day),
    Math.min(end, range.until),
    action,
  )
  const docs = []
  for (const { trigger, ...r } of rows) {
    if (r.seq !== r.origin && !receiptOrigin(db, request.room, request.uid, r, now)) continue
    docs.push(r)
    if (action && r.seq !== r.origin) docs.push({ ...r, text: trigger, viaInput: true })
  }
  return docs
}

// The same policy can search operation receipts without touching the operation.
// The original tool still sets the time window, action filter and first page.
export function extraAction(db, methods, room, { keyword, action, start, end }, now = Date.now()) {
  if (!methods || !keyword || secret.test(keyword)) return
  try {
    const request = current(db, methods, room, now)
    if (!request || !simpleSource(db.detail(request.id))) return
    const range = windowFor(request, keyword, now)
    if (!range) return
    const plan = activeMethod(db, room, request.uid, now)
    if (!plan) return
    const docs = receiptCandidates(db, request, range, { action, start, end }, now)
    const hit = locate(plan.programs, keyword, docs)
    if (!hit) return
    const row = receiptOrigin(db, room, request.uid, hit, now)
    if (!row) return
    track(methods, plan, row)
    methods.sources.add(hit.seq)
    methods.receipts ??= new Map()
    methods.receipts.set(hit.id, hit)
    return (
      (hit.viaInput
        ? '无直接匹配。按提问者当时的请求找到一条待核对回执，只能按实际结果判断，不能把请求当成已办成。\n'
        : '无直接匹配。提问者以往触发的操作中有一条待核对记录，只说明当时的结果。\n') +
      JSON.stringify({ 时间: formatDateTime(hit.ts), 操作: hit.kind, 结果: hit.result })
    )
  } catch (error) {
    db.log?.('记忆', '操作补查跳过 · ' + error.name)
  }
}
