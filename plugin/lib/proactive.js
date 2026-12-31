import { clean, replyLengthHint } from './config.js'
import { changeSpec } from './intent.js'
import { MSG_SEP, formatDateTime, guardMessageBody, speakerHeader } from './protocol.js'

// Keep turn-specific choices out of the shared system prefix.
export function activeNotice(c, m, ctx, plan, stickers, selfie) {
  const target = !plan && ctx.isGroup && m.uid ? '，找' + speakerHeader(m, ctx) : ''
  const reply = plan?.watch ? '一句分享理由，链接自动附上' :
    plan || ctx.isGroup ? '回复内容，最多一行' : '回复内容，最多三行'
  return [
    '这是我主动发起的聊天，当前没有新消息。',
    m.sleepGreeting ? '1.' + (m.sleepGreeting === '早安' ? '刚睡醒，' : '准备睡觉了，') +
      '自然地向' + (ctx.isGroup ? '群里的大家' : '对方') + '道声' + m.sleepGreeting :
    plan ? '1.还想兑现这个打算' : '1.根据近况自然地聊点什么' + target,
    '本轮互动：「',
    '【回复】',
    '(' + reply + '，' + replyLengthHint(c, ctx.isGroup) + ')',
    !plan && selfie ? 'selfie()=画面描述 //想发自拍时另起一行写' + (stickers ? '，和表情二选一' : '') : '',
    plan?.art ? 'send(' + plan.art + ')' :
      !plan && stickers ? 'send(编号) //可选' : '',
    plan ? '【兑现】是' : '',
    '」',
    '2.不想聊',
    '@【跳过】',
    plan ? '调整计划可在跳过后另起一行写【变更】完成、取消、改为 新打算、改期 年.月.日 时:分:秒' +
      (plan.watch ? '。' : '、等本人回来或等话题。') : '',
    '接上你刚才在做的事，想想上次说到哪儿了，后来谁又说了什么。此刻有什么让你想和' + (ctx.isGroup && !m.uid ? '大家' : '对方') + '分享？',
    '从自己的兴趣和彼此的关系出发，想起旧事、分享新鲜事或安静待着都可以。旧事留意后来的变化，别拿猜测当结果，也不用复述经过或催人回答。',
    ctx.isGroup && !m.sleepGreeting ? '先想为什么现在开口。上次没接的话不用补答，群里静了一阵也不用重开旧梗。真有新进展、到了约定时间、合适的关心或新鲜事才说，否则选 @【跳过】。' : '',
  ].filter(Boolean).join('\n')
}

export function activePlan(plan, m, ctx) {
  if (!plan) return ''
  const video = plan.watch && [plan.site === 'bili' ? 'B站' : '抖音',
    clean(plan.title,80), clean(plan.summary,220), clean(plan.evidence,65)].filter(Boolean).join(' · ')
  const art = plan.art && ['原图 #' + plan.art, plan.name, clean(plan.caption,125), clean(plan.visible_text,72)]
    .filter(Boolean).join(' · ')
  const body = [
    plan.idea,
    !plan.remote && !plan.watch && plan.original ? (ctx.isGroup ? '当时群里有人说：' : '当时对方说：') + clean(plan.original,200) : '',
    plan.remote ? '只聊这里的事，不提其他会话。' : '',
    video, art,
  ].filter(Boolean).join('\n')
  return [
    MSG_SEP, '【计划' + plan.source + '】',
    speakerHeader({ uid: plan.uid, nick: m.nick }, ctx),
    guardMessageBody(body), formatDateTime(plan.dueAt), MSG_SEP,
  ].join('\n')
}

// Only the one plan selected by the scheduler can change. Never accept a model-supplied ID.
export function activeChange(text, plan) {
  if (!plan) return
  const id = plan.source
  if (text === '取消' || text === '完成')
    return changeSpec({ id, action: text === '取消' ? 'cancel' : 'complete' })
  const update = { id, action: 'revise' }
  if (!plan.watch && ['等本人回来','等话题'].includes(text))
    return changeSpec({ ...update, when: text === '等本人回来' ? 'return' : 'topic' })
  const time = /^改期\s*(\d{4}\.\d\d\.\d\d \d\d:\d\d)(:[0-5]\d)?$/.exec(text)
  if (time) return changeSpec({ ...update, when: 'time', at: time[1] + (time[2] || ':00') })
  if (/^改为\s*\S/.test(text)) return changeSpec({ ...update, idea: text.slice(2).trim() })
}
