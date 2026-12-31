const actionTag = /[\[【]\s*(表情|搜表情|偷图|回复|心情变化|心情|好感度变化|好感变化|好感度|图片记录|备注|记忆|事实|约定|兑现|变更)\s*[\]】]/g
const visionTag = /[\[【]\s*(收藏|不收|不收藏|名称|描述|画面|标签|图中文字|配字|分类|理由|约定)\s*[\]】]/g

// Split compact output only within the corresponding protocol. Leave JSON and tool lines intact.
export function stickerSections(raw, vision = false) {
  const text = String(raw ?? '')
  if (/^\s*(?:\{|\[\s*["{])/.test(text)) return text
  if (!vision && !/[\[【]\s*(?:表情|搜表情|偷图)\s*[\]】]/.test(text)) return text
  return text
    .replace(vision ? visionTag : actionTag, (match, tag, pos) => {
      const prefix = text.slice(text.lastIndexOf('\n', pos) + 1, pos)
      return (
        (/^\s*(?:[-*•]|[@＠])?\s*$/.test(prefix) ? '' : '\n') +
        '【' +
        (tag === '图中文字' ? '配字' : tag) +
        '】'
      )
    })
    .replace(
      /^[ \t]*(?:[-*•]|[@＠])\s*(?=【(?:表情|搜表情|偷图|回复|收藏|不收|不收藏|名称|描述|画面|标签|配字|分类|理由)】)/gm,
      '',
    )
}

export function stickerValue(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/(?<!:)\/\/.*$/gm, '')
    .trim()
    .replace(/^[\s*'“"\x60(「]+|[\s*'”"\x60)」。.!！,，;；]+$/g, '')
    .trim()
}

export function stickerNumber(value) {
  const s = stickerValue(value)
  const m =
    /^(?:(?:候选|表情|图片|图|选项)?(?:编号|序号|ID|号码)?\s*[:=]?\s*)(?:第\s*)?#?\s*(\d+)\s*(?:号|张|个)?$/i.exec(
      s,
    )
  return m && Number.isSafeInteger(+m[1]) ? +m[1] : 0
}

export function stickerIntent(value, search = false) {
  const s = stickerValue(value)
  if (
    !s ||
    /^(?:无|空|否|暂无|没有|不选|跳过|略|不用|不需要|不合适|不发|不使用|不要|无需|不配|不搜|不发送|不收藏|不偷)(?:了|任何)?(?:图|表情包?|图片)?$|^(?:none|null|false|n\/a|候选编号|2~8字情绪短语|[-—]+)$/i.test(
      s,
    )
  )
    return {}
  if (/^(?:本轮|这次|暂时)?(?:不发|不用|不要|不需|不想发|无需|没有合适|不合适|不搜索|不使用|不选择)/.test(s))
    return {}
  const id = stickerNumber(s)
  if (id) return search ? {} : { sticker: id }
  if (/^(?:[+#-]?\s*\d+.*|(?:候选)?(?:编号|序号|ID)\s*[:=]?.*|第\s*\d+.*)$/i.test(s)) return {}
  return { stickerQuery: s }
}

export function stickerRetry(only, choices) {
  const ids = choices.map((x) => x.id).join('、')
  return (
    '上次没有得到可发送的表情。' +
    (ids ? '可用编号为' + ids + '，单独一行写send(编号)。' : '') +
    (only ? '只发图，禁止文字回复。' : '没有合适的图就只写【回复】和一句自然的话。') +
    '不要输出注释或调用其他工具。'
  )
}

export function needsStickerRetry(answer, plan, offer, art, exhausted) {
  return (
    !exhausted &&
    !!offer.stickers &&
    !art?.enabled &&
    !answer.skip &&
    (plan.only || (!answer.lines.length && !!(answer.sticker || answer.stickerQuery)))
  )
}

// Queries discard the complete draft. Only standalone lines are executable.
export function stickerFunctions(raw) {
  const calls = [],
    actions = new Set()
  const names = ['send', 'steal', 'searchSticker', 'viewSticker', 'viewImage']
  const lines = raw.split(/\r?\n/).map((line) => {
    const v = line
      .normalize('NFKC')
      .trim()
      .replace(/^(?:[-*•@]\s*)?[\x60*]*/, '')
    if (!/^(send|steal|searchSticker|viewSticker|viewImage)\s*\(/i.test(v)) return line
    const m = /^(send|steal|searchSticker|viewSticker|viewImage)\s*\(([^()\n]{1,80})\)[\s\x60*;。.!]*(?:\/\/.*)?$/i.exec(
      v,
    )
    if (!m) throw Error('表情函数需单独一行，检查括号和参数')
    const name = names.find((n) => n.toLowerCase() === m[1].toLowerCase())
    const arg = name === 'searchSticker' ? stickerValue(m[2]).slice(0, 48) : stickerNumber(m[2])
    if (!arg || /[【】]/.test(arg)) throw Error('表情函数参数无效')
    if (name === 'send' || name === 'steal') {
      if (actions.has(name)) throw Error('每轮最多发送或收藏各一张表情')
      actions.add(name)
      return (name === 'send' ? '【表情】' : '【偷图】') + arg
    }
    if (!calls.some((x) => x.name === name && x.arg === arg)) calls.push({ name, arg })
    return ''
  })
  if (calls.length > 3 || calls.filter((x) => x.name === 'searchSticker').length > 1)
    throw Error('单次最多查询3项，搜索一次')
  return { calls, text: lines.join('\n').trim() }
}
