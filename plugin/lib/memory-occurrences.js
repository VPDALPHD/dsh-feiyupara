import {allowedStep,statesChange} from './memory-changes.js'
import {edge} from './memory-facts.js'

// A note has a unique text, but a state can recur. Reconstruct occurrences
// from independent turns (a merged message is ONE turn). Only consecutive
// repetitions are confirmations of one state.
export function occurrences(db,thread){
  const turns=new Map()
  const rows=db.all(`SELECT s.item,s.thread,s.status,s.ts recorded,v.seq,v.turn,v.ts
    FROM memory_steps s LEFT JOIN memory_sources v ON v.noteId=s.item
    WHERE s.thread=? ORDER BY s.ts,s.item,v.ts,v.seq`,thread)
  for(const {seq,turn,ts,...step} of rows){
    const key=step.item+'/'+turn
    let entry=turns.get(key)
    if(!entry){
      entry={...step,ts:ts??step.recorded,seqs:[]}
      turns.set(key,entry)
    }
    if(seq!=null){
      entry.seqs.push(seq)
      entry.ts=Math.max(entry.ts,ts)
    }
  }
  const path=[]
  for(const step of [...turns.values()].sort((a,b)=>a.ts-b.ts || a.item-b.item)){
    if(path.at(-1)?.item===step.item)path.at(-1).seqs.push(...step.seqs)
    else path.push(step)
  }
  return path
}

// Update only the current pointer. The unique note, its original timestamp,
// and all witnesses remain separate from this derived view. A deleted
// occurrence can restore an earlier pointer but cannot invent a missing edge.
export function refreshOccurrence(db,n,step,rows,a){
  const t=db.one(`SELECT t.*,i.category FROM memory_threads t JOIN memory_items i ON i.id=t.goal
    WHERE t.id=? AND t.room=? AND t.uid=?`,step.thread,n.room,n.uid)
  if(!t || !['持续事件','约定计划'].includes(t.category))return
  a.category=t.category
  if(n.actor!=='human' || !n.origin.startsWith('自动:') || !rows.length)return
  if(n.ts!==step.ts)db.run('UPDATE memory_steps SET ts=? WHERE item=?',n.ts,n.id)
  const path=occurrences(db,t.id),last=path.at(-1),previous=path.at(-2)
  if(!previous || !last || t.updated===last.ts && t.current===last.item)return
  if(t.updated<last.ts){
    if(n.id!==last.item || t.current!==previous.item || !allowedStep(previous.status,last.status) ||
      !['自述','经历'].includes(a.nature) || a.subject!==n.uid ||
      !rows.some(r=>last.seqs.includes(r.seq) && statesChange(r.text,t.topic,last.status)))return
    edge(db,n.id,previous.item,last.status==='进行中'?'补充':last.status,t.topic)
  }
  db.run('UPDATE memory_threads SET current=?,status=?,updated=? WHERE id=?',last.item,last.status,last.ts,t.id)
}
