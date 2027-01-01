import { readPictures } from './chat-images.js'
import { compactSession, seenSentIds } from './session.js'

// OneBot normally reports Unix seconds. Some bridges send milliseconds.
export function qqEventTime(time, received = Date.now()) {
  const n = Number(time)
  const ms = n < 1e12 ? n * 1000 : n
  return ms > 0 && Number.isFinite(new Date(ms).getTime()) ? ms : received
}

// Keep the snapshot separate from both one-shot queues and from searchable chat.
function saveWithdrawn(db, room, event) {
  const row = db.one('SELECT text,ts FROM chat WHERE room=? AND id=?', room, event.id)
  if (!row) return
  const detail = db.detail(event.id)
  const pictures = readPictures(db, room, event.id, 3)
    .filter(p => p.bytes.length <= 512 * 1024).map(p => p.bytes.toString('base64'))
  const text = String(row.text || '').trim()
  const snapshot = { ...event, sent: detail.qqTime || row.ts,
    body: text.slice(0, 900) + (text.length > 900 ? '…（节选）' : ''),
    photos: detail.photoCount || pictures.length, pictures }
  const key = 'withdrawn:' + room
  const rows = [...db.get(key, []), snapshot].slice(-20)
  let remaining = 8, budget = 2 * 1024 * 1024
  for (const x of rows.slice().reverse()) {
    x.pictures = x.pictures.slice(0, remaining).filter(pic => {
      if (pic.length > budget) return false
      budget -= pic.length
      return true
    })
    remaining -= x.pictures.length
  }
  db.set(key, rows)
}

export function recallContext(db, room, question, vision) {
  const visible = x => x.id > floor && !db.config.blocked.includes(x.uid)
  const floor = db.contextStart(room)
  const pending = db.get('recallEvents:' + room, []).filter(visible)
  const lookup = /刚才撤|刚撤|撤[回掉了走的啥什]|收回|撤.{0,12}[啥什哪]|[哪什啥].{0,12}撤/.test(question)
  const views = []
  if (!room.includes(':g:') || (!pending.length && !lookup)) return { events:pending, views }
  const saved = db.get('withdrawn:' + room, []).filter(visible)
  const events = new Map(pending.map(x => [x.id, x]))
  for (const x of saved.slice().reverse()) {
    const fresh = events.has(x.id)
    if (!fresh && (!lookup || events.size >= pending.length + 5)) continue
    const { pictures, ...event } = x
    events.set(x.id, { ...event, past: !fresh })
    if (vision) {
      for (const [i, pic] of pictures.entries()) {
        if (views.length >= 3) break
        views.push({ bytes: Buffer.from(pic, 'base64'), label: '已撤回消息编号' + x.id + '的缩略图' + (i + 1) })
      }
    }
  }
  return { events:[...events.values()], views }
}

export function rememberRecall(db, room, row, ts = Date.now()) {
  if (!row || ['管理', '工作'].includes(row.reason) || row.id <= db.contextStart(room) ||
      db.config.blocked.includes(row.uid) || db.detail(row.id).memoryHidden) return
  const key = 'recallEvents:' + room
  const { id, uid, nick, mine } = row
  // The withdrawn message's own id is not the position of the notice.
  const afterSeq = db.one('SELECT max(id) AS seq FROM chat WHERE room=?', room).seq || 0
  const event = { id, uid, nick, mine, ts, afterSeq }
  db.set(key, [...db.get(key, []), event].slice(-25))
  if (room.includes(':g:')) saveWithdrawn(db, room, event)
  // The main reply and the wake judge may finish in either order.
  if (room.includes(':g:') && db.config.wakeEnabled !== false) {
    const wakeKey = 'wakeRecallEvents:' + room
    db.set(wakeKey, [...db.get(wakeKey, []), event].slice(-25))
  }
}

export function consumeRecalls(db, room, events, wake = false) {
  if (!events.length) return
  const key = (wake ? 'wakeRecallEvents:' : 'recallEvents:') + room
  const consumed = new Set(events.map(x => x.id))
  const left = db.get(key, []).filter(x => !consumed.has(x.id))
  if (left.length) db.set(key, left)
  else db.run('DELETE FROM prefs WHERE k=?', key)
}

// Prefer the live copy of a message. Never deduplicate by body or sender.
export function filterTranscript(rows, current = [], accompanying = []) {
  const ids = new Set(), mids = new Set()
  const add = x => {
    const id = x.seq ?? x.id
    const mid = x.mid == null ? '' : String(x.mid)
    if ((id && ids.has(id)) || (mid && mids.has(mid))) return false
    if (id) ids.add(id)
    if (mid) mids.add(mid)
    return true
  }
  current.forEach(add)
  accompanying.forEach(add)
  return rows.filter(x => !['工作', '管理'].includes(x.reason) && !x.memoryHidden && add(x))
}

export function sessionHistory(db, session, until, current, anchor) {
  const { room, lastSeq } = session
  if (session.isFresh) return db.history(room, until, {
    exclude: current, limit: session.policy.carryoverMessages, priority: [anchor],
  })
  const sent = seenSentIds(session)
  const recent = session.seen?.resume?.recent
  const tail = recent ? db.history(room, lastSeq, {
    limit: recent, exclude: current, sentThrough: sent.filter(id => id > lastSeq), exactTail: true,
  }) : []
  const delta = db.history(room, until, {
    exclude: [...current, ...sent], after: lastSeq, priority: [anchor], keepInitiative: true,
  })
  return tail.concat(delta).sort((a, b) => a.id - b.id)
}

// Construct the assistant role exclusively from acknowledged QQ packets.
// The model draft is stored separately, never used to infer an unconfirmed action.
export function deliveredTurn(db, room, ids) {
  const lines = []
  for (const id of ids) {
    const row = db.one('SELECT text FROM chat WHERE room=? AND mine=1 AND id=?', room, id)
    if (!row) continue
    const meta = db.detail(id)
    if (row.text) lines.push(row.text)
    if (meta.generated && meta.combined) lines.push('[图片] ' + meta.generated)
    if (meta.art && meta.combined) lines.push('[表情] ' + (meta.artName || ''))
  }
  return lines.length ? ['本轮互动：「', '【回复】', ...lines, '」'].join('\n') : ''
}

// Each room owns its pause, including the messages received during compression.
export class RoomCompactions {
  constructor() {
    this.startedAt = Date.now()
    this.rooms = new Map()
    this.retries = new Map()
  }
  retryAfter(room) {
    const at = this.retries.get(room) || 0
    if (at > Date.now()) return at
    if (at) this.retries.delete(room)
    return 0
  }
  async compact(db, model, session, options) {
    const { room } = session
    try {
      const result = await compactSession(db, model, session, options)
      if (result.ok) this.retries.delete(room)
      return result
    } catch (err) {
      if (!options.signal?.aborted && err.code !== 'SESSION_CHANGED')
        this.retries.set(room, Date.now() + 120_000)
      throw err
    }
  }
  has(room) { return this.rooms.has(room) }
  hold(m) {
    const slot = this.rooms.get(m.room)
    if (!slot) return false
    slot.items.push(m)
    return true
  }
  cancel(room) {
    this.retries.delete(room)
    const slot = this.rooms.get(room)
    if (!slot) return
    this.rooms.delete(room)
    slot.controller.abort()
  }
  cancelAll() {
    this.retries.clear()
    for (const key of this.rooms.keys()) this.cancel(key)
  }
  async run(room, work, resume) {
    if (this.has(room)) throw Error('当前会话正在压缩')
    const slot = { items: [], controller: new AbortController() }
    this.rooms.set(room, slot)
    try {
      return await work(slot.controller.signal)
    } finally {
      if (this.rooms.get(room) === slot) {
        this.rooms.delete(room)
        if (slot.items.length) resume(slot.items)
      }
    }
  }
}
