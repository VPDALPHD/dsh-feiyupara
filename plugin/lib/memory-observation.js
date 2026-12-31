import {norm,unstable} from './cues.js'
import {eventStatus,plan,severalActivities,statedSubject,unclearChange} from './memory-changes.js'
import {revision} from './memory-corrections.js'
import {condition} from './memory-facts.js'
import {reportedTaste} from './memory-preferences.js'

// The model selects what to remember. For one short, self-contained claim,
// use the speaker's words if the model paraphrased the same subject and
// change. Do not append background, other messages, or an omitted clause.
const date=/周[一二三四五六日天末]|星期[一二三四五六日天]|今天|明天|后天|昨天|明早|今晚|[上下]午|晚上|早上|(?:\d+|[一二三四五六七八九十]+)(?:月|日|号|点|时|分钟|天|周)|\d+/g
const compound=/[，,。!！；;：:\n]|顺便|同时|另外|还有|而且|以及|但是|不过|并且|然后/
const hearsay=/[「“"【\[]|[他她]|(?:同事|朋友|有人|群友|家人|别人)(?:说|要|打算|准备|决定|已经|不去)|听到|说要|看错人|例如/
export function observation(raw,summary){
  const source=raw.trim().replace(/[。！!]+$/,'')
  if(source.length>170 || norm(source)===norm(summary) || unstable.test(source) || unstable.test(summary) ||
     hearsay.test(source) || hearsay.test(summary) || /[\r\n]/.test(source))return
  const next=revision(source)
  const body=norm(summary)
  if(next && /更正|改口|纠正|记错|看错|说错|弄错/.test(summary) &&
      body.includes(next.subject) && body.endsWith(next.value) && !body.includes('不是'+next.value))return source
  if(compound.test(source) || severalActivities(source))return
  if(condition(source) && /喜欢|偏爱|讨厌|爱喝|爱吃/.test(source) && !reportedTaste.test(source) &&
      /^(?:我|本人)/.test(source) && body.endsWith(norm(source).replace(/^(?:我|本人)/,'')))return source
  const status=eventStatus(source)
  if(status!==eventStatus(summary) || (!status && !plan.test(summary)) || unclearChange(summary))return
  if((summary.match(date)||[]).some(t=>!source.includes(t)))return
  const subject=statedSubject(source,status)
  if(!subject || subject.length<2 || subject.length>24 || !body.includes(subject))return
  const reason=body.match(/(?:因为|由于|因)(.{1,32}?)(?=取消|改到|改期|推迟|延期|恢复|不去)/)?.[1]
  if(reason && !norm(source).includes(reason))return
  if(!status && (!/^(?:我|本人|原定|约好|打算|计划|准备|说好)/.test(source) ||
      /取消|完成|没|不|已经|忘|放弃/.test(summary)))return
  return source
}
