import { eventStatus, negatedChange, statesChange, topicConflict, allowedStep } from './memory-changes.js'
import { occurrences } from './memory-occurrences.js'
import { learningSource } from './memory-audit.js'
import { norm, unstable } from './cues.js'
import { observation } from './memory-observation.js'

// Read the entire recorded episode, including steps that might now be
// ineligible. A missing or filtered step must never turn into a shortcut.
export function recordedPath(db,firstId,lastId){
  const head=db.one('SELECT * FROM memory_threads WHERE goal=? AND current=?',firstId,lastId)
  if(!head?.topic || !['进行中','完成','拒绝','取消','改期','恢复'].includes(head.status))return
  const steps=occurrences(db,head.id)
  if(steps.length<2 || steps.length>400 || steps[0].item!==firstId || steps.at(-1).item!==lastId ||
    steps.at(-1).status!==head.status || steps.at(-1).ts!==head.updated)return
  const {room,uid,topic,id}=head
  const peers=db.all('SELECT n.text FROM memory_threads t JOIN notes n ON n.id=t.goal WHERE t.room=? AND t.uid=? AND t.topic=? AND t.id<>? AND t.updated>=? AND n.state=?',
      room,uid,topic,id,steps[0].ts,'active')
  if(peers.length){
    const goal=db.one('SELECT text FROM notes WHERE id=?',firstId)
    if(!goal || peers.some(r=>!topicConflict(goal.text,r.text,topic)))return
  }
  return steps
}

export function verifiedPath(db,steps,items){
  if(!steps || steps.length!==items.length || items.some(x=>!x))return false
  const a=items[0].n, seen=new Set(), texts=[]
  const {thread,topic,category}=a
  if(!thread || !topic || !['约定计划','持续事件'].includes(category))return false
  const verified=[]
  let latest=0
  for(const [i,{n:stored}] of items.entries()){
    let n=stored
    const step=steps[i]
    if(n.id!==step.item || n.status!==step.status || n.ts!==step.recorded || n.thread!==thread ||
      n.current!==a.current || n.room!==a.room || n.uid!==a.uid || n.category!==category || n.topic!==topic ||
      !n.text.includes(topic) || !step.seqs.length || step.seqs.some(s=>seen.has(s)) ||
      n.invalid || n.others || n.slot || n.subject!==n.uid || n.audience!=='room' ||
      !['经历','自述'].includes(n.nature) || n.sources.length!==n.seqs.length)return false
    // Read the complete originals before using the short review excerpts.
    // Qualifiers and a later denial may fall beyond the excerpt boundary.
    const witnesses=n.sources.filter(r=>step.seqs.includes(r.id))
    if(witnesses.length!==step.seqs.length)return false
    const originals=[]
    for(const r of witnesses){
      const d=db.detail(r.id)
      if(r.sourceQuote || d.quoteId || d.quoteUid || d.replyMid || d.imageNote)return false
      const source=learningSource(db,{...r,seq:r.id})
      if(!source || unstable.test(source.text) || source.ts!==r.sourceTs)return false
      if(source.text.includes(topic))originals.push(source)
    }
    // Legacy notes were often third-person paraphrases. Reconstruct a
    // verified reading for this use only, without rewriting their history.
    if(originals.length===1 && witnesses.length===1 && !norm(originals[0].text).includes(norm(n.text))){
      const text=observation(originals[0].text,n.text)
      if(!text)return false
      n={...n,text}
    }
    if(i===0){
      if(n.status!=='进行中' || eventStatus(n.text) || negatedChange.test(n.text))return false
    }else{
      const previous=steps[i-1]
      if(step.ts<=previous.ts || !allowedStep(previous.status,n.status) ||
        !statesChange(n.text,topic,n.status) ||
        !db.one('SELECT 1 FROM memory_edges WHERE src=? AND dst=? AND relation=? AND reason=?',
          n.id,steps[i-1].item,n.status==='进行中'?'补充':n.status,topic))return false
    }
    // A correct status word cannot validate an invented reason, date or
    // place in a machine-composed note. Only promote source-backed text.
    if(!originals.some(r=>norm(r.text).includes(norm(n.text))) ||
      originals.some(r=>r.ts<=latest || (i ? !statesChange(r.text,topic,n.status)
      : eventStatus(r.text) || negatedChange.test(r.text))))return false
    // Compare against *all* earlier qualifiers. An unqualified middle step
    // must not act as a bridge between two different destinations.
    for(const text of [n.text,...originals.map(r=>r.text)]){
      if(texts.some(s=>topicConflict(s,text,topic)))return false
      texts.push(text)
    }
    latest=Math.max(...originals.map(r=>r.ts))
    for(const s of step.seqs)seen.add(s)
    verified.push({...n,ts:step.ts,isLast:i===steps.length-1})
  }
  return verified
}
