import { createHash } from 'node:crypto'
import { clean } from './config.js'
import { day, secret } from './cues.js'
import { imageParts } from './memory-audit.js'

export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')

// A cleared context cannot feed a new review. Already approved long-term
// memories remain readable, subject to subsequent edits and revocations.
export function permitted(db,r,review=true){
  const d=db.detail(r.id)
  if((review && r.id<=db.contextStart(r.room)) || d.noLearn || d.memoryHidden || d.replyRemoved ||
    db.config.blocked.includes(d.quoteUid) || db.config.blocked.includes(r.uid) ||
    ['睡眠','管理','工作','观察'].includes(r.reason) || secret.test(r.text) || secret.test(r.nick||''))return false
  r.text=clean((imageParts(db,r)?.words ?? r.text).replace(/\s*\[收到表情 · .+/, '').replaceAll('[图片]',''),170)
  return !!r.text
}

export function witness(r){
  return {id:r.id,mid:r.mid,ts:r.ts,stamp:digest([r.room,r.uid,r.mine,r.ts,r.text])}
}

export function intactEvidence(db,d){
  if(d.kind==='history')return true
  const evidence=JSON.parse(d.evidence)
  if(!evidence.length)return false
  const rows=db.all('SELECT * FROM chat WHERE id IN (SELECT value FROM json_each(?))',
    JSON.stringify(evidence.map(x=>x.id)))
  const byId=new Map(rows.map(r=>[r.id,r]))
  const cutoff=Date.now()-day*db.config.retention
  return evidence.every(e=>{
    const r=byId.get(e.id)
    // Explicit withdrawal removes the review in retractMemory. Routine
    // expiry of the chat log does not withdraw approved long-term notes.
    if(!r)return d.state==='accepted' && (e.ts??d.ts)<cutoff
    if(r.mid!==e.mid || r.room!==d.room || !permitted(db,r,false))return false
    if(e.stamp)return e.stamp===witness(r).stamp
    // Older previews contain only the message ID and the local sequence.
    return r.mine || JSON.parse(d.actors).includes(r.uid)
  })
}
