import { clean } from './config.js'
import { cues as terms, day, norm, secret } from './cues.js'
import { access, visibleNote } from './memory-v2.js'
import { terminal } from './memory-threads.js'
import { formatDateTime, formatTranscript, guardMessageBody, speakerHeader } from './protocol.js'

// Assemble a view of the conversation, never another writable memory. Dates are
// absolute so a long sleep doesn't make yesterday's conversation feel current.
const minute = 60000
const compact = (text, n) => clean(String(text || '').replace(/\s+/g, ' '), n)
const material = (text) => text && !secret.test(text) && norm(text).length >= 2
const stamps = (rows) => rows.map((x) => x.id)

function experiences(db, room, recent, now) {
  // Include the end of the previous day. Keep source and outcome together;
  // repeated routine receipts (e.g. voice synthesis) shouldn't crowd them out.
  const rows = db.all(
    'SELECT a.* FROM fish_actions a JOIN chat c ON c.id=a.seq AND c.room=a.room LEFT JOIN dialogue d ON d.id=c.id ' +
      'WHERE a.room=? AND a.seq>? AND a.ts BETWEEN ? AND ? AND c.uid NOT IN (SELECT value FROM json_each(?)) ' +
      "AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0 AND coalesce(json_extract(d.data,'$.replyRemoved'),0)=0 " +
      "AND (coalesce(json_extract(d.data,'$.noLearn'),0)=0 OR a.seq IN (SELECT value FROM json_each(?))) " +
      "AND c.reason NOT IN ('管理','工作') ORDER BY a.ts DESC,a.id DESC LIMIT 80",
    room,
    db.contextStart(room),
    now - 24 * 60 * minute,
    now,
    JSON.stringify(db.config.blocked),
    JSON.stringify(stamps(recent)),
  )
  const seen = new Set(),
    keep = []
  for (const row of rows) {
    const key = [row.actor, row.kind, row.result].join('\0')
    if (seen.has(key) || secret.test(row.result) || row.result === '内容已省略') continue
    seen.add(key)
    if (keep.filter((x) => x.kind === row.kind).length >= 2) continue
    keep.push(row)
    if (keep.length >= 9) break
  }
  return keep.reverse()
}

// Prefer the latest supported state, not the original plan. The presence of
// an old promise alone is no evidence it is still pending.
function rememberedTopics(db, room, uid, now) {
  const scope = access(db, room, uid)
  const rows = db.all(
    `SELECT n.*,t.status,t.id AS thread,coalesce(t.updated,nullif(n.confirmedAt,0),n.ts) AS updated,i.nature
     FROM notes n JOIN memory_items i ON i.id=n.id
     LEFT JOIN memory_steps step ON step.item=n.id
     LEFT JOIN memory_threads t ON t.id=step.thread AND t.room=n.room AND t.uid=n.uid
     WHERE n.room=? AND n.state='active' AND n.ts<=? AND i.modified<=?
       AND (step.item IS NULL OR t.current=n.id)
       AND (i.category IN ('持续事件','约定计划') AND t.current=n.id OR
         (n.pin OR n.confirmations>1 OR n.importance>=0.8) AND i.category IN ('共同经历','群体认知','自我记忆'))
       AND ${scope.sql}
     ORDER BY n.pin DESC, t.current IS NOT NULL DESC,n.importance DESC,n.confirmations DESC,updated DESC LIMIT 16`,
    room,
    now,
    now,
    ...scope.args,
  )
  return rows
    .filter((x) => material(x.text) && !['待核实', '调侃', '转述', '来源缺失', '旧档'].includes(x.nature))
    .filter((x) => x.updated <= now && (now - x.updated < (terminal(x.status) ? 7 : 30) * day || x.pin))
    .slice(0, 3)
}

// An older exchange can matter without matching the last few words. Pick
// short, distinct windows of actual dialogue. Never synthesize a conclusion.
function glimpses(rows, recent, uid, now, previous) {
  const cues = terms(recent.map((x) => compact(x.text, 100)).join(' '))
  const freq = new Map()
  const entries = rows.map((x) => {
    const keys = terms(compact(x.text, 180))
    for (const k of keys) {
      const first = freq.get(k)
      if (!first) freq.set(k, { who: x.uid, at: x.ts, shared: false, repeated: false })
      else {
        first.shared ||= x.uid !== first.who
        first.repeated ||= x.ts - first.at > 6 * 60 * minute
      }
    }
    return keys
  })
  const ranked = []
  for (const [index, x] of rows.entries()) {
    if (!material(x.text) || !entries[index].size) continue
    const around = rows
      .slice(Math.max(0, index - 1), index + 2)
      .filter((y) => Math.abs(x.ts - y.ts) < 12 * minute)
    const mutual = around.some((a) => a.mine) && around.some((a) => !a.mine)
    const addressed = !!(x.at || x.quoteMine || x.quoteId || (x.toUid && x.toUid === uid))
    const related = [...entries[index]].filter((k) => cues.has(k)).length
    const shared = [...entries[index]].filter((k) => freq.get(k).shared)
    const returned = shared.filter((k) => freq.get(k).repeated).length
    const involved = !uid || around.some((y) => !y.mine && y.uid === uid)
    if (!involved && !(mutual && related)) continue
    if (
      !mutual &&
      !addressed &&
      (!(related || returned >= 2) || shared.length < 2 || around.every((y) => y.uid === x.uid))
    )
      continue
    const score =
      2 * Number(mutual) +
      Number(addressed) +
      Math.min(3, related) +
      Math.min(1, shared.length / 3) +
      Math.min(2, returned / 2) +
      Math.min(1, entries[index].size / 10) +
      1 / (1 + (now - x.ts) / day)
    ranked.push({ around, score, x })
  }
  const selected = previous ? [previous] : []
  for (const candidate of ranked.sort((a, b) => b.score - a.score || b.x.id - a.x.id)) {
    if (selected.some(({ x }) => Math.abs(x.ts - candidate.x.ts) < 20 * minute)) continue
    selected.push(candidate)
    if (selected.length === 2) break
  }
  return [...new Map(selected.flatMap((x) => x.around).map((x) => [x.id, x])).values()].sort(
    (a, b) => a.id - b.id,
  )
}

function historyRows(db, room, until, limit, now) {
  const cutoff = now - Math.max(1, Number(db.config.retention) || 30) * day
  const rows = db.history(room, until, { limit, now, cutoff, exactTail: true })
  const hidden = new Set(
    db
      .all(
        'SELECT id FROM dialogue WHERE id IN (SELECT value FROM json_each(?)) AND ' +
          "(json_extract(data,'$.noLearn')=1 OR json_extract(data,'$.replyRemoved')=1)",
        JSON.stringify(stamps(rows)),
      )
      .map((r) => r.id),
  )
  return rows.filter((x) => x.ts <= now && !hidden.has(x.id) && !secret.test(x.text) && !x.agentContext)
}

// Recent conversation is still rendered by the regular QQ formatter. The
// synthetic trigger ("早安", an old message, etc.) is not a new utterance.
export function activeContext(db, m, recent, plan, now = Date.now()) {
  const { room, uid = '' } = m
  const readable = db.canRead(room) && !db.config.blocked.includes(uid)
  const remember = readable && db.config.memory
  const actions = readable ? experiences(db, room, recent, now) : []
  const ongoing = remember ? rememberedTopics(db, room, uid, now) : []
  const before = recent[0]?.id
  const older = remember && before ? historyRows(db, room, before - 1, 80, now) : []
  let lastSelf = [...older, ...recent].findLast((x) => x.mine)
  // Sample separate periods even in busy groups. These rows stay local;
  // only a couple of actual exchanges are included in the model request.
  if (remember && before)
    for (const days of [1, 3]) {
      const until = db.one(
        'SELECT max(id) id FROM chat WHERE room=? AND id>? AND id<? AND ts<=?',
        room,
        db.contextStart(room),
        older[0]?.id || before,
        now - days * day,
      ).id
      if (!until) break
      const batch = historyRows(db, room, until, 80, now)
      if (!batch.length) break
      older.unshift(...batch)
      if (batch.length < 80) break
    }
  if (!lastSelf && remember && before) {
    const last = db.one(
      `SELECT c.id FROM chat c LEFT JOIN dialogue d ON d.id=c.id
      WHERE c.room=? AND c.mine=1 AND c.id>? AND c.id<? AND c.ts<=?
      AND c.reason NOT IN ('工作','管理')
      AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0
      AND coalesce(json_extract(d.data,'$.noLearn'),0)=0
      AND coalesce(json_extract(d.data,'$.replyRemoved'),0)=0
      ORDER BY c.id DESC LIMIT 1`,
      room,
      db.contextStart(room),
      before,
      now,
    )
    if (last) lastSelf = historyRows(db, room, last.id, 1, now).find((x) => x.mine && x.id === last.id)
  }
  // A short reply such as “说定了” only makes sense beside the actual
  // invitation. Reserve one exchange even after a night of unrelated chat.
  let previous
  if (lastSelf && lastSelf.id < before) {
    const next = db.one(
      'SELECT min(id) id FROM chat WHERE room=? AND id>? AND id<? AND ts<=?',
      room,
      lastSelf.id,
      before,
      now,
    ).id
    const around = historyRows(db, room, next || lastSelf.id, next ? 3 : 2, now).filter(
      (x) => Math.abs(x.ts - lastSelf.ts) < 12 * minute,
    )
    previous = { x: lastSelf, around }
  }
  const earlier = glimpses(older, recent, uid, now, previous)
  const ids = new Set([...stamps(recent), ...stamps(earlier), ...actions.map((a) => a.seq)])
  if (ongoing.length)
    for (const row of db.all(
      'SELECT s.seq FROM memory_sources s JOIN chat c ON c.id=s.seq AND c.room=s.room WHERE s.room=? AND s.seq>? AND s.noteId IN (SELECT value FROM json_each(?))',
      room,
      db.contextStart(room),
      JSON.stringify(stamps(ongoing)),
    ))
      ids.add(row.seq)
  // Preserve both sides in a single semantic search, including when the last
  // turn ended with an emoji or a short acknowledgement.
  const ideas = new Set()
  const add = (x) => {
    if (material(x)) ideas.add(compact(x, 96))
  }
  add(plan?.idea)
  const lines = recent.filter((x) => material(x.text))
  const theirs = lines.filter((x) => !x.mine && (!uid || x.uid === uid))
  add((theirs.findLast((x) => terms(x.text).size >= 2) || theirs.at(-1))?.text)
  add(lastSelf?.text)
  add(ongoing[0]?.text)
  for (const x of lines.slice(-6).reverse()) if (terms(x.text).size >= 2) add(x.text)
  for (const x of ongoing.slice(1)) add(x.text)
  for (const x of previous?.around || []) add(x.text)
  for (const x of earlier) add(x.text)
  const query = [...ideas].join('\n').slice(0, 560)
  return {
    now,
    room,
    uid,
    recent,
    earlier,
    ongoing,
    actions,
    ids,
    query,
    canRecall: !!older.length,
    lastSelf,
  }
}

export function formatActiveContext(mind, ctx, notes = []) {
  if (!mind) return ''
  const { recent, earlier, actions, ongoing, lastSelf } = mind
  const when = (x) => formatDateTime(x.qqTime || x.ts)
  const lines = []
  if (recent.length)
    lines.push(
      '这里最后一句在' +
        when(recent.at(-1)) +
        '。' +
        (lastSelf ? '我上次说话在' + when(lastSelf) + '。' : ''),
    )
  const asleep = recent.filter((x) => x.reason === '睡眠')
  if (asleep.length)
    lines.push(
      '近期对话里，' +
        when(asleep[0]) +
        '到' +
        when(asleep.at(-1)) +
        '间有' +
        asleep.length +
        '条是在我睡着时发来的，当时我没有参与。',
    )
  if (earlier.length)
    lines.push(
      '以前聊过的片段（中间有省略，按当时的语境理解）：',
      formatTranscript(
        earlier.map((x) => ({ ...x, text: compact(x.text, 168), quote: x.quote ? '（当时的引用）' : '' })),
        ctx,
      ),
    )
  for (const row of ongoing) {
    if (notes.some((n) => n.id === row.id)) continue
    const source =
      row.actor === 'fish'
        ? '我'
        : row.uid
          ? '与' + speakerHeader({ uid: row.uid, nick: row.nick }, ctx) + '有关'
          : '本会话'
    const status = terminal(row.status)
      ? '后来已' + row.status
      : row.thread
        ? '当时的进展，结果待核实'
        : '曾经记下的事'
    lines.push(
      formatDateTime(row.updated) +
        ' ' +
        source +
        '（' +
        status +
        '）' +
        guardMessageBody(compact(row.text, 210)),
    )
  }
  if (actions.length) {
    lines.push('这里实际发生的事（分清我和后台，生成与送达是两件事）：')
    for (const x of actions)
      lines.push(
        formatDateTime(x.ts) +
          ' ' +
          (x.actor === '你' ? '我' : x.actor) +
          '·' +
          x.kind +
          guardMessageBody(x.result),
      )
  }
  return lines.join('\n')
}

export function activeSourcesCurrent(db, mind) {
  if (!mind) return true
  if (
    mind.ongoing.some(
      (n) =>
        visibleNote(db, mind.room, mind.uid, n.id)?.revision !== n.revision ||
        (n.thread &&
          !db.one(
            'SELECT 1 FROM memory_threads WHERE room=? AND current=? AND status=?',
            mind.room,
            n.id,
            n.status,
          )),
    )
  )
    return false
  if (!mind.ids.size) return true
  const n = db.one(
    'SELECT count(*) n FROM chat c LEFT JOIN dialogue d ON d.id=c.id WHERE c.room=? AND c.id>? ' +
      'AND c.id IN (SELECT value FROM json_each(?)) AND c.uid NOT IN (SELECT value FROM json_each(?)) ' +
      "AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0 " +
      'AND (c.id IN (SELECT value FROM json_each(?)) OR ' +
      "(coalesce(json_extract(d.data,'$.noLearn'),0)=0 AND coalesce(json_extract(d.data,'$.replyRemoved'),0)=0))",
    mind.room,
    db.contextStart(mind.room),
    JSON.stringify([...mind.ids]),
    JSON.stringify(db.config.blocked),
    JSON.stringify(stamps(mind.recent)),
  ).n
  return n === mind.ids.size
}

// The model may want the exchange behind a glimpse. It can choose the cue,
// never the room, account, author, or permissions. Only the live source is read.
export function revisit(db, mind, keyword, ctx, sources) {
  const { room, now } = mind
  if (!mind.canRecall || !db.config.memory || !db.canRead(room) || !material(keyword)) return ''
  const cutoff = now - Math.max(1, Number(db.config.retention) || 30) * day
  const anchors = db.all(
    'SELECT c.id FROM chat c LEFT JOIN dialogue d ON d.id=c.id WHERE c.room=? AND c.id>? AND c.ts BETWEEN ? AND ? ' +
      "AND c.uid NOT IN (SELECT value FROM json_each(?)) AND c.reason NOT IN ('工作','管理') " +
      "AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0 AND coalesce(json_extract(d.data,'$.noLearn'),0)=0 " +
      'AND instr(lower(c.text),lower(?))>0 ORDER BY c.id DESC LIMIT 8',
    room,
    db.contextStart(room),
    cutoff,
    now,
    JSON.stringify(db.config.blocked),
    keyword,
  )
  const out = new Map()
  for (const hit of anchors) {
    if (out.has(hit.id)) continue
    const after = db.all(
      'SELECT id FROM chat WHERE room=? AND id>? AND ts<=? ORDER BY id LIMIT 2',
      room,
      hit.id,
      now,
    )
    const batch = historyRows(db, room, after.at(-1)?.id || hit.id, 5, now)
    if (!batch.some((x) => x.id === hit.id)) continue
    for (const x of batch) {
      if (!x.text) continue
      out.set(x.id, { ...x, quote: x.quote ? '（当时的引用）' : '' })
      sources.add(x.id)
      mind.ids.add(x.id)
    }
    if (out.size >= 6) break
  }
  return formatTranscript(
    [...out.values()].sort((a, b) => a.id - b.id),
    ctx,
    { limitChars: 1800 },
  )
}
