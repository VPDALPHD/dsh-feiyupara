import { day, norm, unstable } from './cues.js'
import { digest, eligible } from './dream-store.js'
import { nightNotes } from './dream-evidence.js'
import { impressionTerms } from './dream-review.js'
import { transaction } from './ledger.js'
import { learningSource } from './memory-audit.js'
import { readableOrigin, access } from './memory-v2.js'
import { unrefuted } from './memory-facts.js'
import { nameTerms, topicWeights } from './memory-signals.js'
import { recordedPath, verifiedPath } from './dream-path.js'
import { presentNote } from './note-people.js'

import { cueQuestion, usableTerm } from './memory-question.js'
import { eventMention } from './memory-changes.js'
import { correctedSource } from './memory-corrections.js'
import { presentEvent, uncertain } from './memory-event-view.js'

export const cueVersion=3
const key=(room,uid,word,progress=false)=>digest([room,uid,progress?['进展',word]:word])
const surface=s=>s.normalize('NFKC').toLowerCase()
const includes=(n,phrase)=>surface(n.text).includes(phrase) && n.sources.some(r=>surface(r.text).includes(phrase))
function supported(db,n,names){
  if(!n || n.invalid || n.others || n.slot || n.subject!==n.uid || n.audience!=='room' ||
    !['自述','经历'].includes(n.nature) || !['共同经历','约定计划','持续事件'].includes(n.category) ||
    !n.sources.length || n.sources.length!==n.seqs.length || unstable.test(n.text))return
  const terms=new Set(), proof=[]
  const text=surface(n.text)
  for(const r of n.sources){
    const source=learningSource(db,{...r,seq:r.id})
    const detail=db.detail(r.id)
    if(!source || r.sourceQuote || detail.quoteUid || detail.quoteId || detail.replyMid || detail.imageNote ||
       /\[图片|\[收到表情/.test(source.text) || unstable.test(source.text))return
    proof.push([r.id,r.mid,r.ts,source.text])
    const words=impressionTerms(r.text,names)
    // Chinese segmentation may split an established activity like 看展.
    if(n.topic && r.text.includes(n.topic) && !names.has(n.topic))words.add(norm(n.topic))
    for(const term of words){
      if(usableTerm(term) && text.includes(term))terms.add(term)
    }
  }
  if(!terms.size)return
  const stamp=digest([n.id,n.revision,n.room,n.uid,n.text,n.confirmedAt,n.thread,n.current,n.status,n.topic,proof])
  return {n,terms,stamp}
}

// Carry only still useful work across a busy night. A second, bounded pass
// can restore displaced event steps, corrections and adopted summary details.
// Re-open original messages, never count an earlier rehearsal as a witness.
function reviewRooms(db,{byRoom,byId},night){
  const ids=db.all(`WITH priority AS (
    SELECT DISTINCT c.note id FROM dream_cues c
    WHERE c.night BETWEEN ? AND ? AND (
      c.note<>c.target OR EXISTS (SELECT 1 FROM dream_links l JOIN dreams d ON d.id=l.dream
        WHERE l.note=c.note AND d.kind='event' AND d.state='accepted') OR
      EXISTS (SELECT 1 FROM memory_edges e WHERE e.src=c.note AND e.relation='纠正') OR
      EXISTS (SELECT 1 FROM memory_receipts r WHERE r.item=c.note))
    UNION SELECT t.current FROM memory_threads t JOIN memory_items i ON i.id=t.goal
      WHERE t.goal<>t.current AND t.updated BETWEEN ? AND ? AND i.category IN ('约定计划','持续事件')
    UNION SELECT e.src FROM memory_edges e JOIN notes n ON n.id=e.src
      WHERE e.relation='纠正' AND n.confirmedAt BETWEEN ? AND ?
    UNION SELECT r.item FROM memory_receipts r WHERE r.ts BETWEEN ? AND ?
    UNION SELECT value FROM json_each(?)
  ), replay AS (
    SELECT id FROM priority UNION
    SELECT s.item FROM memory_steps s JOIN memory_steps p ON p.thread=s.thread JOIN priority a ON a.id=p.item
  )
  SELECT n.id FROM replay JOIN notes n USING(id)
  WHERE n.id NOT IN (SELECT value FROM json_each(?)) AND n.confirmedAt BETWEEN ? AND ?
    AND n.state='active' AND n.pin=0 AND n.actor='human' AND n.origin LIKE '自动:%'
  ORDER BY n.confirmedAt DESC,n.id DESC LIMIT 400`,
    night-2*day,night,night-2*day,night-1,night-2*day,night-1,night-2*day,night-1,
    JSON.stringify([...byId.values()].filter(n=>n.thread).map(n=>n.id)),
    JSON.stringify([...byId.keys()]),night-60*day,night-1).map(r=>r.id)
  if(!ids.length)return {rooms:byRoom,extra:0}
  const more=nightNotes(db,night,ids)
  const rooms=new Map(byRoom)
  for(const [room,bucket] of more.byRoom)rooms.set(room,[...(byRoom.get(room)||[]),...bucket])
  return {rooms,extra:more.byId.size}
}

function addPairs(items){
  // Index a contiguous pair only when neither part alone distinguishes
  // the note. The pair must occur within one original and in this note.
  const counts=new Map()
  for(const {terms} of items)for(const t of terms)counts.set(t,(counts.get(t)||0)+1)
  for(const {n,terms} of items){
    const ambiguous=[...terms].filter(t=>counts.get(t)>1)
    for(const a of ambiguous)for(const b of ambiguous){
      if(a!==b && a.length+b.length<=24 && includes(n,a+b))terms.add(a+b)
    }
  }
}

export function rehearse(db,batch,night){
  const {rooms,extra}=reviewRooms(db,batch,night)
  const index=new Map()
  const offer=(path)=>{
    const first=path[0],last=path.at(-1)
    const row=[first.n.id,last.n.id,digest(path.map(x=>x.stamp))]
    for(const term of first.terms){
      const cue=key(first.n.room,first.n.uid,term,path.length>1)
      index.set(cue,index.has(cue)?null:row)
    }
  }
  for(const [room,notes] of rooms){
    const names=nameTerms(db,room), checked=new Map(), authors=new Map()
    for(const n of notes){
      const src=supported(db,n,names)
      if(!src)continue
      checked.set(n.id,src)
      if(!authors.has(n.uid))authors.set(n.uid,[])
      authors.get(n.uid).push(src)
    }
    for(const items of authors.values())addPairs(items)
    for(const src of checked.values()){
      const {n}=src
      if(!n.thread || n.current===n.id){offer([src]);continue}
      const steps=recordedPath(db,n.id,n.current)
      if(!steps)continue
      const path=steps.map(s=>checked.get(s.item))
      if(verifiedPath(db,steps,path))offer(path)
    }
  }
  return transaction(db,()=>{
    db.run('DELETE FROM dream_cues')
    const insert=db.db.prepare('INSERT INTO dream_cues(cue,note,target,stamp,night) VALUES(?,?,?,?,?)')
    const notes=new Set(),progress=new Set()
    for(const [cue,row] of index){
      if(!row)continue
      insert.run(cue,...row,night)
      notes.add(row[0])
      if(row[0]!==row[1])progress.add(row[0])
    }
    return {version:cueVersion,notes:notes.size,progress:progress.size,extra}
  })
}

// A group member can explicitly ask about their own statement. Without
// that subject, a competing speaker in the same room is a veto, never a
// source. Re-check even newer notes outside the night window.
function competition(db,room,uid,question,ids){
  const {own,phrase}=question
  // SQLite lower() does not normalize full-width input. Use the same
  // text normalization as the night index, stopping at the first conflict.
  const competing=db.db.prepare(`SELECT n.uid,n.text,c.text raw,i.category FROM notes n
    JOIN memory_items i ON i.id=n.id AND i.audience<>'internal'
    LEFT JOIN memory_sources s ON s.noteId=n.id
    LEFT JOIN chat c ON c.id=s.seq AND c.mid=s.mid AND c.uid=n.uid AND c.room=n.room
    WHERE n.room=? AND (?=0 OR n.uid=?)
    AND n.id NOT IN (SELECT value FROM json_each(?)) AND n.state='active'
    AND n.uid NOT IN (SELECT value FROM json_each(?))
    AND NOT EXISTS(SELECT 1 FROM note_people p WHERE p.noteId=n.id AND p.uid IN (SELECT value FROM json_each(?)))
    AND n.actor='human' AND n.origin NOT LIKE '导入%' AND ${unrefuted} AND ${readableOrigin}`)
  const blocked=JSON.stringify(db.config.blocked)
  for(const r of competing.iterate(room,+own,uid,JSON.stringify(ids),blocked,blocked)){
    if(question.progress && r.uid===uid && r.category==='共同经历' &&
      !eventMention(r.text) && !eventMention(r.raw||''))continue
    if(surface(r.text).includes(phrase) || (r.raw && surface(r.raw).includes(phrase)))return true
  }
  return false
}

function indexedCue(db,room,uid,{phrase,progress},now,names,weightOf){
  if(!db.config.dream)return
  const terms=impressionTerms(phrase,names)
  if(!names.has(phrase))terms.add(phrase)
  const keys=[...terms].filter(t=>usableTerm(t) && weightOf(t)>=.55).map(t=>key(room,uid,t,progress))
  if(!keys.length)return
  const hits=db.all('SELECT * FROM dream_cues WHERE cue IN (SELECT value FROM json_each(?))',JSON.stringify(keys))
  const hit=hits[0]
  if(!hit || hit.night>now || now-hit.night>2*day || hits.some(r=>r.note!==hit.note))return
  if(progress===(hit.note!==hit.target))return hit
}

export function rehearsedCue(db,room,uid,q,now,rows,weightOf,names){
  if(!uid || !db.config.dream || !db.config.learn)return
  const question=cueQuestion(q,now)
  if(!question || question.progress || !eligible(db,room,[uid]))return
  names??=nameTerms(db,room)
  const hit=indexedCue(db,room,uid,question,now,names,weightOf)
  if(!hit)return
  const {note,stamp}=hit
  const row=rows.find(r=>r.room===room && r.uid===uid && r.state==='active' &&
      (r.part?r.dreamSources?.includes(note):r.id===note))
  if(!row || !['经历','自述','已承认误会'].includes(row.nature))return
  const original=nightNotes(db,now,[note]).byId.get(note)
  const src=supported(db,original,names)
  if(!src || digest([src.stamp])!==stamp || !includes(original,question.phrase) ||
      competition(db,room,uid,question,[note]))return
  const detail=row.part && !norm(row.text).includes(question.phrase)
    ? presentNote(db,original,room).resolvedText : ''
  return {id:row.id,detail,source:note}
}

// A decision about one named episode is resolved against its source chain.
// Without an index, a partial cue must be repeated throughout the episode.
// Neither path writes to the index or treats an accepted summary as new proof.
export function directMemories(db,room,uid,q,now,limit){
  if(!uid || !db.config.learn || limit<=0)return
  const question=cueQuestion(q,now)
  if(!question || !(question.progress||question.own) || !eligible(db,room,[uid]))return
  const {phrase}=question
  if(!question.progress){
    const found=correctedSource(db,room,uid,phrase,now)
    if(found===undefined || nameTerms(db,room).has(phrase))return
    if(!found || competition(db,room,uid,question,found.path))return uncertain('更正记录缺少唯一、可核对的依据。')
    const {id,revision,ts,actor,state,nature,category,text}=found.current
    return [{id,revision,room,uid,ts,actor,state,nature,category,text,kind:'本人更正',
      basis:['本人更正原话'],memoryMode:'explicit',eventSources:found.path}]
  }
  const names=nameTerms(db,room)
  if(names.has(phrase))return
  const weightOf=topicWeights(db,room,q,names)
  const hit=indexedCue(db,room,uid,question,now,names,weightOf)
  const {sql,args}=access(db,room,uid)
  const heads=db.all(`SELECT t.*,n.text FROM memory_threads t
    JOIN notes n ON n.id=t.goal JOIN memory_items i ON i.id=n.id
    WHERE t.room=? AND t.uid=? AND n.uid=t.uid AND n.room=t.room AND n.state='active'
      AND t.updated<=? AND n.confirmedAt>=? AND i.category IN ('约定计划','持续事件')
      AND n.actor='human' AND n.pin=0 AND n.origin LIKE '自动:%' AND i.subject=n.uid
      AND i.audience='room' AND i.nature IN ('自述','经历') AND `.concat(sql),
    room,uid,now,now-60*day,...args)
    .filter(t=>surface(t.text).includes(phrase) &&
      (t.goal===hit?.note || phrase.includes(norm(t.topic)) ||
        (question.own && weightOf(phrase)>=.55)))
  if(!heads.length)return
  if(heads.length>1)return uncertain('事项不唯一，需确认指的是哪一次。')
  const {goal,current}=heads[0]
  const steps=recordedPath(db,goal,current)
  if(!steps){
    if(goal===current)return
    return uncertain('当前进展缺少完整依据。')
  }
  const ids=steps.map(s=>s.item)
  const {byId}=nightNotes(db,now+1,ids)
  const path=ids.map(id=>supported(db,byId.get(id),names))
  const verified=verifiedPath(db,steps,path)
  if(!verified)return uncertain('当前进展缺少完整依据。')
  const first=path[0].n
  if(!includes(first,phrase))return
  const indexed=hit?.note===goal && hit.target===current && hit.stamp===digest(path.map(x=>x.stamp))
  if(!phrase.includes(norm(first.topic))){
    // A two-step link whose last message omits the query word still
    // requires an intact nightly index. A repeated literal can stand
    // on its own when the speaker explicitly asks about their report.
    const repeated=path.every(x=>includes(x.n,phrase))
    if(!hit){
      if(!path[0].terms.has(phrase))return
      if(!repeated && path.length===2)return
    }else if(!indexed){
      // Yesterday's index may still locate the episode, but cannot
      // vouch for a later result or an edit to the indexed prefix.
      const prefix=path.findIndex(x=>x.n.id===hit.target)
      if(!(prefix>0 && prefix<path.length-1 && first.id===hit.note &&
        path.slice(0,prefix+1).every(x=>x.n.confirmedAt<hit.night) &&
        digest(path.slice(0,prefix+1).map(x=>supported(db,{...x.n,current:hit.target},names)?.stamp))===hit.stamp))
        return uncertain('历史线索已变化，需要重新确认。')
    }
    if(path.length>2 && !repeated)return uncertain('中间记录没有完整说明所指。')
  }
  // When an intermediate step omits the place, a second event in another
  // place can also explain the step. It is no longer a unique bridge.
  const loose=phrase.includes(norm(first.topic)) && path.some(x=>!includes(x.n,phrase))
  if(competition(db,room,uid,loose?{...question,phrase:norm(first.topic)}:question,ids))
    return uncertain('事项或当事人不明确，需确认所指。')
  return presentEvent(db,verified,question,limit,indexed)
}
