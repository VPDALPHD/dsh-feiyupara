import {day,norm,secret,unstable} from './cues.js'
import {permitted} from './dream-source.js'
import {learningSource} from './memory-audit.js'

export const correctionReason='本人明确更正原值'
const error=/(?:之前|刚才|刚刚|上回|上次)?我?(?:认错|记错|说错|看错|弄错|搞错)了?/
const indirect=/[他她]|朋友|同事|家人|姐姐?|妹妹?|哥哥?|弟弟?|爸爸?|妈妈?|据说|听说|别人|转述|假如|好像|可能|猜|比如|[「“"\n]/
const clean=s=>norm(s).replace(/^(?:我|本人)?(?:说的|之前的|上次的|上回的)?/,'')
export function revision(text){
  if(!error.test(text) || !text.includes('不是') || indirect.test(text) || unstable.test(text))return
  const s=clean(text.replace(error,''))
  const pair=s.match(/^(.{2,20}?)不是(.{2,20}?)(?:而是|其实是|应该是|是)(.{2,20}?)$/u)
  if(!pair || pair.slice(1).some(x=>/不是|或者|还是|的话|说错|记错|没有|其实/.test(x)))return
  const [,subject,old,value]=pair
  if(old.includes(value) || value.includes(old))return
  return {subject,old,value}
}

function replaces(text,change){
  const earlier=revision(text)
  return earlier?earlier.subject===change.subject && earlier.value===change.old:
    clean(text)===change.subject+'是'+change.old
}

// Both sides must still be literal, independent observations, including
// older versions no longer eligible for ordinary retrieval.
function witness(db,n){
  if(!n || n.actor!=='human' || n.pin || n.state!=='active' || n.origin?.startsWith('自动:')!==true ||
    n.subject!==n.uid || !['经历','自述'].includes(n.nature) || n.audience!=='room' || n.slot ||
    unstable.test(n.text) || secret.test(n.text) || indirect.test(n.text) ||
    db.one('SELECT 1 FROM note_people WHERE noteId=? AND uid<>?',n.id,n.uid))return false
  const sources=db.all('SELECT * FROM memory_sources WHERE noteId=?',n.id)
  return sources.length>0 && sources.every(s=>{
    if(s.room!==n.room || s.quote)return false
    const d=db.detail(s.seq)
    if(d.quoteId||d.quoteUid||d.imageNote||d.replyMid)return false
    const r=learningSource(db,{...s,uid:n.uid})
    return r && r.ts===s.ts && permitted(db,r) && norm(r.text)===norm(n.text)
  })
}
const columns='n.*,i.nature,i.subject,i.audience,i.category'
const fromNote=' FROM notes n JOIN memory_items i ON i.id=n.id '

// A correction must identify a single previous assertion. Don't retire
// an arbitrary neighbouring note when the user gives an explicit value.
export function replacement(db,n){
  const change=revision(n.text)
  if(!change)return
  const row=db.one('SELECT '+columns+fromNote+'WHERE n.id=?',n.id)
  if(!witness(db,row))return {id:0}
  const old=db.all('SELECT '+columns+fromNote+`
    WHERE n.room=? AND n.uid=? AND n.state='active' AND n.confirmedAt>=? AND n.confirmedAt<?
    AND n.id<>? AND NOT EXISTS (SELECT 1 FROM memory_edges e JOIN notes c ON c.id=e.src
      WHERE e.dst=n.id AND e.relation='纠正' AND c.state IN ('active','past'))`,
    n.room,n.uid,n.ts-60*day,n.ts,n.id)
    .filter(o=>replaces(o.text,change) && witness(db,o))
  return {id:old.length===1?old[0].id:0}
}

// Only the original speaker can use a discarded expression as a direct cue.
// Re-evaluate every link at read time. Never copy a rejected value into
// the response or create a fresh confirmation from a previous review.
export function correctedSource(db,room,uid,phrase,now){
  // Resolve the old row by the edge's destination. SQLite's unrestricted
  // join order otherwise pairs every note by this speaker with every other
  // note before checking whether a correction exists.
  const links=db.all(`SELECT e.src,e.dst,src.text FROM memory_edges e
    JOIN notes src ON src.id=e.src CROSS JOIN notes old ON old.id=e.dst
    WHERE e.relation='纠正' AND e.reason=? AND src.room=? AND old.room=src.room
    AND src.uid=? AND old.uid=src.uid AND src.confirmedAt BETWEEN ? AND ?
    AND src.state='active' AND old.state='active'`,correctionReason,room,uid,now-60*day,now)
  const roots=links.filter(e=>revision(e.text)?.old===phrase)
  if(!roots.length){
    // A withdrawal can remove a link altogether. If two remaining,
    // independently visible statements disagree about this same subject,
    // neither the old value nor an inferred bridge is a safe answer.
    const rows=db.all('SELECT '+columns+fromNote+`
      WHERE n.room=? AND n.uid=? AND n.state='active' AND n.actor='human'
      AND n.confirmedAt BETWEEN ? AND ? AND (instr(n.text,'不是')>0 OR instr(lower(n.text),?)>0)
      AND NOT EXISTS(SELECT 1 FROM memory_edges e JOIN notes c ON c.id=e.src
        WHERE e.dst=n.id AND e.relation='纠正' AND c.state IN ('active','past'))`,
      room,uid,now-60*day,now,phrase)
    for(const n of rows){
      const x=revision(n.text)
      if(!x || x.value===phrase || !witness(db,n))continue
      if(rows.some(r=>r.confirmedAt<n.ts && replaces(r.text,{subject:x.subject,old:phrase}) && witness(db,r)))return null
    }
    return
  }
  if(roots.length!==1)return null
  const read=id=>db.one('SELECT '+columns+fromNote+'WHERE n.id=? AND n.room=? AND n.uid=?',id,room,uid)
  let current=read(roots[0].dst)
  if(!witness(db,current))return null
  const path=[current.id]
  while(true){
    const options=links.filter(e=>e.dst===current.id)
    if(!options.length)break
    if(options.length!==1)return null
    const next=read(options[0].src)
    const change=next && revision(next.text)
    if(!change || current.confirmedAt>=next.ts || !replaces(current.text,change) || !witness(db,next))return null
    path.push(next.id)
    current=next
  }
  if(path.length<2 || db.one(`SELECT 1 FROM memory_edges e JOIN notes n ON n.id=e.src
    WHERE e.dst=? AND e.relation='纠正' AND n.state IN ('active','past')`,current.id))return null
  return {current,path}
}
