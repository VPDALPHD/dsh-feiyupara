import { check, qq, defaults } from './config.js'
import { transaction } from './ledger.js'

const agentLimit = db => db.config.agentLimit ?? defaults.agentLimit
export const guardReason = db => `连续 ${agentLimit(db)} 条消息都来自 Agent，暂停接话，等其他人发言。`

export function initAgents(db) {
  transaction(db, () => {
    db.db.exec(`CREATE TABLE IF NOT EXISTS qq_agent_holds(
      room TEXT PRIMARY KEY, firstId INTEGER NOT NULL, lastId INTEGER NOT NULL);`)
    if (db.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='qq_room_agents'")) return
    db.db.exec(`CREATE TABLE qq_room_agents(
      room TEXT NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(room,uid)) WITHOUT ROWID`)
    // Expand old account-wide flags only once, into conversations where the
    // sender was present. Never fall back to an old flag after a local removal.
    if (db.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='qq_agents'"))
      db.db.exec(`INSERT OR IGNORE INTO qq_room_agents(room,uid)
        SELECT c.room,a.uid FROM qq_agents a JOIN chat c ON c.uid=a.uid
        WHERE c.mine=0 AND a.uid<>a.bot AND
          (c.room GLOB (a.bot||':g:*') OR c.room=(a.bot||':p:'||a.uid))`)
  })
}

export function isAgent(db, room, uid) {
  return uid === room.split(':')[0] || !!db.one('SELECT 1 FROM qq_room_agents WHERE room=? AND uid=?', room, uid)
}

export function setAgent(db, room, uid, enabled) {
  const [bot, type, peer] = room.split(':')
  check(qq(bot) && qq(peer) && (type === 'g' || (type === 'p' && uid === peer)) &&
    qq(uid) && typeof enabled === 'boolean', '请检查 Agent 标记')
  check(uid !== bot, '肥鱼的 Agent 标记始终开启')
  if (enabled) db.run('INSERT OR IGNORE INTO qq_room_agents(room,uid) VALUES(?,?)', room, uid)
  else db.run('DELETE FROM qq_room_agents WHERE room=? AND uid=?', room, uid)
  return { agent: enabled }
}

// Count QQ messages, not model turns. A joined batch may contain several messages.
// Use the current identity flags so marking/unmarking, recalls and restarts work
// without a volatile counter. Apply LIMIT before checking the sender.
export function agentWindow(db, room) {
  const limit = agentLimit(db)
  const bot = room.split(':')[0]
  return db.one(
    `SELECT min(id) firstId, max(id) lastId FROM
       (SELECT id, mine, uid FROM chat WHERE room=? AND id>? ORDER BY id DESC LIMIT ?) AS tail
     WHERE mine=1 OR uid=? OR EXISTS (SELECT 1 FROM qq_room_agents a WHERE a.room=? AND a.uid=tail.uid)
     HAVING count(*)=?`,
    room, db.contextStart(room), limit, bot, room, limit,
  )
}

// Store only watermarks. A recalled message must never survive in a second copy.
export function holdContext(db, room, { firstId, lastId }) {
  db.run(
    `INSERT INTO qq_agent_holds(room,firstId,lastId) VALUES(?,?,?)
     ON CONFLICT(room) DO UPDATE SET firstId=min(firstId,excluded.firstId), lastId=max(lastId,excluded.lastId)
     WHERE lastId < excluded.lastId`,
    room, firstId, lastId,
  )
}

export function releaseContext(db, room, through = Number.MAX_SAFE_INTEGER) {
  db.run('DELETE FROM qq_agent_holds WHERE room=? AND lastId<=?', room, through)
}
