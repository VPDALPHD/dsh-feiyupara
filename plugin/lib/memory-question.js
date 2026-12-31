import { dateSpan, norm, secret } from './cues.js'

const intro=/^(?:你|小鱼)?(?:还记得|记不记得|记得|还记不记得|想想|回忆一下)?(?:之前|上次|上回|那次)?我(?:之前|上次|上回|那次|曾经)?(?:跟你|和你|对你|给你)?(?:说|提到|提|聊|讲)(?:过|了)?的?/
const implicit=/^(?:你还记得|记得|还记得|记不记得|回忆一下)?(?:(?:上次|之前|上回|此前|前些天|前阵子|咱们|我们)(?:跟你|和你|对你|给你)?(?:说|聊|提到|提|讲)(?:过)?的)?/
const reminder=/(?:你)?(?:还记得|记不记得|还记不记得|记得|还有印象|有印象|有没有印象|是什么|是怎么回事)[吗呢呀啊么]?$/
const story=/(?:整个过程是怎样的|全过程|来龙去脉|前因后果|时间线|事情经过)(?:是什么|是怎样的)?[吗呢呀啊]?$/
const timeFrame='(?:到最后|到头来|后来|最后|最终|现在|如今|结果|后续|接下来)'
const front=new RegExp('^(?:说起|说到|谈到|提起|关于|至于|'+timeFrame+')')
const temporal=new RegExp(timeFrame+'(?:到底|究竟|是)?$')
// Separate the shape of a question from the event's vocabulary. A
// verb and its negation must agree, e.g. 办成没办成, 还去不去.
const inquiry=/(?:(?:(?:办|进行|处理|做|进展)得)?(?:怎么(?:样|着|收场的?)|怎样|咋样|如何)|(?:是|有)?(?:个)?(?:什么|啥)(?:新)?(?:情况|进展|进度|结果|消息)|(?:还)?(?:有|有没有)(?:新)?(?:进展|进度|结果|下文|着落|消息)|(?:进展|结局|情况|结果)如何)(?:了|啦)?(?:吗|呢|呀|啊|么|嘛|没有|没)?$/
const decision=/(?:还)?(去|办|成|办成|做成|弄成|搞定|办妥|解决|取消|改期|延期|完成|恢复|结束|[算作]数)(?:(?:没|不)\1(?:了)?|(?:了|啦)?(?:吗|呢|呀|啊|么|嘛|没有|没))(?:呢|啊|呀)?$/
const because=/(?:为啥|为什么|怎么会|怎么就)(?:被|会)?(取消|改期|推迟|延期|恢复|不去|结束)(?:了|的)?(?:呢|啊|呀)?$/
const modifier=/(?:那件事儿?|这件事儿?|的事儿?|那一趟|那趟|那次|这次|那回|这事儿?|那事儿?)$/
const generic=/^(?:因为|所以|但是|其实|不过|可能|之后|刚才|后来|结果|进展|到底|取消|完成|拒绝|改期|问题|有人|可以|需要|只有|什么|怎么|上班|事情|东西|真的|知道|时候|最近|现在|周[一二三四五六日天]|星期.|原来|然后|觉得|没有|大家|今天|明天|昨天|之前|上次|记得|已经|还是|自己|他们|我们|那次|还有|提过|印象|改到|延期|下文|周末|推迟|照常)$/
export const usableTerm=t=>!generic.test(t) && t.length>=2 && t.length<=24

// Only the first utterance can request a lookup. Quoted or adjacent
// messages may be about another person or another occurrence.
export function cueQuestion(q,now){
  const direct=q.split('\n',1)[0]
  if(direct.length>96)return
  const text=norm(direct)
  const check=decision.test(text)
  if((!check && !front.test(text) && !/记得|印象|回忆|想想|说|聊|提|讲|后来|最后|最终|件事|这事|那事|的事|进展|下文|过程|时间线|来龙去脉|前因后果|后续|如今|结果|到头来|现在|结局|为啥|为什么|怎么会|怎么就|经过/.test(direct)) ||
     /最初|当时|原计划|原话|原先|当初|最早|原本|曾经的|[他她]|转述|开玩笑|别人|朋友说|同事说|我朋友|[?？].+\S/.test(direct) ||
     secret.test(direct) || dateSpan(direct,now))return
  const own=intro.test(text)
  let focus=text.replace(own?intro:implicit,'')
  const timeline=story.test(focus)
  const reason=focus.match(because)?.[1]
  const ending=timeline?story:reason?because:inquiry.test(focus)?inquiry:check?decision:null
  const more=/(?:后来|最后|最终)呢$/.test(focus)
  const progress=!!ending || more
  if(progress){
    if(!check && !timeline && !/[?？]|[吗呢没么]|怎么|咋|怎样|如何|什么|啥|有没有|为啥/.test(direct))return
    if(!own && !check && !timeline && !reason && focus===text && !front.test(focus) && !/记得|印象|后来|最后|最终|到头来|如今|件事|的事|这事|那事|进展|下文|后续|结果|结局|现在/.test(focus))return
    focus=focus.replace(more?/呢$/:ending,'').replace(temporal,'').replace(front,'')
  }else{
    if(!reminder.test(text) && !(own && /记得|回忆|想想/.test(text)))return
    if(!own && !/记得|印象|那件事|这件事/.test(text))return
    focus=focus.replace(reminder,'')
  }
  const phrase=focus.replace(/[吗呢呀啊么]$/,'').replace(/的$/,'').replace(modifier,'')
  if(!usableTerm(phrase) || /你|我|有人|大家|是不是|还是|记错/.test(phrase))return
  return {phrase,progress,timeline,own,reason}
}
