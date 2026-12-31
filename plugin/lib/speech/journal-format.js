import { stripReasoningAndFence, parseInlineFields } from '../protocol.js'
import { parseJson } from './learner.js'

function clean(line) {
  return line
    .trim()
    .replace(/^\s*(?:>\s*|#{1,6}\s+|[-+•·*]\s+)+/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*[-•·]\s*/, '')
    .trim()
}
function unquote(s) {
  return s
    .trim()
    .replace(/^(?:“(.*)”|「(.*)」|"(.*)"|（(.*)）|\((.*)\))$/, '$1$2$3$4$5')
    .trim()
}
const empty =
  /^(?:无|暂无|空|没有|无内容|none|(?:今天|今日|本次)?(?:暂时)?(?:没有|无|暂无)(?:任何)?(?:值得(?:记录|新增)的?)?(?:新(?:的)?)?(?:观察|笔记|内容|发现|新增|修改|删除|批注|变化)(?:的内容)?)[。.!！]?$/i
const observation = (s) => unquote(s).replace(/^(?:人们|人類|人类[：:])\s*/, '人类')
const valid = (text) => /^人类[^\r\n]{4,108}$/u.test(text) && !/^人类[\s.…。]+$/.test(text)
const actions = {
  修改: 'update',
  修订: 'update',
  改写: 'update',
  划掉: 'strike',
  删除: 'strike',
  确认: 'confirm',
  印证: 'confirm',
  例外: 'exception',
  反例: 'exception',
}
function actionLine(line, section) {
  const pipe = line.split(/\s*[|｜]\s*/)
  if (pipe.length >= 2 && /^#?\d+$/.test(pipe[0])) {
    const action = actions[pipe[1]] || pipe[1].toLowerCase()
    if (!['update', 'strike', 'confirm', 'exception'].includes(action)) return
    const kv = parseInlineFields(pipe.slice(2).join(' | ')) || {}
    return {
      id: Number(pipe[0].replace('#', '')),
      action,
      text: unquote(String(kv.改写 ?? kv.改为 ?? kv.新文 ?? kv.text ?? '')),
      quote: kv.原话 ?? kv.quote,
      related: kv.关联 ?? kv.related,
    }
  }
  const m =
    /^(update|strike|confirm|exception|修改|改写|修订|划掉|删除)\s*[:：]?\s*(?:[(（]\s*#?(\d+)\s*[)）]|#?(\d+))(?:\s*[=＝:：]\s*(.+)|\s+(人类.+))?$/i.exec(
      line,
    )
  if (m) {
    const action = actions[m[1]] || m[1].toLowerCase()
    const tail = unquote(m[4] || m[5] || '')
    return { id: Number(m[2] || m[3]), action, ...(action === 'update' ? { text: tail } : { quote: tail }) }
  }
  if (/^(修改|修订|改写|修改与删除|核对)$/.test(section)) {
    const item = /^#?(\d+)(?:\s*(?:[:：=＝.、]|->|→)\s*|\s+)(.+)$/.exec(line)
    if (item) return { id: Number(item[1]), action: 'update', text: observation(item[2]) }
  }
}

export function parseReview(raw) {
  const text = stripReasoningAndFence(raw).replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 65296))
  if (!text || /<(?:think|thinking|reasoning)\b/i.test(text)) return null
  if (/^\{/.test(text)) {
    const data = parseJson(text)
    if (!Array.isArray(data?.items) || !Array.isArray(data.reviews ?? [])) return null
    const items = data.items.map((x) => (typeof x === 'string' ? x : (x?.text ?? x?.content)))
    return items.every((t) => typeof t === 'string' && valid(t))
      ? { ...data, items, reviews: data.reviews ?? [] }
      : null
  }
  const items = [],
    reviews = []
  let note = '',
    section = '',
    explicitEmpty = false
  for (const source of text.split(/\r?\n/)) {
    let line = clean(source)
      .replace(/\s+\/\/.*$/, '')
      .trim()
    if (!line || /^[-=]{3,}$/.test(line)) continue
    const tag =
      /^(?:【|\[)?(修改与删除|新增|新观察|观察|修改|修订|改写|划掉|删除|核对|批注|随感)(?:[】\]]\s*[:：]?|[:：]|$)\s*(.*)$/.exec(
        line,
      )
    if (!tag && /^【/.test(line)) return null
    if (tag) {
      section = tag[1]
      line = clean(tag[2])
      if (!line) continue
    }
    if (/^[“「\"]/.test(line)) line = unquote(line)
    if (empty.test(line)) {
      explicitEmpty = true
      continue
    }
    const body = line.replace(/^(?:\d+[.、)）]|[（(]\d+[)）])\s*/, '')
    if (empty.test(body)) {
      explicitEmpty = true
      continue
    }
    const act = actionLine(body, '') || actionLine(line, section) || actionLine(body, section)
    if (act) {
      if (act.action === 'update') {
        act.text = observation(act.text)
        if (!valid(act.text)) return null
      }
      reviews.push(act)
    } else if (/^(划掉|删除)$/.test(section) && /^#?\d+(?:[\s,，、]+#?\d+)*[。.]?$/.test(line)) {
      for (const id of line.match(/\d+/g)) reviews.push({ id: Number(id), action: 'strike' })
    } else if (/^(批注|随感)$/.test(section) && !note) {
      note = unquote(body)
    } else if (valid(observation(body)) && !/^(修改|修订|改写|划掉|删除)$/.test(section)) {
      items.push(observation(body))
    } else if (section || /^(?:人类|修改|划掉|删除|update|strike|#?\d+[:：])/i.test(body)) return null
  }
  return items.length || reviews.length || note || explicitEmpty ? { items, reviews, note } : null
}

export function parseLabels(raw, count) {
  const text = stripReasoningAndFence(raw).replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 65296))
  const out = Array(count).fill(null)
  if (/^\{/.test(text)) {
    const values = parseJson(text)?.interaction
    return Array.isArray(values) && values.length === count && values.every((v) => typeof v === 'boolean')
      ? values
      : out
  }
  if (/<(?:think|thinking|reasoning)\b/i.test(text)) return out
  const plain = text.split(/[\s,，、;；]+/).filter(Boolean)
  if (plain.length === count && plain.every((v) => /^(是|否)$/.test(v))) return plain.map((v) => v === '是')
  const conflict = new Set()
  for (const src of text.split(/[\r\n;；]+|[,，]\s*(?=#?\d)/)) {
    const line = clean(src)
    const m = /^(?:#?(\d+)\s*[:：.、|｜)\-）\s]+)?(是|否|非互动|互动|true|false|1|0)(?:\s|$|[（(。，,])/i.exec(
      line,
    )
    if (!m || (!m[1] && count !== 1)) continue
    const i = Number(m[1] || 1) - 1
    if (i < 0 || i >= count || conflict.has(i)) continue
    const value = /^(是|互动|true|1)$/i.test(m[2])
    if (out[i] !== null && out[i] !== value) {
      conflict.add(i)
      out[i] = null
    } else out[i] = value
  }
  return out
}
