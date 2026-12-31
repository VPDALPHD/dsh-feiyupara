import { cues, day, norm, polarity, words } from './cues.js'
import { cosine, unitVector } from './vectors.js'
import { eventStatus, negatedChange, topicConflict, unclearChange, statesChange } from './memory-changes.js'
import { repeatedClaim } from './dream-impression.js'

// A name identifies a speaker. It cannot by itself identify an episode.
const correction=/说错|看串|记错|搞错|误会|认错|口误|纠正|改口|澄清|更正|弄错|原来.{1,18}(?:到了|到货|弄好|解决)/
const filler=/肥鱼|主人|群友|猫猫|自己|对方|今天|明天|昨天|每天|经常|一直|后来|原来|已经|正在|一起|提到|商量|讨论|关于|表示|告诉|喜欢|打算|计划|准备|这次|那个|这个|还是|哈哈/g
const incidental=new Set('上午 下午 晚上 中午 早上 时间 小时 分钟 周末 一次 一个 这个 一下 一起 可以 那个 发送 表情 情包 截图 图片 分享 调侃 玩笑 看到 自己 表示 回复 消息 提问 聊天 群里 群聊 觉得 要求 是个 视频 这次 想要'.split(' '))
const segments=new Intl.Segmenter('zh-Hans',{granularity:'word'})
export function topicTerms(text,names) {
  const result=new Set()
  for(const t of cues(text.replace(filler,' '))){
    if(!names.has(t) && !incidental.has(t) && !t.startsWith('~') && !/^\d+$|^了|[了着的]$/.test(t))result.add(t)
  }
  return result
}
const shared=(a,b)=>[...a].filter(t=>b.has(t))
const reliable=n=>!n.nature || n.nature==='经历' || n.nature==='自述'
// Equal text can recur after a reversal. The most recent observation of a
// change, rather than the creation date of the deduplicated note, governs it.
const observed=n=>n.thread && n.outcome ? n.confirmedAt || n.ts : n.ts
const chronological=(a,b)=>observed(a)-observed(b) || a.id-b.id
const independent=(a,b)=>!a.seqs.some(s=>b.seqs.includes(s))
const vectorOf=n=>n.signature && unitVector(n.data) ? new Float32Array(Uint8Array.from(n.data).buffer) : null

export function outcome(text){
  return eventStatus(text) || ''
}

function match(a,b,frequent){
  const topic=a.topic || b.topic
  if(a.outcome || b.outcome){
    if(topicConflict(a.text,b.text,topic))return 0
    if(topic && [a,b].some(n=>n.outcome && n.text.includes(topic) && !statesChange(n.text,topic,n.outcome)))return 0
  }
  if(a.thread && b.thread && a.thread!==b.thread)return 0
  if(a.thread && a.thread===b.thread)return 10
  const terms=shared(a.terms,b.terms).filter(t=>!frequent.has(t))
  if(!terms.length)return 0
  const vector=a.vector && b.vector && a.signature===b.signature && a.vector.length===b.vector.length
    ? cosine(a.vector,b.vector) : 0
  const near=Math.abs(a.ts-b.ts)<=30*60000
  const witnessed=terms.filter(t=>a.observed.has(t) && b.observed.has(t))
  if(!witnessed.length && !(near && (a.corrected || b.corrected) &&
    terms.some(t=>a.observed.has(t)||b.observed.has(t))))return 0
  const overlap=terms.length/Math.max(1,Math.min(a.terms.size,b.terms.size))
  // Older episodes need a concrete bridge. Similar vectors alone often match the speaker's style.
  if(terms.length===1 && !(near && (a.corrected || b.corrected || overlap>=.5)) && vector<.78)return 0
  if(!near && terms.length<3 && overlap<.4 && vector<.76 && !a.changed && !b.changed)return 0
  return terms.length+overlap+Math.max(0,vector)
}

// Require an actual shared word for a lasting impression. Adjacent character
// pairs are useful for matching messages but can straddle two unrelated words.
export function impressionTerms(text,names){
  const terms=new Set()
  for(const {segment,isWordLike} of segments.segment(text.normalize('NFKC').toLowerCase())){
    if(!isWordLike || segment.length<2)continue
    if(topicTerms(segment,names).size)terms.add(segment)
  }
  return terms
}

function impressions(notes,since,frequent,names){
  const topics=new Map()
  for(const n of notes){
    if(!reliable(n)||n.others||n.changed||n.kind==='约定'||n.category==='约定计划'||n.category==='持续事件')continue
    const possible=impressionTerms(n.text,names)
    for(const r of n.sources){
      for(const term of impressionTerms(r.text,names)){
        if(!possible.has(term) || frequent.has(term))continue
        if(!topics.has(term))topics.set(term,new Map())
        const occurrences=topics.get(term)
        if(!occurrences.has(n))occurrences.set(n,new Set())
        occurrences.get(n).add(new Date(r.ts).toDateString())
      }
    }
  }
  const groups=[]
  for(const [term,candidates] of topics){
    const anchor=candidates.keys().next().value
    if(anchor.confirmedAt<since)continue
    const dates=new Set(),group=[]
    for(const [n,witnessed] of candidates){
      if(polarity(n.text)!==polarity(anchor.text))break
      if(n!==anchor && anchor.slot && n.slot && n.slot!==anchor.slot)continue
      if(![...witnessed].some(d=>!dates.has(d)) || !group.every(m=>independent(m,n)))continue
      group.push(n)
      witnessed.forEach(d=>dates.add(d))
      if(group.length===5)break
    }
    if(dates.size>=3)groups.push({group,term})
  }
  return groups
}

// Order by utility before limiting the queue. Scores only decide what to review,
// never whether a fact is true. The caller still verifies the original messages.
export function rankReviews(notes,names,since,end){
  const frequency=new Map(),byAuthor=new Map(),out=new Map()
  for(const n of notes){
    n.terms=topicTerms(n.text,names)
    n.observed=new Set()
    for(const r of n.sources){
      for(const t of topicTerms(r.text,names)){
        if(!n.terms.has(t))continue
        n.observed.add(t)
      }
    }
    n.vector=vectorOf(n)
    n.corrected=!!n.confirmedCorrection || correction.test(n.text)
    n.outcome=negatedChange.test(n.text)?'':outcome(n.text) || (n.status!=='进行中' && n.status) || ''
    n.changed=n.corrected || !!n.outcome
    for(const t of n.terms)frequency.set(t,(frequency.get(t)||0)+1)
    if(!byAuthor.has(n.uid))byAuthor.set(n.uid,[])
    byAuthor.get(n.uid).push(n)
  }
  const frequent=new Set([...frequency].filter(([,count])=>count>Math.max(5,notes.length*.18)).map(([t])=>t))
  function offer(kind,group,base,term){
    if(kind==='event' && group.some(n=>n.thread && n.current && !group.some(m=>m.id===n.current)))return
    if(!group.some(n=>n.confirmedAt>=since && !n.seen.has(kind) && (kind!=='event'||!n.seen.has('impression'))))return
    const ordered=group.slice().sort(chronological)
    const key=kind+':'+ordered.map(n=>n.id).join(',')
    const wait=Math.max(0,end-Math.max(...group.map(n=>n.confirmedAt)))
    const score=base+Math.min(3,group.length-1)+Math.min(4,Math.floor(wait/day))
    if(!out.has(key))out.set(key,{kind,notes:ordered,score,names,term})
  }
  for(const author of byAuthor.values()){
    const experiences=author.filter(n=>n.category!=='经验教训')
    for(const {group,term} of impressions(experiences,since,frequent,names))offer('impression',group,20,term)
    const events=experiences.filter(n=>!n.slot && !n.busy && (reliable(n)||n.nature==='调侃') &&
      !unclearChange(n.text) && !n.sources.some(r=>unclearChange(r.text)))
    for(const n of author){
      if(n.confirmedAt<since)continue
      if(n.category==='经验教训')offer('lesson',[n],28)
    }
    for(const n of events){
      if(n.confirmedAt<since||n.seen.has('event')||n.seen.has('impression'))continue
      const peers=[]
      for(const m of events){
        if(m===n || !independent(n,m) || reliable(m)!==reliable(n))continue
        const score=match(n,m,frequent)
        if(score)peers.push({m,score})
      }
      peers.sort((a,b)=>b.score-a.score || b.m.ts-a.m.ts)
      const group=[n]
      for(const {m,score} of peers){
        if(group.length===5 || score<peers[0].score*.7)break
        if(group.every(p=>independent(p,m) && (p===n || match(p,m,frequent)>0)))group.push(m)
      }
      if(group.length===1 && !(n.corrected && reliable(n)))continue
      if(!reliable(n)){offer('event',group,3);continue}
      const changed=group.some(m=>m.changed)
      const crossDay=new Set(group.map(m=>new Date(m.ts).toDateString())).size>1
      const corrected=group.some(m=>m.confirmedCorrection && m.sources.some(r=>correction.test(r.text)))
      offer('event',group,corrected?36:group.length===1?8:changed?30:crossDay?14:12)
    }
  }
  return [...out.values()]
}

// Allow short grammatical joins, not new people, causes, frequencies or events.
// Inspect whole words (including single-character words) before any fuzzy match.
const joins=new Set('的 地 得 了 是 的是 说 提到 说过 我 自己 在 与 和 并 也 还 从 到 后 前 已 已经 这次 这件事 后来 当时 最初 最后 原来 最终 之前'.split(' '))
function traceable(text,source,originals,joke){
  const literal=source.normalize('NFKC').toLowerCase()
  for(const {segment,isWordLike} of segments.segment(text.normalize('NFKC').toLowerCase())){
    if(!isWordLike || literal.includes(segment) || joins.has(segment))continue
    if(joke && /^(?:开玩笑|玩笑|玩梗|调侃|打趣|笑称)$/.test(segment))continue
    if(originals.some(r=>r.nick?.toLowerCase()===segment))continue
    return false
  }
  return true
}

// Word overlap cannot bind a reason or a new date to the right change.
// Require a source for the actual assertion, in the order claimed.
function alignedChanges(text,originals){
  const clauses=text.split(/[，,。；;！!]/).map(s=>norm(s).replace(/^(?:后来|随后|最终|最后)/,'')).filter(Boolean)
  const several=clauses.filter(outcome).length>1
  let at=0
  for(const clause of clauses){
    const change=outcome(clause)
    const cause=/因为|由于|导致|所以|缘于|原因|因/.test(clause)
    const schedule=clause.match(/(?:改到|改为|延期至|延到|推迟到|推到).+/)?.[0]
    if(!cause && !schedule && !(several && change))continue
    // A detached "because ..." is not a licence to attach it to the
    // following clause unless someone actually said both together.
    if(cause && !change)return originals.some(r=>norm(r.text).includes(norm(text)))
    const assertion=cause?clause:schedule||clause
    const source=originals.find(r=>r.ts>=at && outcome(r.text)===change && norm(r.text).includes(assertion))
    if(!source)return false
    at=source.ts
  }
  return true
}

// An internal lesson is advice from the speaker. Only drop a short account
// of the earlier error and conversational prefixes, never a constraint.
function statedLesson(text,originals){
  const core=s=>norm(s).replace(/^(?:以后|下次|请|你|我)+/,'')
  const advice=core(text)
  return !!advice && originals.some(r=>{
    const source=r.text.replace(/^(?:这次|刚才|刚刚)(?:我|你)?(?:弄错|搞错|说错|记错)了?[，,。；;]\s*/,'')
    return core(source)===advice
  })
}
// Check the proposed sentence against evidence, never against the instruction or headings.
export function groundedReview(text,plan){
  const {notes,kind,originals,names}=plan
  const source=originals.map(r=>r.text).join('\n')
  if(kind==='lesson' && !statedLesson(text,originals))return false
  if(!traceable(text,source,originals,notes[0].nature==='调侃'))return false
  if(words(text).some(t=>names.has(t) && !plan.input.toLowerCase().includes(t)))return false
  if(negatedChange.test(text) && !negatedChange.test(source))return false
  const numbers=new Set(source.normalize('NFKC').match(/\d+(?:\.\d+)?/g)||[])
  if((text.normalize('NFKC').match(/\d+(?:\.\d+)?/g)||[]).some(x=>!numbers.has(x)))return false
  const terms=topicTerms(text,names)
  const hits=originals.filter(r=>shared(terms,topicTerms(r.text,names)).length)
  if(!hits.length)return false
  if(kind==='impression'){
    if(polarity(text)!==polarity(notes.at(-1).text) || !repeatedClaim(text,hits))return false
    const support=new Map(),claim=impressionTerms(text,names)
    for(const r of hits){
      if(polarity(r.text)!==polarity(text))continue
      for(const t of shared(claim,impressionTerms(r.text,names))){
        if(!support.has(t))support.set(t,new Set())
        support.get(t).add(new Date(r.ts).toDateString())
      }
    }
    if(![...support.values()].some(dates=>dates.size>=3))return false
  }
  if(kind==='event'){
    if(!alignedChanges(text,originals))return false
    if(notes.length>1 && notes.filter(n=>shared(terms,n.terms).length).length<2)return false
    const latest=notes.at(-1).outcome || outcome(originals.reduce((a,b)=>a.ts>b.ts?a:b).text)
    const result=outcome(text)
    if(latest && latest!==result)return false
    if(result && !hits.some(r=>outcome(r.text)===result))return false
    if(notes[0].nature==='调侃' && !/玩笑|玩梗|调侃|打趣|笑称/.test(text))return false
  }
  return true
}
