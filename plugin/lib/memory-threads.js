import {edge} from './memory-facts.js'
import {day,norm} from './cues.js'
import {eventStatus,plan,statesChange,terminal,topicConflict,topicOf,unclearChange} from './memory-changes.js'
import {occurrences,refreshOccurrence} from './memory-occurrences.js'
export {eventStatus,negatedChange,statesChange,terminal,topicConflict,topicOf,unclearChange,severalActivities} from './memory-changes.js'
export {closedPlan} from './memory-action.js'

export function initThreads(db){
 db.db.exec(`
 CREATE TABLE IF NOT EXISTS memory_threads(id INTEGER PRIMARY KEY,room TEXT,uid TEXT,topic TEXT,goal INTEGER,current INTEGER,status TEXT,updated INTEGER);
 CREATE INDEX IF NOT EXISTS thread_topic ON memory_threads(room,topic,updated);
 CREATE TABLE IF NOT EXISTS memory_steps(item INTEGER PRIMARY KEY,thread INTEGER,ts INTEGER,status TEXT);
 CREATE INDEX IF NOT EXISTS thread_steps ON memory_steps(thread,ts);
 CREATE TABLE IF NOT EXISTS memory_relations(item INTEGER,actor TEXT,target TEXT,relation TEXT,PRIMARY KEY(item,actor,target));
 CREATE TRIGGER IF NOT EXISTS v2_steps_delete AFTER DELETE ON notes BEGIN
   DELETE FROM memory_steps WHERE item=old.id;
   DELETE FROM memory_relations WHERE item=old.id;
 END;
 CREATE TRIGGER IF NOT EXISTS v2_step_lost AFTER DELETE ON memory_steps BEGIN
   UPDATE memory_threads SET current=(SELECT item FROM memory_steps WHERE thread=old.thread ORDER BY ts DESC,item DESC LIMIT 1),
     goal=(SELECT item FROM memory_steps WHERE thread=old.thread ORDER BY ts,item LIMIT 1) WHERE id=old.thread;
   DELETE FROM memory_threads WHERE id=old.thread AND current IS NULL;
   UPDATE memory_threads SET status=(SELECT status FROM memory_steps WHERE item=current),
     updated=(SELECT ts FROM memory_steps WHERE item=current) WHERE id=old.thread;
 END;
 CREATE TRIGGER IF NOT EXISTS v2_step_hidden AFTER UPDATE OF state ON notes WHEN new.state IN ('hidden','review') BEGIN
   DELETE FROM memory_steps WHERE item=new.id;
 END;`)
}
// Bind an explicit change to a previously declared subject. The plan
// supplies the vocabulary, so a new activity needs no dictionary entry.
function previousEvent(db,n,topic,status){
 const changing=status!=='进行中'
 const rows=db.all(`SELECT t.*,i.category,g.text goalText FROM memory_threads t
   JOIN memory_items i ON i.id=t.goal JOIN notes g ON g.id=t.goal
   WHERE t.room=? AND t.uid=? AND t.updated BETWEEN ? AND ? AND g.state='active'
     AND (t.topic=? OR (? AND i.category IN ('持续事件','约定计划') AND instr(?,t.topic)>0))
   ORDER BY t.updated DESC,t.id DESC`,n.room,n.uid,n.ts-120*day,n.ts,topic,+changing,n.text)
 const compatible=rows.filter(t=>!['持续事件','约定计划'].includes(t.category) ||
   !topicConflict(t.goalText,n.text,t.topic))
 if(!changing)return compatible[0]
 const exact=compatible.filter(t=>t.topic===topic)
 const possible=exact.length?exact:compatible
 // An unqualified change must not choose between two destinations.
 const first=possible[0]
 if(first && !possible.some(t=>t.topic!==first.topic ||
   (!terminal(t.status) && topicConflict(t.goalText,first.goalText,t.topic))))return first
}
export function attachStep(db,n,a,rows){
 const previous=db.one('SELECT * FROM memory_steps WHERE item=?',n.id)
 if(previous && !db.one('SELECT 1 FROM memory_versions WHERE item=? AND revision=?',n.id,n.revision)){
   db.run('DELETE FROM memory_steps WHERE item=?',n.id)
   db.run("DELETE FROM memory_edges WHERE (src=? OR dst=?) AND relation IN ('补充','完成','拒绝','取消','改期','恢复')",n.id,n.id)
 }
 db.run('DELETE FROM memory_relations WHERE item=?',n.id)
 if(n.state!=='active'||a.category==='往事档案'||a.category==='人物事实'||['经验教训','自我记忆'].includes(a.category))return
 const targets=db.all('SELECT DISTINCT uid FROM note_people WHERE noteId=? AND uid<>?',n.id,n.uid)
 const rel=n.text.match(/同学|同事|室友|队友|搭档|兄弟|姐妹|朋友|师徒|同桌/)?.[0]
 if(rel && targets.length===1 && !['调侃','待核实'].includes(a.nature) && !/不是|并非|冒充/.test(n.text)){
   const to=targets[0].uid
   if(n.uid && (a.nature==='手记'||/我(?:的|和|跟|与)/.test(n.text))){
     db.run('INSERT INTO memory_relations VALUES(?,?,?,?)',n.id,n.uid,to,rel)
     a.category='关系记忆'
   }
 }
 if(/群规|本群|群里(?:习惯|约定|都叫|的梗)|群内/.test(n.text) && !['调侃','待核实'].includes(a.nature))a.category='群体认知'
 const status=eventStatus(n.text) || '进行中'
 let topic=topicOf(n.text) || topicOf(rows.map(r=>r.text).join(' '))
 if(!topic && status==='进行中')return
 const promise=plan.test(n.text)||['约定','承诺'].includes(n.kind)
 const ongoing=/项目|比赛|活动|工程|进度|筹备|研发|更新|进展|下单|到货/.test(n.text)
 if(promise && !ongoing && !['转述','调侃','待核实'].includes(a.nature))a.category='约定计划'
 else if(ongoing)a.category='持续事件'
 if(previous && db.one('SELECT 1 FROM memory_steps WHERE item=?',n.id))return refreshOccurrence(db,n,previous,rows,a)
 const prior=previousEvent(db,n,topic,status)
 if(prior)topic=prior.topic
 if(!topic)return
 const long=prior && ['持续事件','约定计划'].includes(prior.category)
 if(long && n.actor==='human' && n.origin.startsWith('自动:')){
   if(status==='进行中' && !promise && !(prior.category==='持续事件' && ongoing))return
   if(!['自述','经历'].includes(a.nature) || a.subject!==n.uid || unclearChange(n.text) ||
      rows.some(r=>r.text && unclearChange(r.text)))return
   if(status!=='进行中' && (!statesChange(n.text,topic,status) ||
      !rows.some(r=>statesChange(r.text,topic,status) && norm(r.text).includes(norm(n.text)))))return
 }
 const reopened=status==='恢复' && ['取消','改期'].includes(prior?.status)
 const join=prior && (!terminal(prior.status)||reopened) && n.ts-prior.updated< (long?120*day:30*60000)
   && !(long && promise && status==='进行中')
 if(status==='恢复'&&!reopened)return
 if(!join && !promise && !ongoing && !/广告|头像|胸针|经历/.test(topic+n.kind))return
 if(join && long)a.category=prior.category
 const thread=join?prior.id:Number(db.run('INSERT INTO memory_threads(room,uid,topic,goal,current,status,updated) VALUES(?,?,?,?,?,?,?)',
    n.room,n.uid,topic,n.id,n.id,status,n.ts).lastInsertRowid)
 if(join){
   db.run('UPDATE memory_threads SET current=?,status=?,updated=? WHERE id=?',n.id,status,n.ts,thread)
   edge(db,n.id,prior.current,status==='进行中'?'补充':status,topic)
 }
 db.run('INSERT INTO memory_steps VALUES(?,?,?,?)',n.id,thread,n.ts,status)
}
export function timeline(db,id){
 const rows=db.all(`SELECT t.id thread,t.topic,t.goal,t.current,s.item,n.text FROM memory_steps ref
   JOIN memory_threads t ON t.id=ref.thread JOIN memory_steps s ON s.thread=t.id JOIN notes n ON n.id=s.item
   WHERE ref.item=? AND n.room=t.room`,id)
 if(!rows.length)return []
 const byId=new Map(rows.map(n=>[n.item,n]))
 return occurrences(db,rows[0].thread).flatMap(({item,ts,status})=>{
   const n=byId.get(item)
   return n?[{...n,ts,status}]:[]
 })
}
// Recover the stated plan from its own node. This also works before the
// first night and does not require the thread to have a final outcome.
export function originalPlan(q){
 const s=norm(q.split('\n')[0])
 if(!/最初|原计划|最早|当初|原先|原本/.test(s) || /后来|最后|经过|过程|时间线|[他她]|朋友|同事/.test(s))return ''
 return s.match(/^(?:还记得)?我?(?:最初|最早|当初|原先|原本)(?:说的|提过的|的)?(.{2,24}?)的?(?:计划|安排|约定)(?:是什么|是怎样的|怎么说的|吗|呢)$/)?.[1] ||
   s.match(/^(?:我说的|我上次说的)?(.{2,24}?)的?原计划(?:是什么|是怎样的|怎么说的|呢)$/)?.[1] || ''
}
export function activeSteps(db,rows,mode,resume,request){
 const data=new Map(rows.map(n=>[n.id,n]))
 const joined=db.all(`SELECT t.*,s.item,s.status stepStatus FROM memory_steps s JOIN memory_threads t ON t.id=s.thread
   WHERE s.item IN (SELECT value FROM json_each(?)) ORDER BY updated DESC`,JSON.stringify([...data.keys()]))
 let restored
 const goals=request && joined.filter(t=>{
   const n=data.get(t.item)
   return t.item===t.goal && t.room===request.room && t.uid===request.uid && n.uid===t.uid &&
     n.room===t.room && n.state==='active' && ['持续事件','约定计划'].includes(n.category) &&
     request.subject.includes(norm(t.topic)) && norm(n.text).includes(request.subject)
 })
 const original=goals?.length===1 && goals[0]
 for(const t of joined){
   const n=data.get(t.item)
   if(original && original.id===t.id && t.item!==t.goal){data.delete(n.id);continue}
   n.thread=t.id;n.progress=t.status
   if(t.current!==n.id && ['持续事件','约定计划'].includes(n.category)){
     if(mode==='natural' && (n.category==='约定计划' || terminal(t.status)))data.delete(n.id)
     else n.kind='历史节点·'+t.stepStatus
   }else if(t.current===n.id && ['持续事件','约定计划'].includes(n.category)){
     n.kind=n.category+'·'+(t.goal===t.current && n.category==='约定计划' && t.status==='进行中'
       ? '后续未核实' : t.status)
     if(terminal(t.status) && mode==='natural')data.delete(n.id)
     else if(resume && !restored && !terminal(t.status))restored=n
   }
 }
 return {rows:[...data.values()],restored}
}
