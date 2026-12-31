import { reportFallback } from './errors.js'
import { check } from './config.js'
import { transaction } from './ledger.js'
import { createHash, randomUUID } from 'node:crypto'
import { unlinkSync } from 'node:fs'

// Art rows are already committed when the disk cleanup starts.
export function removeArtFiles(db, files) {
  let failed = 0, first
  for (const file of files) {
    try { unlinkSync(file) }
    catch (error) {
      if (error.code === 'ENOENT') continue
      failed++
      first ??= error
    }
  }
  if (failed) reportFallback(db, '表情', '图库已更新，' + failed + ' 张原图清理失败', first)
  return failed
}

export function initPacks(db) {
  db.db.exec(`
    CREATE TABLE IF NOT EXISTS art_packs(pack TEXT PRIMARY KEY,automatic TEXT UNIQUE);
    CREATE INDEX IF NOT EXISTS art_pack_members ON art_sources(pack,hash);
    DELETE FROM art_sources WHERE NOT EXISTS(SELECT 1 FROM art WHERE hash=art_sources.hash);
    INSERT OR IGNORE INTO art_packs(pack) SELECT DISTINCT pack FROM art_sources WHERE pack<>'';
    INSERT OR IGNORE INTO art_sources(hash,path,pack,folder,description)
      SELECT hash,'',coalesce(nullif(origin,''),'导入'),'','' FROM art a
      WHERE NOT EXISTS(SELECT 1 FROM art_sources s WHERE s.hash=a.hash AND s.pack<>'');
    INSERT OR IGNORE INTO art_packs(pack) SELECT DISTINCT pack FROM art_sources WHERE pack<>'';
    CREATE TRIGGER IF NOT EXISTS art_default_source AFTER INSERT ON art BEGIN
      INSERT OR IGNORE INTO art_packs(pack) SELECT new.origin WHERE NOT EXISTS
        (SELECT 1 FROM art_packs WHERE automatic=new.origin);
      INSERT INTO art_sources(hash,path,pack,folder,description)
        VALUES(new.hash,'',coalesce((SELECT pack FROM art_packs WHERE automatic=new.origin),new.origin),'','');
    END;
    CREATE TRIGGER IF NOT EXISTS art_review_source AFTER UPDATE OF origin ON art WHEN old.origin='待审' BEGIN
      INSERT OR IGNORE INTO art_packs(pack) SELECT new.origin WHERE NOT EXISTS
        (SELECT 1 FROM art_packs WHERE automatic=new.origin);
      UPDATE art_sources SET pack=coalesce((SELECT pack FROM art_packs WHERE automatic=new.origin),new.origin)
        WHERE hash=new.hash AND path='' AND pack='待审';
    END;`)
}
export function packs(db) {
  return db.all(`SELECT p.pack,count(DISTINCT s.hash) n FROM art_packs p
    LEFT JOIN art_sources s ON p.pack=s.pack GROUP BY p.pack ORDER BY p.pack`)
}
function name(value) {
  const s=String(value??'').trim()
  check(s && s.length<=80 && !/[\x00-\x1f]/.test(s),'来源名称须为 1 到 80 字')
  return s
}
function current(db,pack) {
  const p=db.one('SELECT * FROM art_packs WHERE pack=?',name(pack))
  check(p,'来源已变更，请刷新后再试')
  return p
}
export function savePack(db,{from,pack}) {
  pack=name(pack)
  return transaction(db,()=>{
    if(from!==pack) check(!db.one('SELECT 1 FROM art_packs WHERE pack=?',pack),'已有同名来源')
    if(from) {
      const old=current(db,from)
      const automatic=old.automatic || (['聊天收藏','收藏','导入'].includes(from) && !db.one('SELECT 1 FROM art_packs WHERE automatic=?',from) ? from:null)
      db.run('UPDATE art_packs SET pack=?,automatic=? WHERE pack=?',pack,automatic,from)
      db.run('UPDATE art_sources SET pack=? WHERE pack=?',pack,from)
    } else db.run('INSERT INTO art_packs(pack) VALUES(?)',pack)
    return pack
  })
}
export function importArt(db,b,p) {
  const pack=p.pack?name(p.pack):db.one("SELECT pack FROM art_packs WHERE automatic='导入'")?.pack||'导入'
  if(p.existing) current(db,pack)
  return transaction(db,()=>{
    const existed=db.one("SELECT 1 FROM art_packs WHERE pack='导入'")
    const added=db.addArt(b,p.name,p.tags)
    const hash=createHash('sha256').update(b).digest('hex')
    const {id}=db.one('SELECT id FROM art WHERE hash=?',hash)
    if(added) db.run("DELETE FROM art_sources WHERE hash=? AND path=''",hash)
    if(added&&!existed&&pack!=='导入') db.run("DELETE FROM art_packs WHERE pack='导入' AND automatic IS NULL")
    db.run('INSERT OR IGNORE INTO art_packs(pack) VALUES(?)',pack)
    if(db.one('SELECT 1 FROM art_sources WHERE hash=? AND pack=?',hash,pack)) return {id,status:'duplicate'}
    const path=String(p.path||p.name||'').replaceAll('\\','/').slice(0,500)
    const key=db.one('SELECT 1 FROM art_sources WHERE hash=? AND path=?',hash,path)?randomUUID()+'/'+path:path
    db.run("INSERT INTO art_sources VALUES(?,?,?,?,'')",hash,key,pack,path.split('/').slice(0,-1).join('/'))
    return {id,status:added?'added':'linked'}
  })
}
export function moveArt(db,{id,from,pack}) {
  current(db,pack)
  return transaction(db,()=>{
    const row=db.one('SELECT hash FROM art WHERE id=?',+id)
    check(row && db.one('SELECT 1 FROM art_sources WHERE hash=? AND pack=?',row.hash,from),'表情来源已变更')
    db.run('UPDATE art_sources SET pack=? WHERE hash=? AND pack=?',pack,row.hash,from)
    return true
  })
}
export function removePack(db,{pack,token}) {
  const files=[]
  const result=transaction(db,()=>{
    current(db,pack)
    const rows=db.all(`SELECT id,hash,type,EXISTS(SELECT 1 FROM art_sources s WHERE s.hash=a.hash AND s.pack<>?) shared
      FROM art a WHERE hash IN (SELECT hash FROM art_sources WHERE pack=?) ORDER BY id`,pack,pack)
    const signature=createHash('sha256').update(JSON.stringify([pack,rows])).digest('hex')
    const doomed=rows.filter(x=>!x.shared)
    const summary={removed:doomed.length,kept:rows.length-doomed.length,token:signature}
    if(!token) return summary
    check(token===signature,'来源内容已变化，请重新确认')
    db.run('DELETE FROM art_sources WHERE pack=?',pack)
    db.run('DELETE FROM art_packs WHERE pack=?',pack)
    for(const row of doomed) {
      files.push(db.file(row))
      db.run('DELETE FROM art WHERE id=?',row.id)
    }
    return summary
  })
  return {...result,failed:removeArtFiles(db,files)}
}

const hasArtSemantics = `(caption<>'' OR tags<>'' OR visible_text<>'' OR semanticSource<>'' OR auto<>''
        OR score<>0 OR vector IS NOT NULL OR signature<>'' OR vectorDeferred<>0)`

export function clearArtSemantics(db,ids) {
  return db.run(`UPDATE art SET caption='',tags='',visible_text='',semanticSource='',auto='',score=0,
      vector=NULL,signature='',vectorDeferred=0,revision=revision+1
      WHERE id IN (SELECT value FROM json_each(?))
      AND ${hasArtSemantics}`,ids).changes
}

export function clearPackSemantics(db,{pack,token}) {
  return transaction(db,()=>{
    pack=current(db,pack).pack
    const rows=db.all(`SELECT id,revision,vector IS NOT NULL AS embedded,
      EXISTS(SELECT 1 FROM art_sources s WHERE s.hash=a.hash AND s.pack<>?) shared
      FROM art a WHERE hash IN (SELECT hash FROM art_sources WHERE pack=?)
      AND ${hasArtSemantics}
      ORDER BY id`,pack,pack)
    const stamp=createHash('sha256').update(JSON.stringify(['clearPackSemantics',pack,rows])).digest('hex')
    const count=rows.length
    if (!token) return {count,shared:rows.filter(row=>row.shared).length,token:stamp}
    check(token===stamp,'来源内容已变化，请重新确认')
    clearArtSemantics(db,JSON.stringify(rows.map(row=>row.id)))
    return {count}
  })
}
