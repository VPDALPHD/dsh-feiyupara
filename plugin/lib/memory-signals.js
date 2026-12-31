import {cues, norm, words, secret, polarity} from './cues.js'

// Names route a query to people. They are not an independent topic match.
// Keep only query-local counts, never cache the underlying conversation.
export function nameTerms(db, room, extra=[]) {
  const names=db.all(`SELECT name FROM profile_names WHERE room=?
    UNION SELECT nick FROM people WHERE room=?
    UNION SELECT nick FROM (SELECT c.nick FROM chat c LEFT JOIN dialogue d ON d.id=c.id WHERE c.room=? AND c.mine=0 AND c.id>?
      AND coalesce(json_extract(d.data,'$.noLearn'),0)=0 AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0
      AND c.uid NOT IN (SELECT value FROM json_each(?)) ORDER BY c.id DESC LIMIT 192)
    UNION SELECT alias FROM qq_profiles WHERE bot=? AND alias<>''
      AND uid IN (SELECT uid FROM people WHERE room=?)`,room,room,room,db.contextStart(room),JSON.stringify(db.config.blocked),room.split(':')[0],room)
  return new Set([...names.map(r=>r.name),db.config.name,db.selfDisplayName(room),...extra]
    .filter(Boolean).flatMap(s=>words(norm(s))).filter(t=>t.length>=2))
}

export function topicWeights(db,room,q,names=nameTerms(db,room)) {
  const terms=new Set([...cues(q)].filter(t=>!t.startsWith('~')))
  const counts=new Map()
  const rows=db.all(`SELECT c.text FROM chat c LEFT JOIN dialogue d ON d.id=c.id
    WHERE c.room=? AND c.id>? AND c.reason NOT IN ('管理','工作','观察','睡眠')
      AND c.uid NOT IN (SELECT value FROM json_each(?))
      AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0
      AND coalesce(json_extract(d.data,'$.noLearn'),0)=0
      AND coalesce(json_extract(d.data,'$.replyRemoved'),0)=0
    ORDER BY c.id DESC LIMIT 192`,room,db.contextStart(room),JSON.stringify(db.config.blocked))
  for(const {text} of rows){
    if(!text || secret.test(text))continue
    for(const t of new Set(words(text.slice(0,600)))) if(terms.has(t))counts.set(t,1+(counts.get(t)||0))
  }
  const weight=t=>{
    if(names.has(t))return 0
    const df=counts.get(t)||0
    return df<=2 ? 1 : Math.min(1,Math.sqrt(Math.max(2,rows.length*.016)/df))
  }
  return weight
}

// Ephemeral negative evidence. Only learningSource() can provide positive evidence.
export const wakeBackground=new WeakMap()
function content(text,names){
  return [...cues(text)].filter(t=>!names.has(t) && !t.startsWith('~') && t.length>1)
}
// Only earlier, authorised receipts from the same conversation may identify echoes.
// They cannot independently justify adding or renewing a human fact.
export function recentReplies(db,m){
  return db.all(`SELECT c.text FROM chat c JOIN dialogue d ON d.id=c.id
    JOIN chat src ON src.id=json_extract(d.data,'$.source') AND src.room=c.room
    LEFT JOIN dialogue sd ON sd.id=src.id
    WHERE c.room=? AND c.mine=1 AND c.id<? AND c.id>? AND src.id>?
      AND src.uid NOT IN (SELECT value FROM json_each(?))
      AND c.reason NOT IN ('管理','工作','观察','睡眠')
      AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0
      AND coalesce(json_extract(d.data,'$.noLearn'),0)=0
      AND coalesce(json_extract(sd.data,'$.memoryHidden'),0)=0
      AND coalesce(json_extract(sd.data,'$.noLearn'),0)=0
      AND (json_extract(d.data,'$.artName') IS NULL OR json_extract(d.data,'$.combined')=1)
    ORDER BY c.id DESC LIMIT 12`,m.room,m.seq,Math.max(db.contextStart(m.room),m.seq-80),
    db.contextStart(m.room),JSON.stringify(db.config.blocked)).map(r=>r.text).filter(t=>t && !secret.test(t))
}

// A detached trailing clause copied from an earlier receipt is not a new agreement.
// Keep only a self-supported leading part. Never compose new prose.
export function withoutEcho(text,raw,replies){
  if(!replies.length || norm(raw).includes(norm(text)))return text
  const split=Math.max(...['，',',','；',';','。'].map(c=>text.lastIndexOf(c)))
  if(split<=0)return text
  const head=text.slice(0,split).trim(), tail=text.slice(split+1).trim()
  const current=cues(raw)
  if(norm(tail).length<7 || content(tail,new Set()).some(t=>current.has(t)) ||
      content(head,new Set()).filter(t=>current.has(t)).length<2)return text
  const suffix=norm(tail)
  for(const old of replies){
    const body=norm(old)
    for(let i=0;i<=suffix.length-7;i++)if(body.includes(suffix.slice(i,i+7)))return head
  }
  return text
}

export function independentSummary(db,m,raw,text,context=[],previous=[],replies=recentReplies(db,m)){
  if(norm(raw).includes(norm(text)))return true
  const names=nameTerms(db,m.room,[m.nick])
  // Dropping only the name bigram leaves bridge tokens such as the last
  // character of a name joined to the first character of the next word.
  const cleanRaw=raw.normalize('NFKC').toLowerCase().replace(/[\p{Script=Han}]+/gu,part=>{
    const chars=[...part]
    for(let i=1;i<part.length;i++)if(names.has(part.slice(i-1,i+1)))chars[i-1]=chars[i]=' '
    return chars.join('')
  })
  const current=cues(cleanRaw)
  const terms=content(text,names)
  const supported=terms.filter(t=>current.has(t))
  const background=[...context,...(wakeBackground.get(m)||[]),m.reunion?.idea,m.reunion?.original].filter(Boolean)
  const earlier=new Set(replies.flatMap(x=>content(x,names)))
  // Check each old item separately. Combining unrelated notes creates false matches.
  const echoed=old=>{
    const matches=terms.filter(t=>old.has(t))
    const borrowed=matches.filter(t=>!current.has(t))
    return borrowed.length>=4 && borrowed.length>supported.length*2 &&
      matches.length>=terms.length*.45 && supported.every(t=>old.has(t))
  }
  if(previous.some(n=>echoed(cues(n.text))))return false
  for(const line of background){
    const old=cues(line)
    if(echoed(old))return false
    if(terms.length<6)continue
    if(!supported.length && terms.filter(t=>old.has(t)).length>=2)return false
    if(supported.length===1 && supported[0].length===2 && old.has(supported[0]) &&
       earlier.has(supported[0]) && norm(raw).length>=10)return false
  }
  return true
}

// A paraphrase can add evidence only when the new source supports both versions.
// No fuzzy merge across dates, participants, changed quantities or conditions.
export function repeatOf(previous,text,raw){
  if(polarity(previous)!==polarity(text))return false
  const numbers=s=>JSON.stringify(s.match(/\d+|[零一二三四五六七八九十百千万两半]+/g))
  if(numbers(previous)!==numbers(text))return false
  const clauses=s=>s.split(/[，,。；;]/).map(norm).filter(Boolean).sort()
  const a=clauses(previous), b=clauses(text)
  // Preserve word order within clauses. A swap of subject and object matters.
  return a.length>=2 && a.length===b.length &&
    a.every((part,i)=>part.length>=4 && part===b[i] && norm(raw).includes(part))
}
