import { createHash } from 'node:crypto'
import { qq } from './config.js'

// The owner, a friend and a group can share a number. Keep account and target separate.
export function initAvatarCache(db) {
  db.db.exec(`CREATE TABLE IF NOT EXISTS avatar_cache(
    bot TEXT NOT NULL, target TEXT NOT NULL, hash TEXT NOT NULL, mime TEXT NOT NULL,
    image BLOB NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(bot,target)
  )`)
}

export function savedAvatar(db, bot, target, known = '') {
  if (!db?.db?.isOpen || !qq(bot)) return null
  const row = db.one(`SELECT hash,mime,CASE WHEN hash<>? THEN image END image
    FROM avatar_cache WHERE bot=? AND target=?`, known, bot, target)
  if (!row) return null
  return row.image
    ? { hash:row.hash, value:'data:' + row.mime + ';base64,' + Buffer.from(row.image).toString('base64') }
    : { hash:row.hash }
}

export function keepAvatar(db, bot, target, value, known) {
  const [header, data] = value.split(',')
  const bytes = Buffer.from(data, 'base64')
  const hash = createHash('sha256').update(bytes).digest('hex')
  if (db?.db?.isOpen && qq(bot)) {
    const old = db.one('SELECT hash FROM avatar_cache WHERE bot=? AND target=?',bot,target)
    if (old?.hash !== hash) {
      db.run(`INSERT OR REPLACE INTO avatar_cache(bot,target,hash,mime,image,updated)
        VALUES(?,?,?,?,?,?)`,bot,target,hash,header.slice(5,-7),bytes,Date.now())
      // Bound disk usage without updating timestamps on cache hits.
      if (!old) db.run(`DELETE FROM avatar_cache WHERE rowid IN (
        SELECT rowid FROM avatar_cache WHERE (target='self')=?
        ORDER BY updated DESC,rowid DESC LIMIT -1 OFFSET ?)`,target==='self'?1:0,target==='self'?8:512)
    }
  }
  return hash === known ? { hash } : { hash, value }
}
