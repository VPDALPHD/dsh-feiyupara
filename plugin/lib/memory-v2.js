import {initThreads,attachStep} from './memory-threads.js'
import {reportedTaste} from './memory-preferences.js'
import { imageParts } from './memory-audit.js'
import {initFacts,registerFact,unrefuted} from './memory-facts.js'
import { secret, dateSpan } from './cues.js'
import { allowed, check } from './config.js'

// notes is the materialized current revision. Historical versions are never a second recall pool.
export function initV2(db) {
  db.db.exec(`
    CREATE TABLE IF NOT EXISTS memory_items(
      id INTEGER PRIMARY KEY, bot TEXT, category TEXT, subject TEXT, nature TEXT, audience TEXT,
      learned INTEGER, modified INTEGER, reviewed INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS memory_versions(
      item INTEGER,revision INTEGER,body TEXT,category TEXT,nature TEXT,changed INTEGER, PRIMARY KEY(item,revision));
    CREATE TABLE IF NOT EXISTS memory_people(item INTEGER,uid TEXT,role TEXT,PRIMARY KEY(item,uid,role));
    CREATE TABLE IF NOT EXISTS memory_evidence(
      item INTEGER,revision INTEGER,room TEXT,mid TEXT,seq INTEGER,speaker TEXT,ts INTEGER,source TEXT,
      PRIMARY KEY(item,revision,room,mid));
    CREATE INDEX IF NOT EXISTS evidence_mid ON memory_evidence(room,mid);
    CREATE TABLE IF NOT EXISTS memory_times(item INTEGER,position INTEGER,starts INTEGER,ends INTEGER,clause TEXT,PRIMARY KEY(item,position));
    CREATE TABLE IF NOT EXISTS memory_edges(src INTEGER,dst INTEGER,relation TEXT,reason TEXT,PRIMARY KEY(src,dst,relation));
    CREATE INDEX IF NOT EXISTS memory_reverse ON memory_edges(dst);
    CREATE TABLE IF NOT EXISTS memory_receipts(item INTEGER,room TEXT,mid TEXT,seq INTEGER,ts INTEGER,PRIMARY KEY(item,seq));
    CREATE INDEX IF NOT EXISTS v2_receipt ON memory_receipts(room,mid);
    CREATE TABLE IF NOT EXISTS memory_migration(oldId INTEGER PRIMARY KEY,newId INTEGER,decision TEXT,reason TEXT,refs INTEGER);
    CREATE TRIGGER IF NOT EXISTS v2_shared_loss BEFORE DELETE ON notes
      WHEN EXISTS(SELECT 1 FROM memory_items WHERE id=old.id AND audience IN ('shared','group')) BEGIN
      DELETE FROM chat_sessions WHERE room GLOB substr(old.room,1,instr(old.room,':'))||'*';
    END;
    CREATE TRIGGER IF NOT EXISTS v2_shared_edit AFTER UPDATE OF revision,state ON notes
      WHEN (new.revision<>old.revision OR old.state<>new.state) AND EXISTS(SELECT 1 FROM memory_items WHERE id=old.id AND audience IN ('shared','group')) BEGIN
      DELETE FROM chat_sessions WHERE room GLOB substr(old.room,1,instr(old.room,':'))||'*';
    END;
    CREATE TRIGGER IF NOT EXISTS v2_expire AFTER DELETE ON chat BEGIN
      UPDATE memory_evidence SET source='已到期' WHERE seq=old.id AND room=old.room;
    END;
    CREATE INDEX IF NOT EXISTS evidence_seq ON memory_evidence(seq);
    CREATE TRIGGER IF NOT EXISTS v2_remove AFTER DELETE ON notes BEGIN
      DELETE FROM memory_items WHERE id=old.id;
      DELETE FROM memory_receipts WHERE item=old.id;
      DELETE FROM memory_people WHERE item=old.id;
      DELETE FROM memory_versions WHERE item=old.id;
      DELETE FROM memory_times WHERE item=old.id;
      DELETE FROM memory_evidence WHERE item=old.id;
      DELETE FROM memory_edges WHERE src=old.id OR dst=old.id;
      DELETE FROM chat_sessions WHERE room=old.room OR room LIKE 'aux:%:'||old.room OR old.room='public';
    END;
    CREATE TRIGGER IF NOT EXISTS v2_source_loss AFTER DELETE ON memory_sources BEGIN
      DELETE FROM memory_evidence WHERE item=old.noteId AND room=old.room AND mid=old.mid;
    END;
    CREATE TRIGGER IF NOT EXISTS v2_edit AFTER UPDATE OF state,revision ON notes
      WHEN old.state<>new.state OR old.revision<>new.revision BEGIN
      DELETE FROM chat_sessions WHERE room=old.room OR room LIKE 'aux:%:'||old.room OR old.room='public';
      DELETE FROM note_vectors WHERE noteId=old.id AND new.state NOT IN ('active','past');
    END;
  `)
  initFacts(db)
  initThreads(db)
  migrate(db)
}

const pictureNote = n => n.kind === '图片' && n.actor === 'human' && n.origin?.startsWith('自动:')

export function analyze(db,n,rows) {
  // A sender shared the picture. First-person words in it belong to the picture,
  // not necessarily the sender, even when the caption contains a joke or a plan.
  if (pictureNote(n)) return { subject: '', nature: '转述', category: '共同经历' }
  const manual=n.origin==='手记', archive=n.origin?.startsWith('导入') && !n.pin
  const raw=rows.map(r=>r.text).join(' ').trim()
  const people=db.all('SELECT DISTINCT uid FROM note_people WHERE noteId=? AND uid<>?',n.id,n.uid)
  const third=people.length || reportedTaste.test(raw) || /(?:主人|老大)/.test(raw) && n.uid!==db.config.owner ||
    /(?:他|她|朋友|同事|家人|室友|别人)(?:说|喜欢|住|搬|叫|想|打算|的)/.test(raw)
  const uncertain=/可能|好像|应该是|似乎|大概|听说|我猜|估计|假如|如果|也许|[?？]/.test(raw)
  const joke=/午安才对吧|哈哈|玩笑|调侃|打趣|逗笑|揶揄|开涮/.test(raw+n.text)
  const subject=n.actor==='fish'?n.room.split(':')[0]:third ? (people.length===1 ? people[0].uid : '') : n.uid
  const nature=archive?'旧档':manual?'手记':n.actor==='fish'?'亲历':joke?'调侃':uncertain?'待核实':third?'转述':
    !raw?'来源缺失':/^(?:我|本人)|[，,。！]我/.test(raw)||/^(?:喜欢|不吃|不喝|叫我|搬到|住在|生日是)/.test(raw)||/搬完了.{0,8}就在/.test(raw)?'自述':'经历'
  const category=archive?'往事档案':n.kind==='自我记忆'||n.kind==='经验教训'?n.kind:n.actor==='fish'?'约定计划':
    (nature==='手记'||nature==='自述') && (n.slot||n.kind==='偏好'||n.kind==='称呼')?'人物事实':
    !n.uid?'群体认知':'共同经历'
  return {subject,nature,category}
}

export function recordItem(db,id) {
  const n=db.one('SELECT * FROM notes WHERE id=?',id)
  if(!n)return
  const rows=db.all(`SELECT s.*,c.uid,c.mine,c.text FROM memory_sources s LEFT JOIN chat c
    ON c.id=s.seq AND c.mid=s.mid AND c.room=s.room WHERE s.noteId=? ORDER BY s.ts`,id)
  const picture = pictureNote(n)
  if (!picture && n.actor === 'human') {
    for (const r of rows) r.text = imageParts(db, { id: r.seq, text: r.text })?.words ?? r.text
  }
  const a=analyze(db,n,rows)
  if (!picture) attachStep(db,n,a,rows)
  const bot=n.room.split(':')[0]
  const old=db.one('SELECT * FROM memory_items WHERE id=?',id)
  const modified=db.one('SELECT changed FROM memory_versions WHERE item=? AND revision=?',id,n.revision)?.changed || n.ts
  const audience=a.category==='经验教训'?'internal':a.category==='往事档案'?'archive':n.room==='public'?'public':!n.uid && n.room.includes(':g:')?'group':'room'
  db.run(`INSERT OR REPLACE INTO memory_items VALUES(?,?,?,?,?,?,?,?,?)`,
    id,bot,a.category,a.subject,a.nature,old?.audience==='shared' && a.category==='人物事实' && old.modified===modified?'shared':audience,
    old?.learned||n.ts,modified,old?.reviewed||0)
  if(a.category==='往事档案')return a
  db.run('INSERT OR IGNORE INTO memory_versions VALUES(?,?,?,?,?,?)',id,n.revision,n.text,a.category,a.nature,modified)
  db.run('DELETE FROM memory_people WHERE item=?',id)
  const role=(uid,r)=>uid && db.run('INSERT OR IGNORE INTO memory_people VALUES(?,?,?)',id,uid,r)
  role(a.subject,'主体')
  for(const p of db.all('SELECT uid FROM note_people WHERE noteId=?',id))role(p.uid,'提及')
  for(const r of rows){
    const speaker=r.mine?bot:r.uid||n.uid
    role(speaker,'发言')
    db.run('INSERT OR REPLACE INTO memory_evidence VALUES(?,?,?,?,?,?,?,?)',id,n.revision,n.room,r.mid,r.seq,speaker,r.ts,
      r.text==null?'已到期':r.mine?'肥鱼行动':picture?'图片':db.detail(r.seq).quoteId?'引用':db.detail(r.seq).imageNote?'图片':'消息')
  }
  if (picture) return a
  if(n.actor==='fish')role(n.uid,'对象')
  db.run('DELETE FROM memory_times WHERE item=?',id)
  const clauses=n.text.split(/(?=今天|今日|昨晚|昨天|明天)|[，,。；]/).filter(Boolean)
  let pos=0
  for(const s of clauses){
    const span=dateSpan(s,n.ts)
    if(span)db.run('INSERT INTO memory_times VALUES(?,?,?,?,?)',id,pos++,span[0],span[1],s)
  }
  if(pos>1)db.run('UPDATE notes SET eventAt=0 WHERE id=?',id)
  if(n.slot && a.category!=='人物事实')db.run("UPDATE notes SET slot='' WHERE id=?",id)
  registerFact(db,n,a,rows)
  return a
}

function migrate(db){
  if(db.get('memorySchema',0)>=2)return
  for(const n of db.all('SELECT * FROM notes ORDER BY id')){
    const a=recordItem(db,n.id)
    const refs=db.one('SELECT count(*) c FROM memory_evidence WHERE item=?',n.id).c
    const decision=!['active','past'].includes(n.state)?'保持停用':a.category==='往事档案'?'独立留档':
      n.pin||n.origin==='手记'?'人工保护':!refs||a.nature==='来源缺失'?'待核实':a.category
    if(decision==='待核实')db.run("UPDATE notes SET state='review' WHERE id=?",n.id)
    db.run('INSERT OR IGNORE INTO memory_migration VALUES(?,?,?,?,?)',n.id,n.id,decision,a.nature,refs)
  }
  db.db.exec(`DELETE FROM note_vectors;
    UPDATE dream_parts SET data=NULL,signature=NULL;
    UPDATE notes SET exposures=0,usedAt=0;
    DELETE FROM chat_sessions WHERE room GLOB '*:[gp]:*' AND (
      NOT json_valid(seen) OR json_extract(seen,'$.notes')<>'{}' OR json_extract(seen,'$.people')<>'{}'
      OR instr(messages,'<compacted-summary>')>0 OR instr(messages,'相关记忆')>0);`)
  const bad=db.one(`SELECT count(*) c FROM notes n LEFT JOIN memory_migration m ON m.oldId=n.id LEFT JOIN memory_items i ON i.id=n.id
    WHERE m.newId IS NULL OR i.id IS NULL OR (m.refs<>(SELECT count(*) FROM memory_evidence e WHERE e.item=n.id))`)
  check(!bad.c,'V2 迁移对账失败，原事务已撤销')
  db.set('memorySchema',2)
}

export function sharedRoomsFor(db,room) {
  const bot=/^(\d+):[gpb]:/.exec(room)?.[1]
  if(!bot)return []
  return (db.config.sharedGroups||[]).map(g=>bot+':g:'+g)
    .filter(r=>r!==room && db.canRead(r) && allowed(db.config,r.slice(bot.length+1)))
}

// A source explicitly hidden or reassigned cannot be brought back through
// ordinary recall, nor veto a different visible memory. Expiry of a chat
// log, without withdrawal, does not delete an established long-term note.
export const readableOrigin=`(coalesce(n.origin,'') NOT LIKE '自动:%' OR NOT EXISTS(
  SELECT 1 FROM memory_sources s JOIN chat c ON c.id=s.seq LEFT JOIN dialogue d ON d.id=s.seq
  WHERE s.noteId=n.id AND (s.room<>n.room OR c.room<>s.room OR c.mid<>s.mid
    OR (n.actor='human' AND n.uid<>'' AND (c.uid<>n.uid OR c.mine=1))
    OR json_extract(d.data,'$.memoryHidden')=1 OR json_extract(d.data,'$.noLearn')=1
    OR json_extract(d.data,'$.replyRemoved')=1)))`

// Scope is part of the SQL query, including secondary keyword lookups and vector candidates.
export function access(db,room,uid){
  const shared=sharedRoomsFor(db,room)
  const blocked=db.config.blocked
  const publicFacts=room.includes(':g:') && allowed(db.config,room.split(':').slice(1).join(':')) ?
    db.config.groups.map(g=>room.split(':')[0]+':g:'+g).filter(r=>r!==room && db.canRead(r) && allowed(db.config,r.split(':').slice(1).join(':'))):[]
  const ok=db.config.memory && db.canRead(room) && !blocked.includes(uid) &&
    (!db.config.bot||!/^\d+:/.test(room)||room.startsWith(db.config.bot+':'))
  if(!ok)return {sql:'0',args:[]}
  return {sql:`${unrefuted} AND n.state IN ('active','past') AND
    ((n.room=? AND (n.uid='' OR n.uid=? OR EXISTS(SELECT 1 FROM memory_items i WHERE i.id=n.id AND i.category='群体认知') OR EXISTS(SELECT 1 FROM note_people k WHERE k.noteId=n.id AND k.uid=?)))
      OR (n.room='public' AND n.uid='')
      OR (n.uid='' AND n.room IN (SELECT value FROM json_each(?)))
      OR (n.uid=? AND n.room IN (SELECT value FROM json_each(?)) AND
          EXISTS(SELECT 1 FROM memory_items i WHERE i.id=n.id AND i.audience='shared')))
    AND (coalesce(n.origin,'') NOT LIKE '导入%' OR n.pin=1 OR EXISTS(SELECT 1 FROM dream_links l JOIN dreams d ON d.id=l.dream
      WHERE l.note=n.id AND d.room=? AND d.kind='history' AND d.state='accepted'))
    AND n.uid NOT IN (SELECT value FROM json_each(?))
    AND NOT EXISTS(SELECT 1 FROM note_people k WHERE k.noteId=n.id AND k.uid IN (SELECT value FROM json_each(?)))
    AND NOT EXISTS(SELECT 1 FROM memory_items i WHERE i.id=n.id AND i.audience='internal')
    AND ${readableOrigin}`,
    args:[room,uid||'',uid||'',JSON.stringify(shared),uid||'',JSON.stringify(publicFacts),room,JSON.stringify(blocked),JSON.stringify(blocked)]}
}
export function visibleNote(db,room,uid,id){
  const {sql,args}=access(db,room,uid)
  return db.one('SELECT n.* FROM notes n WHERE n.id=? AND '+sql,id,...args)
}
export function shareFact(db,id,revision,share) {
  const n=db.one('SELECT n.*,i.category FROM notes n JOIN memory_items i ON n.id=i.id WHERE n.id=?',id)
  check(n && n.revision===revision && n.category==='人物事实' && n.room.includes(':g:') && db.canLearn(n.room) &&
    n.state==='active' && !secret.test(n.text) && !db.one('SELECT 1 FROM note_people WHERE noteId=? AND uid<>?',id,n.uid),'仅可共享本群已确认的单人事实')
  db.run('UPDATE memory_items SET audience=? WHERE id=?',share?'shared':'room',id)
  if(!share)db.run('DELETE FROM chat_sessions WHERE room GLOB ?',n.room.split(':')[0]+':*')
  return true
}
