import {norm} from './cues.js'
import {topicConflict,terminal} from './memory-changes.js'
import {recordedPath,verifiedPath} from './dream-path.js'
import {nightNotes} from './dream-evidence.js'

// The same evidence used in an answer governs whether an older initiative
// has expired. Re-read after generation; a previously allowed action can
// become obsolete while its message is in the queue.
export function closedPlan(db,r){
  if(!r?.room || !r.uid || !db.canRead(r.room) || db.config.blocked.includes(r.uid))return false
  const edited=r.edited && db.one('SELECT ts FROM chat WHERE id=? AND room=?',r.edited,r.room)?.ts
  const since=Math.max(r.created||0,edited||0)
  const heads=db.all(`SELECT t.*,g.text,
    EXISTS(SELECT 1 FROM memory_sources v WHERE v.noteId=t.goal AND v.seq IN (?,?)) direct
    FROM memory_threads t JOIN memory_items i ON i.id=t.goal JOIN notes g ON g.id=t.goal
    WHERE t.room=? AND t.uid=? AND (t.updated>=? OR t.status IN ('进行中','改期','恢复'))
    AND i.category IN ('约定计划','持续事件') AND i.subject=t.uid AND i.audience='room'
    AND g.state='active' AND g.uid=t.uid AND g.room=t.room`,
    r.clue||0,r.source||0,r.room,r.uid,since)
  const now=Date.now()
  for(const head of heads){
    if(head.goal===head.current || head.updated<since)continue
    const mentions=[r.original,r.idea].filter(s=>s && norm(s).includes(norm(head.topic)))
    if(mentions.some(s=>topicConflict(head.text,s,head.topic)) || (!head.direct && !mentions.length))continue
    if(!head.direct && heads.some(t=>t.id!==head.id && t.topic===head.topic &&
        (t.direct || !mentions.some(s=>topicConflict(t.text,s,t.topic)))))continue
    const path=recordedPath(db,head.goal,head.current)
    if(!path?.some(s=>s.ts>=since && (terminal(s.status) || s.status==='改期' && r.occasion==='time')))continue
    const {byId}=nightNotes(db,now+1,path.map(s=>s.item))
    const items=path.map(s=>byId.has(s.item) && {n:byId.get(s.item)})
    // Restoring the event does not re-authorise its old reminder.
    if(verifiedPath(db,path,items))return true
  }
  return false
}
