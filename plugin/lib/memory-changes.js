import {norm,unstable} from './cues.js'

export const plan=/原定|约好|说好|约定|答应|承诺|下次一起|打算|计划|准备/
const states=[
 ['拒绝',/拒绝|别再问|别再提|不要提醒|不想去|不去了/],
 ['取消',/取消|作废|不算数|放弃了/],
 ['改期',/延期|改期|改到|推迟/],
 ['完成',/已完成|完成了|已解决|弄好了|搞定|已结束|已兑现|做完了|成功了/],
 ['恢复',/恢复(?:了|原计划|原定|举行|进行)|重新(?:安排好了|确定举行)|决定照常(?:进行|举行)/]
]
export const negatedChange=/(?:并未|尚未|没有|没|不曾|不会|并非|未曾|从未|不是|不要|不)(?:被|要|打算|真的|正式|能|有|决定)?(?:取消|作废|拒绝|延期|改期|推迟|改到|完成|解决|结束|兑现|成功|搞定|做完|弄好)|(?:取消|延期|改期|推迟|完成|解决|搞定)(?:了|的消息)?(?:是假的|不属实|才怪)/
const speculative=/或许|传言|听闻|还在考虑|讨论|商量要|提议|建议|说不定|是否|计划中|看情况|据说|听说|可能|好像|估计|据传|不确定|没确定|尚未确定|差一点|差点|险些|(?:准备|想|打算|考虑|计划|如果|并非|别|暂不|尚未|没|没有|不会|还未|未能|不想)(?:要|去|会|被|将|再|正式|决定){0,2}(?:取消|改期|延期|推迟|改到|完成|拒绝|放弃|结束|恢复|重新|搞定|不去)/
const partial=/(?:完成了?|进度(?:为|达到|到了?)?)(?:一半|部分|[一二三四五六七八九]成|(?:[1-9]\d?|0)(?:\.\d+)?[%％])/
const progress=/(?:已(?:经)?(?:提交|下单|发货|到货|开工|开标|启动|开始|过半)|正在(?:办理|验收|排练|筹备|准备)|验收中)/
export function eventStatus(s){
 if(partial.test(s))return
 if(negatedChange.test(s) || /[?？]|(?:吗|了没|没有啊|了么)[。！!]*$/.test(s))return
 return states.find(([,pattern])=>pattern.test(s))?.[0]
}

// An observed change must apply to this subject in this clause. A draft
// which loses a condition or borrows the next clause cannot close a plan.
export function unclearChange(s){
 return states.some(([,p])=>p.test(s)) && (unstable.test(s) || speculative.test(s) ||
   negatedChange.test(s) || /本来|尚未|未必|一旦|要是|倘若|据悉|说要|听到|假使|除非|有人说|(?:[他她]|别人|朋友|同事|室友|队友|群友)(?:也|说|已经|决定|先|临时)?(?:不去|取消|改期|放弃|拒绝|完成|恢复)/.test(s) ||
   severalActivities(s) || states.filter(([,p])=>p.test(s)).length>1)
}
// A participant, a booking or a preparatory task can end without the
// event ending. Match the predicate to the subject, including in the raw.
const between=/^(?:我|我们|本人|自己|这次|那次|这回|现在|今天|昨天|明天|原定|周[一二三四五六日天]|后来|最后|最终|其实|临时|正式|已经|已|确定|决定|被|就|也|又|都|还|还是|的事|这件事|那件事|计划|活动)*(?:(?:因为|由于|因|受).{1,32}?)?(?:我|我们|本人|已经|已|决定|所以|才|被|确定|只能|临时|正式|又|就)*$/
export function statesChange(s,topic,status){
 if(!s || !topic || !status || unstable.test(s) || unclearChange(s))return false
 if(status==='进行中'){
   const tail=s.split(topic)
   return tail.length===2 && (partial.test(tail[1]) || progress.test(tail[1])) &&
     !speculative.test(s) && !eventStatus(s) && between.test(tail[1].split(partial.test(tail[1])?partial:progress)[0])
 }
 if(eventStatus(s)!==status)return false
 const verb=states.find(([state])=>state===status)?.[1]
 return s.split(/[，,；;。！？!?\n]/).some(c=>{
   const i=c.indexOf(topic)
   if(i<0 || !verb)return false
   const tail=c.slice(i+topic.length).trim()
   const at=tail.search(verb)
   return at>=0 && between.test(tail.slice(0,at)) &&
     !/^(?:取消|恢复|推迟|完成|改到)(?:了)?(?:部分|一半|其中|第一|报名|预约|预订|住宿|订单|车票|机票|酒店|门票|准备工作)/.test(tail.slice(at))
 })
}
export const eventMention=s=>plan.test(s) || states.some(([,p])=>p.test(s)) ||
  /原定|照常|还去|改去|改成|如期|计划|没变|另约|定在|进展|进度|下单|到货|筹备/.test(s)

// A paraphrase is not entitled to add a status, date, actor or cause.
// Preserve verbatim reports (including conditional ones) as ordinary notes.
export function supportedChange(rows,text){
 const status=eventStatus(text)
 if(!status)return true
 const summary=norm(text)
 return rows.some(r=>{
   const raw=norm(r.text)
   if(raw===summary)return true
   if(!raw.includes(summary) || eventStatus(r.text)!==status || unclearChange(r.text))return false
   return r.text.split(/[，,；;。！？!?\n]/).some(c=>{
     const clause=norm(c)
     return clause===summary || (clause.endsWith(summary) &&
       /^(?:嗯|那个|其实|我说的|对了|然后|还有|刚才|今天|这次|后来|最后|我|我们)+$/.test(clause.slice(0,-summary.length)))
   })
 })
}

// A broad activity such as 露营 is a weak key when both messages name
// different destinations. No location dictionary is needed for this veto.
export function topicConflict(a,b,topic){
 if(!topic || !a.includes(topic) || !b.includes(topic))return false
 function qualifier(s){
   const before=s.slice(0,s.indexOf(topic)).split(/[，。！？,!?；\n]/).at(-1)
   return norm(before).split(/(?:打算|准备|计划|约好|约定|一起|改去|说好|前往|去|在|到(?!时))/).at(-1)
     .replace(/^(?:到时|届时|记得|提醒|问问|问|一下|关于|我们|我|上次|之前|原定|那次|这次|那个|今天|明天|昨天|周末|下?周[一二三四五六日天]|的)+/,'').replace(/的$/,'')
 }
 const x=qualifier(a),y=qualifier(b)
 if(!x && y && !activity.test(topic) && !/^(?:后来|最后|那次|之前|这次|今天|昨天|原定)$/.test(y))return true
 return x.length>=2 && y.length>=2 && !x.includes(y) && !y.includes(x)
}
const activity=/广告|胸针|头像|显卡|爬山|看电影|打游戏|打球|复诊|聚餐|生日会|旅行|露营|跑步|约饭|演唱会|面试|搬家|考试|开会|看展|逛街|吃火锅/
export function severalActivities(s){
 const first=s.match(activity)?.[0]
 return !!first && activity.test(s.replaceAll(first,''))
}
const planTail=text=>text.replace(/^(?:我们|我|和你|约好|约定|准备|说好|打算|答应|计划|原定|[下本这]?周[一二三四五六日天末]|今天|明天|后天|上午|下午|早上|晚上|一起|参加|启动|开展|前往|去|再)+/,'')
export function topicOf(s){
 const text=norm(s)
 const tail=planTail(text)
 const project=tail.match(/^([\p{L}\d]{2,10}?)(项目|工程|比赛|活动|考试|演出)/u)
 if(project)return project[0].replace(/^(?:那个|之前的|我的|关于)+/,'')
 const action=s.match(activity)
 if(action)return action[0]
 return tail!==text && tail.length>=2 && tail.length<=24 && !eventStatus(s)?tail:''
}
export const terminal=s=>['完成','取消','拒绝'].includes(s)
// Require a complete named subject here. A summary containing only
// "露营" cannot select one of several different trips in a merged turn.
export function statedSubject(s,status){
 const text=norm(s)
 if(!status){
   const tail=planTail(text)
   if(tail!==text && plan.test(text) && !/没|不|别|希望|考虑|可能/.test(text))return tail
   return ''
 }
 const verb=states.find(([v])=>v===status)?.[1]
 if(!verb || unclearChange(s))return ''
 const subject=text.split(verb)[0].split(/因为|由于|因|受.{1,26}影响/)[0]
   .replace(/(?:本人|我们|我|现在|原定|后来|临时|已经|已|确定|决定|被|又|最终|正式)+$/,'')
 return statesChange(s,subject,status)?subject:''
}
export const allowedStep=(previous,next)=>next==='恢复'
  ? ['取消','改期'].includes(previous)
  : ['进行中','改期','恢复'].includes(previous)
