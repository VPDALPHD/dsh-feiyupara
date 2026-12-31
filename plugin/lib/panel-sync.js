import { reportOutage, recovered } from './errors.js'
import { createHash } from 'node:crypto'

// Retain digests and row IDs only. A second window with an older revision gets a full snapshot.
const caches = new WeakMap()
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('base64url')
const channels = ['messages', 'conversations', 'status']
function stamp(db) {
  const row = db.one('SELECT total_changes() n, data_version v FROM pragma_data_version')
  return row.n + ':' + row.v
}
async function snapshot(fish, op, args, read) {
  let cache = caches.get(fish)
  if (!cache) caches.set(fish, cache = new Map())
  const chat = op === 'messages'
  const room = chat ? fish.conversations.room(args) : ''
  const key = chat ? 'messages:' + room : op
  const last = cache.get(key)
  const known = last && args.rev === last.rev
  const now = Date.now()
  const dbStamp = chat ? stamp(fish.db) : ''
  // The live follow-up and group card can change independently of SQLite.
  if (chat && known && last.stamp === dbStamp && now - last.time < 10000 &&
      last.live === digest([fish.follow?.status(room), fish.bridge.selfGroupCard?.(room)])) return null

  const value = await read({ ...args, op, panel: false, before: undefined })
  const rev = digest(value)
  if (chat && dbStamp !== stamp(fish.db)) {
    cache.delete(key)
    return { rev, full: value }
  }
  const next = { rev, time: now, stamp: dbStamp }
  if (chat) next.live = digest([value.followUp, fish.bridge.selfGroupCard?.(room)])
  if (known && rev === last.rev) {
    Object.assign(last, next)
    return null
  }
  const id = chat ? 'id' : 'target'
  const rows = op === 'status' ? null : value.items
  const fields = Object.keys(value).filter(k => !rows || k !== 'items')
  next.fields = new Map(fields.map(k => [k, digest([value[k]])]))
  if (rows) next.rows = new Map(rows.map(row => [row[id],digest(row)]))
  cache.set(key, next)
  if (cache.size > 32) cache.delete(cache.keys().next().value)
  if (!known || (rows && value.bot !== undefined && last.fields.get('bot') !== next.fields.get('bot')))
    return { rev, full: value }

  const set = {}, unset = []
  for (const k of new Set([...last.fields.keys(), ...fields])) {
    if (last.fields.get(k) === next.fields.get(k)) continue
    if (value[k] === undefined) unset.push(k)
    else set[k] = value[k]
  }
  const patch = { rev, set, unset }
  if (rows) {
    patch.order = [...next.rows.keys()]
    patch.changed = rows.filter(row => last.rows.get(row[id]) !== next.rows.get(row[id]))
  }
  return patch
}

export async function syncPanel(fish, p, read, signal) {
  if (p.op !== 'panelSync') return snapshot(fish, p.op, p, read)
  const result = {}
  for (const op of channels) {
    const args = p[op]
    if (!args || typeof args !== 'object') continue
    try {
      const update = await snapshot(fish, op, { ...args, refresh: false }, read)
      recovered(fish, op)
      if (update) result[op] = update
    } catch (error) {
      reportOutage(fish, op, '面板', op + ' 刷新失败', error, signal)
      result[op] = { error: error.message || '读取面板失败' }
    }
  }
  return result
}
