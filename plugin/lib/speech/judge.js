/** Teaching intent & feedback classifier (cheap local pre-filter before LLM extraction). */

export const STRONG_CUES = [
  '换个说法',
  '换种说法',
  '要这么说',
  '你应该说',
  '你可以这么回',
  '该这么说',
  '别再这么回',
  '别这么回',
  '不要这么回',
  '口语点',
  '口语化',
  '说人话',
  '别端着',
]

export const WEAK_CUES = [
  '太生硬',
  '太官方',
  '像机器人',
  'ai味',
  '人机味',
  '太机械',
  '太书面',
  '太像客服',
  '像在接工单',
  '别说教',
  '不要说教',
]

const STYLE_SUBJECTS = [
  '语气',
  '口气',
  '口吻',
  '措辞',
  '说法',
  '说话方式',
  '怎么接话',
  '这样说话',
  '这么说话',
  '这样回',
  '这么回',
  '接话',
  '反问',
  '说教',
]

const STYLE_REQUESTS = ['别', '不要', '少用', '多用', '改', '学', '模仿', '应该', '以后', '下次']

const EXAMPLE_REQUESTS = new Set([
  '学学',
  '学一下',
  '学学这个',
  '学学这句',
  '学学这个范例',
  '学学这张图',
  '学学这张截图',
  '照这个学',
])

export const CHAT_NOISE = [
  '在吗',
  '在不在',
  '晚安',
  '早安',
  '午安',
  '好的',
  '嗯',
  '哦',
  '哈',
  '哈哈',
  '收到',
  '谢谢',
  '拜拜',
  '睡了',
  '吃了吗',
  '干嘛呢',
  '在干嘛',
  '绷',
  '草',
]

export const POSITIVE_FEEDBACK = [
  '就是这样',
  '这就对了',
  '对了',
  '对的对的',
  '嗯对',
  '记住就好',
  '乖',
  '不错',
  '很好',
  '学得不错',
  '记住了',
  '有进步',
  '这个好',
  '这句好',
  '就要这样',
  '这种感觉',
  '对味',
]

export const NEGATIVE_FEEDBACK = [
  '还是不对',
  '又错了',
  '还是错',
  '不对吧',
  '你怎么又',
  '又来了',
  '没学会',
  '白教了',
  '还是没记住',
  '太机械',
  '人机味',
  'ai味',
  'AI味',
  '太官方',
  '太生硬',
  '像机器人',
  '说教',
  '背书',
  '别这么回',
  '不要这么回',
]

const CMD_PREFIX = ['/', '!', '。']
const QUOTE_RE = /[「『“"']([^」』”"']{1,200})[」』”"']/g
const QUOTED_INSTRUCTION_RE = /(?:别(?:再|总)?[回说用]|不要(?:再)?[回说用]|应该说)\s*[「『“"']/

function norm(text) {
  return String(text || '')
    .trim()
    .replace(/\s+/g, ' ')
}

export function isCommand(text) {
  const t = String(text || '').trim()
  return CMD_PREFIX.some((p) => t.startsWith(p))
}

export function isBareExampleRequest(text) {
  const stripped = norm(text).replace(/^[。！!？?\s]+|[。！!？?\s]+$/g, '')
  return EXAMPLE_REQUESTS.has(stripped)
}

/** Return 'strong' | 'possible' | 'chat'. Messages with images are at least 'possible'. */
export function detect(text, { hasImage = false, minConfidence = 0.55 } = {}) {
  const t = norm(text)
  if (!t && !hasImage) return 'chat'
  if (t && t.length <= 6 && CHAT_NOISE.some((w) => t === w || t.startsWith(w))) {
    return 'chat'
  }
  const low = t.toLowerCase().replaceAll('ai 味', 'ai味')
  if (
    STRONG_CUES.some((cue) => low.includes(cue)) ||
    isBareExampleRequest(t) ||
    QUOTED_INSTRUCTION_RE.test(t)
  ) {
    return 'strong'
  }
  const clauses = low.split(/[。！？!?；;\n]/)
  const hasStyleRequest = clauses.some(
    (clause) =>
      STYLE_REQUESTS.some((req) => clause.includes(req)) &&
      STYLE_SUBJECTS.some((sub) => clause.includes(sub)),
  )
  if (minConfidence >= 0.8) {
    return hasStyleRequest || /(?:别|不要|少|改掉|改成|换成).{0,10}(?:客服|说教|端着|机械|生硬|官方|这么说|这样回|人机味)/.test(low) ? 'strong' : 'chat'
  }
  if (minConfidence <= 0.35 && (
    /(?:你看看|你看人家|学学|看看别人|人家|隔壁).{0,24}(?:接话|会说话|这么回|怎么回|撒娇|安慰人|语气)/.test(low) ||
    /(?:你这|刚才|这句|刚刚|你的|这话|你说话).{0,14}(?:太硬|太冷|好敷衍|太敷衍|不自然|太客气|太正经|没感情|太啰嗦|不够温柔|太油)/.test(low)
  )) return 'possible'
  if (WEAK_CUES.some((cue) => low.includes(cue)) || hasStyleRequest) {
    return 'possible'
  }
  if (hasImage) return 'possible'
  return 'chat'
}

/** Return true (positive), false (negative), or null (not feedback). */
export function detectFeedback(text) {
  const t = norm(text)
  if (!t || t.length > 60) return null
  const low = t.toLowerCase().replaceAll('ai 味', 'ai味')
  if (NEGATIVE_FEEDBACK.some((w) => low.includes(w.toLowerCase()))) return false
  if (POSITIVE_FEEDBACK.some((w) => low.includes(w.toLowerCase()))) return true
  return null
}

export function quoted(text) {
  const out = []
  const str = String(text || '')
  QUOTE_RE.lastIndex = 0
  let m
  while ((m = QUOTE_RE.exec(str)) !== null) {
    const piece = m[1].trim()
    if (piece) out.push(piece)
  }
  return out
}
