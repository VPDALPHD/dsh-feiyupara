import {unrefuted} from './memory-facts.js'
import { currentClaim, impressionEvidence } from './dream-impression.js'
import { intactEvidence } from './dream-source.js'
export { digest } from './dream-source.js'
import { allowed, check } from './config.js'
import { secret, similarity } from './cues.js'
import { bindPeople, presentNote } from './note-people.js'
import { memoryDays } from './memory-decay.js'
import { transaction } from './ledger.js'

export function initDreams(db) {
  db.db.exec(`
    CREATE TABLE IF NOT EXISTS dreams(
      id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT, uid TEXT, kind TEXT, stamp TEXT UNIQUE,
      state TEXT, ts INTEGER, changed INTEGER, actors TEXT, evidence TEXT);
    CREATE INDEX IF NOT EXISTS dream_location ON dreams(room,state,kind);
    CREATE TABLE IF NOT EXISTS dream_links(dream INTEGER,note INTEGER,PRIMARY KEY(dream,note));
    CREATE INDEX IF NOT EXISTS dream_source ON dream_links(note);
    CREATE TABLE IF NOT EXISTS dream_parts(
      id INTEGER PRIMARY KEY AUTOINCREMENT, dream INTEGER, text TEXT, signature TEXT, data BLOB);
    CREATE INDEX IF NOT EXISTS dream_parent ON dream_parts(dream);
    CREATE TABLE IF NOT EXISTS dream_cues(
      cue TEXT PRIMARY KEY, note INTEGER NOT NULL, target INTEGER NOT NULL,
      stamp TEXT NOT NULL, night INTEGER NOT NULL) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS dream_cue_note ON dream_cues(note);
    CREATE INDEX IF NOT EXISTS dream_cue_target ON dream_cues(target);
    CREATE TRIGGER IF NOT EXISTS dream_cue_deleted AFTER DELETE ON notes BEGIN
      DELETE FROM dream_cues WHERE note=old.id OR target=old.id;
    END;
    CREATE TRIGGER IF NOT EXISTS dream_cue_changed AFTER UPDATE OF text,revision,state,pin,uid,room ON notes
      WHEN old.text<>new.text OR old.revision<>new.revision OR old.state<>new.state
        OR old.pin<>new.pin OR old.uid<>new.uid OR old.room<>new.room BEGIN
      DELETE FROM dream_cues WHERE note=old.id OR target=old.id;
    END;
    CREATE TRIGGER IF NOT EXISTS dream_cue_lost AFTER DELETE ON memory_sources BEGIN
      DELETE FROM dream_cues WHERE note=old.noteId OR target=old.noteId;
    END;
    CREATE TRIGGER IF NOT EXISTS dream_cue_more AFTER INSERT ON memory_sources BEGIN
      DELETE FROM dream_cues WHERE note=new.noteId OR target=new.noteId;
    END;
    CREATE TRIGGER IF NOT EXISTS v2_dream_forget BEFORE DELETE ON dreams WHEN old.state='accepted' BEGIN
      DELETE FROM chat_sessions WHERE room=old.room OR room LIKE 'aux:%:'||old.room;
    END;
    CREATE TRIGGER IF NOT EXISTS dream_cleanup AFTER DELETE ON dreams BEGIN
      DELETE FROM dream_links WHERE dream=old.id;
      DELETE FROM dream_parts WHERE dream=old.id;
    END;
    CREATE TRIGGER IF NOT EXISTS dream_names AFTER DELETE ON dream_parts BEGIN
      DELETE FROM note_people WHERE noteId=-old.id;
    END;
    CREATE TRIGGER IF NOT EXISTS dream_deleted AFTER DELETE ON notes BEGIN
      DELETE FROM dreams WHERE id IN (SELECT dream FROM dream_links WHERE note=old.id);
    END;
    CREATE TRIGGER IF NOT EXISTS dream_changed AFTER UPDATE OF text,revision,state,pin ON notes
      WHEN old.text<>new.text OR old.revision<>new.revision OR old.state<>new.state OR old.pin<>new.pin BEGIN
      DELETE FROM dreams WHERE id IN (SELECT dream FROM dream_links WHERE note=old.id);
    END;
    CREATE TRIGGER IF NOT EXISTS dream_lost AFTER DELETE ON memory_sources BEGIN
      DELETE FROM dreams WHERE id IN (SELECT dream FROM dream_links WHERE note=old.noteId);
    END;
    CREATE TRIGGER IF NOT EXISTS dream_more AFTER INSERT ON memory_sources BEGIN
      DELETE FROM dreams WHERE id IN (SELECT dream FROM dream_links WHERE note=new.noteId);
    END;`)
}

export function eligible(db, room, actors = [], write = true) {
  const c = db.config
  const [bot,...parts] = room.split(':')
  return c.memory && (!c.bot || bot===String(c.bot)) && allowed(c,parts.join(':')) &&
    (write ? db.canLearn(room) && db.get('memoryOrganize:'+room,true) : db.canRead(room)) && !actors.some(id=>c.blocked.includes(id))
}
function intact(db,d){
  return !!db.one('SELECT 1 FROM dream_links WHERE dream=?',d.id) && !db.one(`SELECT 1 FROM dream_links l
    LEFT JOIN notes n ON n.id=l.note WHERE l.dream=? AND (n.id IS NULL OR n.room<>? OR n.state<>'active'
    OR NOT ${unrefuted} OR EXISTS(SELECT 1 FROM note_people p WHERE p.noteId=n.id AND p.uid IN (SELECT value FROM json_each(?))))`,
    d.id,d.room,JSON.stringify(db.config.blocked)) && intactEvidence(db,d)
}
const visible = (db,d,write=false) => eligible(db,d.room,JSON.parse(d.actors),write) && intact(db,d)
export function sources(db,id) {
  return db.all('SELECT n.* FROM dream_links l JOIN notes n ON n.id=l.note WHERE l.dream=? ORDER BY n.ts,n.id',id)
}
export function saveDream(db,plan,texts) {
  const {kind,room,uid,stamp,notes,actors}=plan
  const evidence=kind==='impression' && texts.length?impressionEvidence(texts[0],plan):plan.evidence
  return transaction(db,()=>{
    const result=db.run('INSERT OR IGNORE INTO dreams(room,uid,kind,stamp,state,ts,changed,actors,evidence) VALUES(?,?,?,?,?,?,?,?,?)',
      room,uid,kind,stamp,texts.length?'pending':'skip',Date.now(),Date.now(),JSON.stringify(actors),JSON.stringify(evidence))
    if(!result.changes) return false
    const id=Number(result.lastInsertRowid)
    for(const n of notes){
      db.run('INSERT INTO dream_links VALUES(?,?)',id,n.id)
      db.run('UPDATE memory_items SET reviewed=? WHERE id=?',Date.now(),n.id)
    }
    for(const text of texts) {
      const part=db.run('INSERT INTO dream_parts(dream,text) VALUES(?,?)',id,text)
      // Negative IDs isolate derived mentions from immutable positive note IDs.
      if(kind!=='history') bindPeople(db,{room,id:-Number(part.lastInsertRowid),text,ts:Date.now()})
    }
    return !!texts.length
  })
}
// A review may stay in the owner's history for undo. A later, distinct
// step retires its authority to describe the present, even before sleep.
// The predicate is evaluated again inside the acceptance transaction.
export const currentEvent=`(d.kind<>'event' OR NOT EXISTS(
  SELECT 1 FROM dream_links link JOIN memory_steps step ON step.item=link.note
  JOIN memory_threads t ON t.id=step.thread AND t.room=d.room
  WHERE link.dream=d.id AND NOT EXISTS(
    SELECT 1 FROM dream_links last WHERE last.dream=d.id AND last.note=t.current)))`

function outdated(db,d){
  if(d.kind==='event')return !db.one('SELECT 1 FROM dreams d WHERE d.id=? AND '+currentEvent,d.id)
  if(d.kind==='impression'){
    const part=db.one('SELECT text FROM dream_parts WHERE dream=?',d.id)
    return !part || !currentClaim(db,{...d,text:part.text})
  }
  return false
}
export function dreamAction(db,{id,action,changed}) {
  return transaction(db,()=>{
    const d=db.one('SELECT * FROM dreams WHERE id=?',Number(id))
    check(d && d.changed===changed && visible(db,d,true),'记录或权限已变化，请刷新')
    const state={accept:'accepted',ignore:'ignored',undo:'pending'}[action]
    check(state && (action==='undo'?['accepted','ignored'].includes(d.state):d.state==='pending'),'操作已过期')
    if(state==='accepted')check(!outdated(db,d),'此后有新变化，请核对最新记录')
    if(state==='accepted' && d.kind==='event') {
      check(!db.one(`SELECT 1 FROM dream_links a JOIN dream_links b ON b.note=a.note
        JOIN dreams d ON d.id=b.dream WHERE a.dream=? AND d.kind='event' AND d.state='accepted' AND ${currentEvent}`,d.id),'已有采纳的回忆，请先撤销旧版本')
    }
    db.run('UPDATE dreams SET state=?,changed=? WHERE id=?',state,Math.max(Date.now(),d.changed+1),d.id)
    if(state!=='accepted') db.run('UPDATE dream_parts SET signature=NULL,data=NULL WHERE dream=?',d.id)
    else if(!['impression','lesson'].includes(d.kind)) for(const p of db.all('SELECT id FROM dream_parts WHERE dream=?',d.id))
      db.queueNoteVector?.('dream:'+p.id)
    if(action==='undo')db.run('DELETE FROM chat_sessions WHERE room=? OR room LIKE ?',d.room,'aux:%:'+d.room)
    return true
  })
}
export function dreamPage(db,p) {
  const category=p.kind==='history'?'history':'night'
  const rows=db.all(`SELECT * FROM dreams WHERE state<>'skip' AND (kind='history')=? ORDER BY ts DESC,id DESC`,+(category==='history'))
    .filter(d=>visible(db,d))
  const stats={pending:0,accepted:0,ignored:0}
  for(const d of rows) stats[d.state]++
  const selected=rows.filter(d=>d.state===p.state)
  const page=Math.min(Math.max(0,Math.trunc(Number(p.page)||0)),Math.max(0,Math.ceil(selected.length/5)-1))
  const items=selected.slice(page*5,page*5+5).map(d=>({
    id:d.id,changed:d.changed,room:d.room,uid:d.uid,ts:d.ts,kind:d.kind,state:d.state,editable:visible(db,d,true),outdated:outdated(db,d),
    notes:sources(db,d.id).map(n=>({id:n.id,text:n.text,ts:n.ts})),
    parts:db.all('SELECT id,text FROM dream_parts WHERE dream=? ORDER BY id',d.id).map(r=>r.text),
    evidence:db.all(`SELECT nick,mine,ts,text FROM chat WHERE room=? AND id IN
      (SELECT json_extract(value,'$.id') FROM json_each(?)) ORDER BY ts,id`,d.room,d.evidence)
      .filter(r=>!secret.test(r.text)).map(r=>({who:r.mine?'肥鱼':r.nick,ts:r.ts,text:r.text.slice(0,200)}))
  }))
  return {items,stats,page,total:selected.length}
}
export function impression(db,room,uid) {
  const d=db.one(`SELECT d.*,p.text,p.id pid FROM dreams d JOIN dream_parts p ON p.dream=d.id
    WHERE d.room=? AND d.uid=? AND d.kind='impression' AND d.state='accepted' ORDER BY d.changed DESC LIMIT 1`,room,uid)
  if(d && visible(db,d) && currentClaim(db,d)) return presentNote(db,{id:-d.pid,room,text:d.text}).resolvedText
}
export function dreamParts(db,room,ids,withVectors=true) {
  const args=[]
  let filter=''
  if(room){filter+=' AND d.room=?';args.push(room)}
  if(ids){filter+=' AND p.id IN (SELECT value FROM json_each(?))';args.push(JSON.stringify(ids))}
  const readable=new Map()
  return db.all(`SELECT d.id dream,d.actors,d.room,d.kind,d.uid,d.state,d.ts,d.evidence,p.id part,p.text,p.signature,${withVectors?'p.data':'NULL data'},
    (SELECT json_group_array(note) FROM dream_links WHERE dream=d.id) refs
    FROM dreams d JOIN dream_parts p ON p.dream=d.id WHERE d.state='accepted' AND d.kind NOT IN ('impression','lesson') AND ${currentEvent}`+filter,...args)
    .filter(d=>{
      if(!readable.has(d.room)) readable.set(d.room,eligible(db,d.room,[],!room))
      return readable.get(d.room) && intact(db,{...d,id:d.dream}) && !JSON.parse(d.actors).some(id=>db.config.blocked.includes(id)) && !secret.test(d.text)
    })
}
// Resolve the underlying records first. A summary can never expand the caller's scope.
export function projectDreams(db,room,rows,q,scores) {
  const byId=new Map(rows.map(n=>[n.id,n]))
  const best=new Map(), hidden=new Set()
  const original=/最初|原计划|当初|原先|原本|最早|原话/.test(q.split('\n')[0])
  for(const part of dreamParts(db,room,null,false)) {
    if(original && part.kind==='event')continue
    const members=JSON.parse(part.refs).map(id=>byId.get(id))
    if(!members.length || members.some(n=>!n || n.room!==room || n.state!=='active')) continue
    const n=members.sort((a,b)=>b.ts-a.ts)[0]
    const v=scores?.dream?.get(part.part)
    const match=similarity(q.split('\n')[0],part.text)*2+(v??0)
    if(best.has(n.id) && best.get(n.id).match>=match) continue
    best.set(n.id,{match,part,v,members})
  }
  for(const [id,{part,v,members}] of best) {
    const n=byId.get(id)
    n.part=part.part
    n.dreamBaseDays=memoryDays(n)
    if(part.kind==='event'){
      for(const m of members.slice(1)) hidden.add(m.id)
      n.keywords=[n.keywords,...members.map(m=>m.text)].join(' ').slice(0,500)
      const view=presentNote(db,{room,id:-part.part,text:part.text})
      if(members.some(m=>['调侃','转述','待核实'].includes(m.nature)))n.nature='待核实'
      n.dreamSources=members.map(m=>m.id)
      n.dreamEvidence=JSON.parse(part.evidence).map(x=>x.id)
      n.text=view.resolvedText
      n.participants=view.participants
    } else { n.text=part.text; n.keywords='' }
    if(scores){
      // The original long note vector only represents its head. Never apply it to a different slice.
      if(part.kind==='history')scores.delete(id)
      const max=Math.max(v??-1,...members.map(m=>scores.get(m.id)??-1))
      if(max>=0) scores.set(id,max)
      for(const m of members.slice(1)) scores.delete(m.id)
    }
  }
  return rows.filter(n=>!hidden.has(n.id))
}
