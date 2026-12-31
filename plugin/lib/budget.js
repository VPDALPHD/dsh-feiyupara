import { isSegmentedInput, MSG_SEP } from './protocol.js'

// Price the full request envelope (including prior turns in persistent multi-turn sessions).
// A daily usage total (which counts repeated input and cached tokens) is never a context length.
export const MAX_CONTEXT = 500_000
export function contextBudget(window, reserve = 0) {
  if (!Number.isFinite(window) || window <= 0) return MAX_CONTEXT
  const output = Number.isFinite(reserve) ? Math.max(0, Math.floor(reserve)) : 0
  return Math.max(0, Math.min(MAX_CONTEXT, Math.floor(window) - output))
}

function textUnits(text) {
  let units = 0
  for (const ch of String(text || '')) {
    const cp = ch.codePointAt(0)
    units += cp > 65535 ? 9 : cp > 127 ? 3.3 : /[a-z0-9 ]/i.test(ch) ? 1 : 1.9
  }
  return units
}

// An intentionally conservative *estimate*, never added to billing or reported as provider usage.
// Includes JSON, role framing and a visual allowance per actually accepted attachment.
export function estimateInput(system, input, imageCount = 0) {
  return Math.ceil((textUnits(system) + textUnits(input)) / 3) + 32 + imageCount * 1536
}

export function estimateMessages(system, historyMessages = [], input = '', imageCount = 0) {
  let units = textUnits(system) + textUnits(input)
  let msgOverhead = 32
  if (Array.isArray(historyMessages)) {
    for (const msg of historyMessages) {
      msgOverhead += 12
      if (typeof msg?.text === 'string') {
        units += textUnits(msg.text)
      } else if (typeof msg?.content === 'string') {
        units += textUnits(msg.content)
      } else if (Array.isArray(msg?.content)) {
        for (const block of msg.content) {
          if (block?.type === 'text' && typeof block.text === 'string') units += textUnits(block.text)
        }
      }
    }
  }
  return Math.ceil(units / 3) + msgOverhead + imageCount * 1536
}

export function fitPrompt(
  { system = '', historyMessages = [], input, images = 0, meter = {}, limit },
  window,
  reserve = limit,
) {
  const budget = contextBudget(window, reserve)
  const amount = Array.isArray(images) ? images.length : images
  const estimate = estimateMessages(system, historyMessages, input, amount)
  const outcome = (text, n) => ({
    input: text,
    meter: { ...meter, estimate: n, budget, compressed: text !== input },
  })
  if (estimate < budget) return outcome(input, estimate)
  if (isSegmentedInput(input)) {
    const parts = []
    const re = /(?:^|\n)=== ([^\n]+) ===\n/g
    let match
    while ((match = re.exec(input))) {
      if (!parts.length && match.index > 0) {
        const pre = input.slice(0, match.index).trim()
        if (pre) parts.push({ title: '', body: pre })
      } else if (parts.length && parts.at(-1)._open) {
        parts.at(-1).body = input.slice(parts.at(-1)._start, match.index).trim()
        delete parts.at(-1)._open
        delete parts.at(-1)._start
      }
      parts.push({ title: match[1].trim(), body: '', _open: true, _start: re.lastIndex })
    }
    if (parts.length && parts.at(-1)._open) {
      parts.at(-1).body = input.slice(parts.at(-1)._start).trim()
      delete parts.at(-1)._open
      delete parts.at(-1)._start
    }
    const renderParts = () =>
      parts
        .filter((p) => p.body)
        .map((p) => (p.title ? `=== ${p.title} ===\n${p.body}` : p.body))
        .join('\n\n')
    const splitBlocks = (body) =>
      body
        .split(new RegExp(`(?:^|\\n)${MSG_SEP}(?:\\n|$)`))
        .map((s) => s.trim())
        .filter(Boolean)
    const joinBlocks = (blocks) => (blocks.length ? `${MSG_SEP}\n${blocks.join(`\n${MSG_SEP}\n`)}\n${MSG_SEP}` : '')
    const isProtectedBlock = (b) => /^【系统事件】|【主人】|【我】|【#\d+】|引用：/.test(b)

    function* segReductions() {
      for (const title of ['可用表情', '新见闻']) {
        const sec = parts.find((p) => p.title === title)
        if (!sec) continue
        const lines = sec.body.split('\n').filter(Boolean)
        if (lines.length > 2) {
          sec.body = lines.slice(0, 2).join('\n')
          yield
        }
      }
      for (const title of ['当前对话', '近期对话', '周围的对话', '最近发言', '历史消息查询结果']) {
        const sec = parts.find((p) => p.title === title)
        if (!sec) continue
        const blocks = splitBlocks(sec.body)
        if (blocks.length > 3) {
          let changed = false
          const next = blocks.map((b, i) => {
            if (i >= blocks.length - 3 || isProtectedBlock(b)) return b
            const lines = b.split('\n')
            const bodyIdx = lines.findIndex((l) => l.startsWith('：'))
            if (bodyIdx >= 0 && lines[bodyIdx].length > 56) {
              let trimmed = lines[bodyIdx].slice(0, 40) + '…' + lines[bodyIdx].slice(-12)
              if (trimmed.startsWith('：「') && !trimmed.endsWith('」')) trimmed += '」'
              lines[bodyIdx] = trimmed
              changed = true
              return lines.filter((l, idx) => idx <= bodyIdx || idx === lines.length - 1).join('\n')
            }
            return b
          })
          if (changed) {
            sec.body = joinBlocks(next)
            yield
          }
        }
      }
      for (const title of ['相关记忆', '人物画像与记忆', '相关人物']) {
        const section = parts.find((p) => p.title === title)
        if (!section) continue
        const lines = section.body.split('\n')
        while (lines.length > 2) {
          const index = lines.findLastIndex((line, i) => i >= 2 && !/置顶|我曾承诺/.test(line) &&
            (title !== '相关记忆' || line.startsWith('- [')))
          if (index < 0) break
          lines.splice(index, 1)
          section.body = lines.join('\n')
          yield
        }
      }
      for (const title of ['当前对话', '近期对话', '周围的对话', '最近发言', '历史消息查询结果']) {
        const sec = parts.find((p) => p.title === title)
        if (!sec) continue
        let blocks = splitBlocks(sec.body)
        while (blocks.length > 3) {
          const dropIdx = blocks.findIndex((b, i) => i < blocks.length - 3 && !isProtectedBlock(b))
          if (dropIdx < 0) break
          blocks.splice(dropIdx, 1)
          sec.body = joinBlocks(blocks)
          yield
        }
      }
    }
    for (const _ of segReductions()) {
      const text = renderParts()
      const n = estimateMessages(system, historyMessages, text, amount)
      if (n < budget) return outcome(text, n)
    }
  }
  let obj
  try {
    obj = JSON.parse(input)
  } catch {}
  if (obj && !Array.isArray(obj) && typeof obj === 'object') {
    // Never truncate new messages, direct quotes, the persona, pending tasks, lesson
    // corrections or model output schema. Keep the shape of positional history links.
    function* reductions() {
      for (const key of ['表情', '新见闻', '近期参与者', '附近的人']) {
        const values = obj[key]
        if (Array.isArray(values) && values.length > 1) {
          obj[key] = values.slice(0, 1)
          yield
        }
      }
      for (const key of ['近期对话', '周围的对话', '最近发言', '最近对话']) {
        const rows = obj[key]
        if (!Array.isArray(rows)) continue
        for (const row of rows.slice(0, -3)) {
          if (
            !Array.isArray(row) ||
            typeof row[2] !== 'string' ||
            row[2].length <= 64 ||
            /主人|你自己|对你|引用/.test(row[1] + (row[3] || ''))
          )
            continue
          row[2] = Array.from(row[2]).slice(0, 42).join('') + '…' + Array.from(row[2]).slice(-16).join('')
        }
        yield
      }
      if (Array.isArray(obj.记忆)) {
        for (let i = obj.记忆.length - 1; i >= 2; i--) {
          const note = obj.记忆[i]
          if (
            note?.类型 !== '经历' ||
            note.生效于 ||
            note.更新于 ||
            /过去|置顶|曾对对方/.test((note.状态 || '') + (note.归属 || ''))
          )
            continue
          obj.记忆.splice(i, 1)
          yield
        }
      }
      for (const key of ['近期对话', '周围的对话', '最近发言', '最近对话']) {
        const rows = obj[key]
        if (!Array.isArray(rows)) continue
        const linked = new Set()
        const scene = [obj, ...(Array.isArray(obj.新消息) ? obj.新消息 : [])]
        for (const hint of scene.flatMap((x) => (Array.isArray(x?.本群旧话) ? x.本群旧话 : []))) {
          const ref = /^历史第(\d+)条$/.exec(hint?.线索)
          if (ref) linked.add(+ref[1] - 1)
        }
        for (let i = 0; i < rows.length - 3; i++) {
          if (
            linked.has(i) ||
            !Array.isArray(rows[i]) ||
            /主人|你自己|对你|引用/.test(rows[i][1] + (rows[i][3] || ''))
          )
            continue
          rows[i][2] = '…'
        }
        yield
      }
    }
    for (const _ of reductions()) {
      const text = JSON.stringify(obj)
      const n = estimateMessages(system, historyMessages, text, amount)
      if (n < budget) return outcome(text, n)
    }
  }
  throw Object.assign(Error('本轮内容超出模型可用上下文，已保留原消息，请分开发送或使用更大窗口的模型'), {
    code: 'FISH_CONTEXT_LIMIT',
  })
}
