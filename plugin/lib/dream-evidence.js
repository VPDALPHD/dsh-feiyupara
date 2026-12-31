import { day, secret, unstable } from './cues.js'
import { unclearChange } from './memory-changes.js'
import { eligible } from './dream-store.js'
import { unrefuted } from './memory-facts.js'
import { permitted } from './dream-source.js'

function loadSources(db,byId,end){
  for(const n of byId.values())n.sources=[]
  const rows=db.all(`SELECT s.noteId,s.quote sourceQuote,s.ts sourceTs,c.* FROM memory_sources s JOIN chat c ON c.id=s.seq AND c.room=s.room AND c.mid=s.mid
    WHERE s.noteId IN (SELECT value FROM json_each(?)) AND c.ts<? AND s.ts<? ORDER BY c.ts DESC,c.id DESC`,
    JSON.stringify([...byId.keys()]),end,end)
  for(const r of rows){
    const n=byId.get(r.noteId)
    const whole=r.text
    if(r.room!==n.room || r.mine || r.uid!==n.uid || r.ts!==r.sourceTs || !permitted(db,r) ||
       (whole.length>r.text.length && (unstable.test(whole) || unclearChange(whole))))n.invalid=true
    else n.sources.push(r)
  }
}

// Review and retrieval must both start with the currently authorised original messages.
// At retrieval, limit the check to the records on the selected path.
export function nightNotes(db,end,only) {
  const list=db.all(`SELECT n.*,${only?'':'v.data,v.signature,'}i.nature,i.category,i.subject,i.audience,s.thread,s.status,t.current,t.topic,
    (EXISTS(SELECT 1 FROM memory_edges e JOIN notes old ON old.id=e.dst
      WHERE e.src=n.id AND e.relation='纠正' AND old.room=n.room AND old.uid=n.uid AND old.state IN ('active','past'))
      OR EXISTS(SELECT 1 FROM memory_receipts r WHERE r.item=n.id AND r.room=n.room)) confirmedCorrection,
    EXISTS(SELECT 1 FROM note_people p WHERE p.noteId=n.id AND p.uid<>n.uid) others,
    (SELECT json_group_array(seq) FROM memory_sources WHERE noteId=n.id) seqs
    FROM notes n ${only?'':'LEFT JOIN note_vectors v ON v.noteId=n.id AND v.revision=n.revision'}
    LEFT JOIN memory_items i ON i.id=n.id LEFT JOIN memory_steps s ON s.item=n.id
    LEFT JOIN memory_threads t ON t.id=s.thread AND t.uid=n.uid AND t.room=n.room
    WHERE n.origin LIKE '自动:%' AND n.state='active' AND n.pin=0 AND n.actor='human' AND ${unrefuted}
    ${only ? 'AND n.id IN (SELECT value FROM json_each(?))' : ''}
    AND n.confirmedAt<? AND n.confirmedAt>=? ORDER BY n.confirmedAt DESC,n.id DESC LIMIT 400`,
    ...(only?[JSON.stringify(only)]:[]),end,end-60*day)
  const byRoom=new Map(),byId=new Map()
  for(const n of list) {
    if(!n.uid || n.kind==='图片' || secret.test(n.text) || !eligible(db,n.room,[n.uid]))continue
    n.seqs=JSON.parse(n.seqs)
    if(!n.seqs.length)continue
    n.seen=new Set()
    byId.set(n.id,n)
    if(!byRoom.has(n.room))byRoom.set(n.room,[])
    byRoom.get(n.room).push(n)
  }
  loadSources(db,byId,end)
  return {byId,byRoom}
}
