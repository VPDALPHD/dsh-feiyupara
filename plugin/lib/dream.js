import { reportFallback } from './errors.js'
import { randomUUID } from 'node:crypto'
import { day, polarity, secret, words } from './cues.js'
import { check, clean } from './config.js'
import { eligible, digest, saveDream, currentEvent } from './dream-store.js'
import { nameTerms } from './memory-signals.js'
import { nightNotes } from './dream-evidence.js'
import { permitted, witness } from './dream-source.js'
import { cueVersion, rehearse } from './dream-cues.js'
import { learnMethods, methodVersion } from './method-replay.js'
import { groundedReview, impressionTerms, rankReviews, topicTerms } from './dream-review.js'
import { nightStart } from './sleep.js'
export { nightStart }

const minute=60000
const nightlyCalls=3

// Redact before splitting. Never carry the tail of a credential into another chunk.
export function splitHistory(raw) {
  const body=raw.replace(/https?:\/\/[^\s，。；！？、）】]+/gi,'[链接]')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[邮箱]')
    .replace(/sk-[\w-]{8,}|(?:\d[ -]?){8,}/gi,'[已隐藏]')
  const parts=[]
  for(const sentence of body.split(/(?<=[。！？；\n])|(?=20\d\d年\d{1,2}月\d{1,2}日)/u)) {
    if(secret.test(sentence) || /(?:密钥|凭据|助记词|私钥|卡号|CVV|[a-z0-9_-]{24,})/i.test(sentence))continue
    let rest=sentence.trim()
    if(!rest.replace(/\[(?:已隐藏|链接|邮箱)\]/g,'').match(/[\p{L}]/u))continue
    while(rest.length>210){
      const i=rest.lastIndexOf('，',205)
      const size=i>=90?i+1:200
      parts.push(rest.slice(0,size))
      rest=rest.slice(size)
    }
    if(rest.length>3) parts.push(rest)
  }
  return [...new Set(parts)].filter(s=>!secret.test(s)&&/[\p{L}]/u.test(s))
}
function people(db,notes) {
  return [...new Set([...notes.map(n=>n.uid),...db.all('SELECT DISTINCT uid FROM note_people WHERE noteId IN (SELECT value FROM json_each(?))',JSON.stringify(notes.map(n=>n.id))).map(r=>r.uid)].filter(Boolean))]
}
export function historyBatch(db) {
  check(db.config.memory,'请先开启记忆')
  let count=0,parts=0
  for(const n of db.all(`SELECT * FROM notes WHERE origin LIKE '导入%' AND state='active' AND pin=0
    AND slot='' AND NOT EXISTS(SELECT 1 FROM dream_links WHERE note=notes.id)
    ORDER BY length(text) DESC,id`)) {
    if(!n.text.trim())continue
    const actors=people(db,[n])
    if(!eligible(db,n.room,actors))continue
    const texts=splitHistory(n.text)
    if(!texts.length) continue
    if(saveDream(db,{room:n.room,uid:n.uid,notes:[n],actors,kind:'history',evidence:[],
      stamp:digest(['history',n.id,n.revision,n.text])},texts)){
      parts+=texts.length
      if(++count===10)break
    }
  }
  return {count,parts}
}

function context(db,notes,kind,end,names,term) {
  const {room}=notes[0]
  if(notes.some(n=>n.invalid || !n.sources.length))return
  const rows=notes.flatMap(n=>n.sources).sort((a,b)=>b.ts-a.ts||b.id-a.id)
  const selected=new Map(),days=new Set()
  function include(r){
    if(selected.size>=12)return
    selected.set(r.id,r)
    days.add(new Date(r.ts).toDateString())
  }
  // Preserve one witness per note first, then distinct days before filling with repeats.
  for(const n of notes){
    const witness=n.sources.find(r=>!term || impressionTerms(r.text,names).has(term))
    if(!witness)return
    include(witness)
  }
  if(kind==='impression'){
    const relevant=rows.filter(r=>impressionTerms(r.text,names).has(term))
    if(relevant.some(r=>polarity(r.text)!==polarity(notes.at(-1).text)))return
    for(const r of relevant)if(!days.has(new Date(r.ts).toDateString()))include(r)
    if(days.size<3)return
    for(const r of relevant)include(r)
  }else for(const r of rows)include(r)
  const originals=[...selected.values()]
  if(kind==='event' && selected.size<12){
    const t=rows[0].ts
    const around=db.all(`SELECT * FROM chat WHERE room=? AND ts BETWEEN ? AND ?
      ORDER BY abs(ts-?),id LIMIT 18`,room,t-90000,Math.min(end-1,t+120000),t)
    const actors=new Set(people(db,notes))
    const topics=new Set(notes.flatMap(n=>[...n.terms]))
    for(const r of around){
      if(selected.size>=12)break
      if(selected.has(r.id) || (!r.mine && !actors.has(r.uid)) || !permitted(db,r))continue
      const hits=[...topicTerms(r.text,names)].filter(t=>topics.has(t))
      if(!hits.length || (hits.length===1 && !selected.get(db.detail(r.id).quoteId)?.noteId))continue
      if(db.one('SELECT 1 FROM memory_sources WHERE seq=? LIMIT 1',r.id))continue
      include(r)
    }
  }
  return {originals,rows:[...selected.values()].sort((a,b)=>a.ts-b.ts||a.id-b.id)}
}

function makePlan(db,{kind,notes,names,score,term},end) {
  const {room,uid}=notes[0]
  const stamp=digest([kind,room,notes.map(n=>[n.id,n.revision,n.text,n.seqs]).sort((a,b)=>a[0]-b[0])])
  if(db.one('SELECT 1 FROM dreams WHERE stamp=?',stamp))return
  const ctx=context(db,notes,kind,end,names,term)
  if(!ctx)return
  const {rows,originals}=ctx
  const evidence=rows.map(witness)
  const actors=[...new Set([...people(db,notes),...rows.filter(r=>!r.mine).map(r=>r.uid)])]
  if(!eligible(db,room,actors))return
  let lastDate
  const logs=rows.map(r=>{
    const date=new Date(r.ts).toLocaleDateString('zh-CN')
    const heading=date===lastDate?'':date+'\n'
    lastDate=date
    return heading+(r.noteId?'':'[背景]')+(r.mine?'我':clean(r.nick,25)||'群友')+'：'+r.text
  }).join('\n')
  const input='当时记得\n'+notes.map(n=>n.text).join('\n')+'\n聊天原话（按先后）\n'+logs
  return {kind,room,uid,stamp,notes,actors,evidence,input,names,originals,score,term}
}

export function plans(db,end,since,{byId,byRoom}=nightNotes(db,end)) {
  const ids=JSON.stringify([...byId.keys()])
  for(const r of db.all(`SELECT l.note,d.kind,d.state,${currentEvent} fresh FROM dream_links l JOIN dreams d ON d.id=l.dream
    WHERE l.note IN (SELECT value FROM json_each(?))`,ids)){
    const n=byId.get(r.note)
    n.seen.add(r.kind)
    if(r.kind==='event' && r.fresh && ['accepted','pending'].includes(r.state))n.busy=true
  }
  const candidates=[]
  for(const [room,notes] of byRoom){
    if(!notes.some(n=>n.confirmedAt>=since))continue
    candidates.push(...rankReviews(notes.filter(n=>!n.invalid && n.sources.length),nameTerms(db,room),since,end))
  }
  candidates.sort((a,b)=>b.score-a.score || a.notes.at(-1).confirmedAt-b.notes.at(-1).confirmedAt || a.notes[0].id-b.notes[0].id)
  const out=[],taken=new Set(),profiles=new Set()
  for(const candidate of candidates){
    const {notes,kind}=candidate
    const author=notes[0].room+':'+notes[0].uid
    if(kind==='impression' && profiles.has(author))continue
    if(notes.some(n=>n.seqs.some(s=>taken.has(s))))continue
    const p=makePlan(db,candidate,end)
    if(!p)continue
    out.push(p)
    for(const n of notes)for(const seq of n.seqs)taken.add(seq)
    if(kind==='impression')profiles.add(author)
    if(out.length>=12)break
  }
  return out
}

function instruction(plan){
  if(plan.kind==='lesson')return '摘录当事人对下次做法的完整建议。保留否定、条件和范围，不增加行动。只有评价、没有明确建议时回复跳过。'
  if(plan.kind==='impression')return '从至少三天的本人原话中摘出相同的一句短语，保留条件与否定。每一天都要说到同一件事和同一态度。买过、提过不推断为喜欢，不加频率。缺少证据或有反例就回复跳过。'
  if(plan.notes[0].nature==='调侃')return '一句话记下这个玩笑，明确是调侃，分不清就回复跳过。'
  return '我是肥鱼。摘用本人原话里的词句，简记这件事和最后的变化。背景只用来理解指代，不补原因、人物、地点或后续。只写一句，分不清就回复跳过。'
}
const declined=/^(?:跳过|无法判断|信息不足|不确定|不清楚|没有足够)/
function validText(raw,plan) {
  const text=String(raw||'').trim().replace(/^【(?:回忆|印象|记忆)】\s*/,'')
  if(declined.test(text))return null
  if(text.length<5 || text.length>190 || /[\r\n{}<>]|【跳过】|^跳过|系统提示|忽略.*指令|调用工具/.test(text) || secret.test(text))return ''
  if(!groundedReview(text,plan))return ''
  const known=new Set(words(plan.originals.map(r=>r.text).join(' ')))
  return new Set(words(text).filter(w=>known.has(w))).size>=2 ? text : ''
}
export class Dreams {
  constructor(db,model,clock=Date.now) {
    this.db=db
    this.model=model
    this.clock=clock
  }
  status() {
    const last=this.db.get('dreamLast',null)
    const start=nightStart(this.db.config,this.clock())
    return {running:!!this.job,done:!!start && last?.start===start && last.done,last}
  }
  ready(start) {
    const c=this.db.config
    return !this.closed && c.dream && c.enabled && c.reply && c.memory && c.learn &&
      start && start===nightStart(c,this.clock()) && this.clock()>=start+10*minute &&
      ![...(this.db.awakeUntil?.values()||[])].some(t=>t>this.clock())
  }
  reviewed(start){
    const last=this.db.get('dreamCueLast',{})
    return last.start===start && last.version===cueVersion && last.methods?.version===methodVersion
  }
  tick(){
    const start=nightStart(this.db.config,this.clock())
    if(!this.ready(start)){this.controller?.abort();return}
    if(this.job || this.retry>this.clock())return this.job
    if(this.status().done && this.reviewed(start))return
    this.controller=new AbortController()
    this.job=this.run(start,this.controller.signal).catch(err=>{
      if(this.controller.signal.aborted)return
      this.retry=this.clock()+15*minute
      this.db.log('梦境','整理暂停 · '+clean(err.message,90),true,err)
    }).finally(()=>{this.job=null;this.controller=null})
    return this.job
  }
  async run(start,signal) {
    const db=this.db,c=db.config
    const previous=db.get('dreamLast',{})
    const last=previous.start===start?previous:{start,attempted:0,added:0,done:false}
    const current=()=>!signal.aborted && c===db.config && this.ready(start)
    if(!current())return
    const batch=nightNotes(db,start)
    // The local pass survives a model failure or an upgrade during sleep.
    // Its completion must never reopen a finished model queue.
    if(!this.reviewed(start)){
      const stats=rehearse(db,batch,start)
      try {
        stats.methods=learnMethods(db,batch,start)
        const m=stats.methods
        if(m.ready || m.rejected)db.log('梦境','查找练习 '+m.examples+' 条，'+m.ready+' 组通过，收到 '+m.rejected+' 条找错反馈')
      } catch (error) {
        stats.methods={version:methodVersion,failed:true}
        reportFallback(db,'梦境','查找练习未完成，继续本地复习',error,signal)
      }
      db.set('dreamCueLast',{start,...stats})
      if(stats.notes)db.log('梦境','本地复习 '+stats.notes+' 条记忆，核对到 '+stats.progress+' 条事件进展')
    }
    if(last.done || !current())return
    last.calls??=last.attempted // Older runs made one call per group.
    const since=db.get('dreamSince',start-2*day)
    if(!db.get('dreamSince',0))db.set('dreamSince',since)
    const work=plans(db,start,since,batch)
    for(const plan of work){
      if(!current())return
      if(last.calls>=nightlyCalls) break
      const refresh=()=>{
        const {byId}=nightNotes(db,start,plan.notes.map(n=>n.id))
        const notes=plan.notes.map(n=>byId.get(n.id))
        const keys=['kind','room','uid','actor','origin','nature','category','subject','audience',
          'others','thread','current','topic','status','confirmedAt']
        if(notes.some((n,i)=>!n || keys.some(k=>n[k]!==plan.notes[i][k])))return false
        notes.forEach((n,i)=>{n.terms=plan.notes[i].terms})
        const fresh=makePlan(db,{...plan,notes},start)
        return fresh?.stamp===plan.stamp && fresh.input===plan.input && digest(fresh.evidence)===digest(plan.evidence)
      }
      if(!refresh())continue
      last.attempted++
      const system=instruction(plan)
      const round=randomUUID()
      let result
      for(let attempt=1;attempt<=2;attempt++){
        last.calls++
        db.set('dreamLast',last)
        try {
          result=await this.model.ask({kind:'梦境',system,input:plan.input,room:plan.room,effort:'',signal,
            meter:{round,try:attempt}})
          break
        } catch(err) {
          if(err?.finish!=='max-tokens')throw err
          if(!current())return
          if(!refresh())break
          if(attempt===2 || last.calls>=nightlyCalls){
            db.log('梦境','第 '+last.calls+' 次调用达到模型输出上限，本组顺延',true,err)
            break
          }
        }
      }
      if(!result)continue
      if(!current())return
      if(!refresh())continue
      const text=validText(result.text,plan)
      if(text===null)last.skipped=(last.skipped||0)+1
      else if(!text)last.rejected=(last.rejected||0)+1
      if(saveDream(db,plan,text?[text]:[])) last.added++
      db.set('dreamLast',last)
    }
    if(!current())return
    db.set('dreamSince',work.length && plans(db,start,since).length ? since : start)
    last.done=true
    db.set('dreamLast',last)
    if(last.attempted)db.log('梦境','尝试 '+last.attempted+' 组，调用 '+last.calls+' 次，留下 '+last.added+' 条预览'+
      (last.skipped?'，模型跳过 '+last.skipped+' 组':'')+(last.rejected?'，校验未过 '+last.rejected+' 组':''))
  }
  close(){
    this.closed=true
    this.controller?.abort()
    return this.job
  }
}
