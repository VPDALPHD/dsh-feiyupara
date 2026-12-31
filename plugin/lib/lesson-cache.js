import { createHash } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'

const AGE = 7 * 86400000
const LIMIT = 300_000_000 // Compressed request data + unique prompts and original image bytes.
const zip = data => gzipSync(data, { level: 1 })

function atomic(db, fn) {
  db.db.exec('SAVEPOINT lesson_storage')
  try {
    const value = fn()
    db.db.exec('RELEASE lesson_storage')
    return value
  } catch (error) {
    db.db.exec('ROLLBACK TO lesson_storage; RELEASE lesson_storage')
    throw error
  }
}

export function initLessonCache(db) {
  atomic(db, () => {
    if (!db.all('PRAGMA table_info(lesson_requests)').some(c=>c.name==='saved_at'))
      db.db.exec('ALTER TABLE lesson_requests ADD COLUMN saved_at INTEGER')
    db.db.exec(`
      CREATE INDEX IF NOT EXISTS lesson_age ON lesson_requests(saved_at);
      CREATE TABLE IF NOT EXISTS lesson_assets(hash TEXT PRIMARY KEY, data BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS lesson_links(
        round TEXT NOT NULL, slot INTEGER NOT NULL, hash TEXT NOT NULL,
        PRIMARY KEY(round,slot)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS lesson_asset_refs ON lesson_links(hash);
      CREATE TABLE IF NOT EXISTS lesson_bytes(id INTEGER PRIMARY KEY CHECK(id=1), total INTEGER NOT NULL);
      INSERT OR REPLACE INTO lesson_bytes VALUES(1,
        (SELECT coalesce(sum(length(payload)),0) FROM lesson_requests) +
        (SELECT coalesce(sum(length(data)),0) FROM lesson_assets));
      CREATE TRIGGER IF NOT EXISTS lesson_add AFTER INSERT ON lesson_requests BEGIN
        UPDATE lesson_bytes SET total=total+length(new.payload);
      END;
      CREATE TRIGGER IF NOT EXISTS lesson_remove AFTER DELETE ON lesson_requests BEGIN
        UPDATE lesson_bytes SET total=total-length(old.payload);
        DELETE FROM lesson_links WHERE round=old.round;
      END;
      CREATE TRIGGER IF NOT EXISTS lesson_release AFTER DELETE ON lesson_links BEGIN
        DELETE FROM lesson_assets WHERE hash=old.hash
          AND NOT EXISTS(SELECT 1 FROM lesson_links WHERE hash=old.hash);
      END;
      CREATE TRIGGER IF NOT EXISTS lesson_asset_add AFTER INSERT ON lesson_assets BEGIN
        UPDATE lesson_bytes SET total=total+length(new.data);
      END;
      CREATE TRIGGER IF NOT EXISTS lesson_asset_remove AFTER DELETE ON lesson_assets BEGIN
        UPDATE lesson_bytes SET total=total-length(old.data);
      END;
    `)
    // Derive the original send time once. Restarting must not extend a snapshot's life.
    if (db.one('SELECT 1 FROM lesson_requests WHERE saved_at IS NULL LIMIT 1')) {
      const rows = db.all(`
        SELECT r.round,r.source,coalesce(min(c.ts),s.ts,0) ts
        FROM lesson_requests r LEFT JOIN chat s ON s.id=r.source
        LEFT JOIN (SELECT json_extract(d.data,'$.round') rid,m.ts FROM dialogue d
          JOIN chat m ON m.id=d.id WHERE m.mine=1) c ON c.rid=r.round
        WHERE r.saved_at IS NULL GROUP BY r.round ORDER BY ts,r.rowid`)
      const cutoff=Date.now()-AGE
      for (const row of rows) {
        const payload=row.ts>cutoff && db.one('SELECT payload FROM lesson_requests WHERE round=?',row.round)?.payload
        db.run('DELETE FROM lesson_requests WHERE round=?',row.round)
        if (!payload) continue
        let request
        try {
          request=JSON.parse(gunzipSync(payload).toString())
          request.images=request.images.map(s=>Buffer.from(s,'base64'))
          if (typeof request.system!=='string') throw Error('Invalid snapshot')
        } catch {
          db.log('课堂','旧快照损坏，测试时将按历史消息重建')
          continue
        }
        insert(db,row.round,request,row.source,row.ts)
      }
    }
    trimLessonCache(db)
  })
}

function insert(db,round,request,source,time) {
  const {system,images,...rest}=request
  const payload=zip(JSON.stringify({...rest,imageCount:images.length}))
  const assets=new Map()
  const ids=[Buffer.from(system),...images].map((data,i)=>{
    const hash=(i?'i:':'s:')+createHash('sha256').update(data).digest('hex')
    if (!assets.has(hash)) assets.set(hash,i?data:zip(data))
    return hash
  })
  let bytes=payload.length
  for (const data of assets.values()) bytes+=data.byteLength
  if (bytes>LIMIT) return false
  const result=db.run('INSERT OR IGNORE INTO lesson_requests(round,source,payload,saved_at) VALUES(?,?,?,?)',
    round,source||null,payload,time)
  if (!result.changes) return false
  for (const [hash,data] of assets)
    db.run('INSERT OR IGNORE INTO lesson_assets(hash,data) VALUES(?,?)',hash,data)
  ids.forEach((hash,index)=>db.run('INSERT INTO lesson_links(round,slot,hash) VALUES(?,?,?)',round,index-1,hash))
  return true
}

export function trimLessonCache(db) {
  atomic(db,()=>{
    db.run('DELETE FROM lesson_requests WHERE saved_at<=?',Date.now()-AGE)
    while (db.one('SELECT total FROM lesson_bytes WHERE id=1').total>LIMIT) {
      const result=db.run('DELETE FROM lesson_requests WHERE rowid=(SELECT rowid FROM lesson_requests ORDER BY saved_at,rowid LIMIT 1)')
      if (!result.changes) throw Error('课堂快照大小统计异常')
    }
  })
}

export function saveLessonRequest(db,round,request,source,maxChars) {
  if (!request || !round) return
  atomic(db,()=>{
    insert(db,round,{...request,maxChars},source,Date.now())
    trimLessonCache(db)
  })
}

export function loadLessonRequest(db,round) {
  if (!round) return null
  const row=db.one('SELECT payload FROM lesson_requests WHERE round=? AND saved_at>?',round,Date.now()-AGE)
  if (!row) return null
  try {
    const {imageCount,...request}=JSON.parse(gunzipSync(row.payload).toString())
    const parts=db.all('SELECT slot,data FROM lesson_links JOIN lesson_assets USING(hash) WHERE round=? ORDER BY slot',round)
    if (parts.length!==imageCount+1 || parts.some((x,i)=>x.slot!==i-1)) return null
    request.system=gunzipSync(parts[0].data).toString()
    request.images=parts.slice(1).map(x=>Buffer.from(x.data))
    return request
  } catch {
    return null
  }
}
