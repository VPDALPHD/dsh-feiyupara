import { day, norm, polarity, secret, unstable } from './cues.js'
import { permitted } from './dream-source.js'
import { readableOrigin } from './memory-v2.js'
import { revisedTaste } from './memory-preferences.js'

// A repeated subject is insufficient. Require the same assertion within one
// clause on three dates. Timing/frequency can move within a clause, never
// borrow them from a different clause or silently drop a restriction.
const qualifier=/每天|天天|每周|经常|总是|一直|偶尔|有时|平时|凌晨|早上|上午|中午|下午|傍晚|晚上|夜里|周末|工作日|星期[一二三四五六日天]|周[一二三四五六日天]|[春夏秋冬]天/g
const limited=/仅限|仅在|只在|只会|只要|只有|除非|如果|偶尔|有时|暂时|这几天|最近才|这一次|这次才|正好|随便|以前|曾经|过去|原先|那时|小时候|出差时/
const general=/^(?:每天|天天|经常|总是|一直|平时)$/
const indirect=/[他她]说|(?:帮|替|给|代)(?:了)?(?:同事|家人|朋友|别人|室友|[他她]|爸|妈|弟|妹|哥|姐)|代买|代购|转述|开玩笑|[「“"]/
const otherPerson=/朋友|同事|室友|爸|妈|弟|妹|哥|姐|家人|别人|邻居|同学|[他她]/
const divided=/[，。；！？,;!?\n]|但是|不过|而且|可是/
const negative=s=>polarity(s)||/不太|不怎么|不常|根本没|不是|没喝|没吃|没买|喝不惯|吃不惯|不再|拒绝/.test(s)
const stem=(s,nick='')=>{
  let text=norm(s)
  if(nick && text.startsWith(norm(nick)))text=text.slice(norm(nick).length)
  return text.replace(qualifier,'').replace(/^(我|本人)/,'').replace(/^(?:都|也|很)+/,'')
    .replace(/(?:喜欢|偏爱|爱)在(?=喝|吃|买|看|听|玩)/g,x=>x.slice(0,-1)).replace(/了$/,'')
}

function supports(claim,{text:raw,nick}){
  if(!raw || secret.test(raw) || unstable.test(raw) || indirect.test(raw) || /\[图片/.test(raw))return false
  const core=stem(claim,nick)
  if(core.length<3 || divided.test(claim.replace(/[。！!]+$/,'')))return false
  if(limited.test(raw) && !norm(claim).includes(raw.match(limited)[0]))return false
  const bounds=claim.match(qualifier)||[]
  return raw.split(divided).some(s=>negative(s)===negative(claim) && stem(s.replace(/\s+\d+$/,''),nick)===core &&
    bounds.every(x=>s.includes(x)) && (s.match(qualifier)||[]).every(x=>general.test(x) || claim.includes(x)))
}

export function repeatedClaim(claim,rows){
  const days=new Set()
  for(const r of rows)if(supports(claim,r))days.add(new Date(r.ts).toDateString())
  return days.size>=3
}

// Keep the result of checking each original, without copying the text.
// This lets normal log expiry preserve an already accepted impression.
export function impressionEvidence(claim,{originals,evidence}){
  const support=new Set(originals.filter(r=>supports(claim,r)).map(r=>r.id))
  return evidence.map(e=>({...e,support:support.has(e.id)}))
}

// Keep the accepted review for inspection. Stop supplying it as a current
// impression if the speaker has since contradicted the actual subject.
export function currentClaim(db,d){
  const evidence=JSON.parse(d.evidence)
  // intactEvidence already checked every remaining message against its stamp.
  // Older previews lack the support flags and need a full source check.
  let latest
  if(evidence.every(e=>e.stamp && typeof e.support==='boolean')){
    const valid=evidence.filter(e=>e.support)
    if(new Set(valid.map(e=>new Date(e.ts).toDateString())).size<3)return false
    latest=valid.sort((a,b)=>b.ts-a.ts||b.id-a.id)[0]
  }else{
    const rows=db.all(`SELECT DISTINCT c.* FROM dream_links l JOIN memory_sources s ON s.noteId=l.note
      JOIN chat c ON c.id=s.seq AND c.mid=s.mid AND c.room=s.room
      JOIN json_each(?) e ON c.id=json_extract(e.value,'$.id') AND c.mid=json_extract(e.value,'$.mid')
      WHERE l.dream=? AND c.room=? AND c.uid=? AND c.mine=0 AND coalesce(s.quote,'')=''
      ORDER BY c.ts DESC,c.id DESC`,d.evidence,d.id,d.room,d.uid)
    if(rows.length!==evidence.length || !rows.every(r=>permitted(db,r,false)) || !repeatedClaim(d.text,rows))return false
    latest=rows[0]
  }
  const subject=stem(d.text).split(/喜欢|偏爱|讨厌|爱好|忌口|过敏|吃|喝|买|看|听|玩/).at(-1)
  if(subject.length<2)return false
  const newer=db.all(`SELECT c.*,n.text stored FROM notes n JOIN memory_sources s ON s.noteId=n.id
    LEFT JOIN chat c ON c.id=s.seq AND c.room=n.room AND c.mid=s.mid AND c.uid=n.uid
    WHERE n.room=? AND n.uid=? AND n.state='active' AND n.actor='human' AND s.room=n.room
    AND (s.ts>? OR (s.ts=? AND s.seq>?)) AND coalesce(s.quote,'')='' AND ${readableOrigin}
    AND (c.mine=0 OR (c.id IS NULL AND s.ts<?)) AND instr(lower(coalesce(c.text,n.text)),?)`,
    d.room,d.uid,latest.ts,latest.ts,latest.id,Date.now()-day*db.config.retention,subject)
  return !newer.some(r=>{
    if(r.id && !permitted(db,r,false))return false
    const text=r.id?r.text:r.stored
    return !unstable.test(text) && !indirect.test(text) && !secret.test(text) &&
      text.split(divided).some(s=>!otherPerson.test(s) && norm(s).includes(subject) &&
        ((revisedTaste(d.text,s) ?? (negative(s)!==negative(d.text))) || /搞错|记错|更正|说错/.test(s)))
  })
}
