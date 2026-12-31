import { createHash } from 'node:crypto'

// Only numeric summaries and fixed labels leave this module. Fingerprints are
// scoped to this store and discarded on restart. No prompts or images retained.
const stores = new WeakMap()
const hash = (value) => createHash('sha256').update(value).digest('base64url')
const roles = new Set(['system', 'user', 'assistant', 'developer', 'tool', 'toolResult', 'tool-result'])
const sections = new Set([
  '本轮提示',
  '当前对话',
  '聊到这里之前',
  '相关记忆',
  '待跟进',
  '此刻',
  '之前的对话',
  '可用表情',
  '表情提示',
  '偷图机会',
  '能力与经历',
  '表情登记',
  '待改写草稿',
  '重答要求',
  '历史查询结果',
  '视觉提醒',
])
function fingerprint({ system, messages, tools = [], toolHistory, sessionId, reasoningEffort }) {
  const blocks = []
  let images = 0,
    chars = 0
  function append(m, index) {
    if (blocks.length > 10000) throw RangeError()
    const role = roles.has(m.role) ? m.role : 'other'
    const content = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content
    const parts = Array.isArray(content) && content.length ? content : [null]
    for (const [part, block] of parts.entries()) {
      const type = block?.type
      const image = type === 'image' || type === 'image_url'
      if (image) images++
      const kind = image ? 'image' : type === 'text' ? 'text' : type === 'tool-call' ? 'call' : 'other'
      const meta = [index, role, part, kind, m.toolCallId, m.name, m.isError]
      if (kind !== 'text' || typeof block.text !== 'string') {
        blocks.push({ index, role, kind, n: 0, key: hash(JSON.stringify([meta, block])) })
        continue
      }
      const s = block.text
      chars += s.length
      if (chars > 1000000) throw RangeError()
      let section, match
      const headings = /^=== ([^\r\n]{1,40}) ===$/gm
      match = headings.exec(s)
      // Chunk boundaries give a lower bound in UTF-16 units, never model tokens.
      for (let i = 0; i < s.length || i === 0; i += 128) {
        while (match && match.index <= i) {
          section = sections.has(match[1]) ? match[1] : 'other'
          match = headings.exec(s)
        }
        const chunk = s.slice(i, i + 128)
        blocks.push({ index, role, kind, section, n: chunk.length, key: hash(JSON.stringify([meta, chunk])) })
      }
    }
  }
  if (system) append({ role: 'system', content: system }, -1)
  messages.forEach(append)
  return {
    blocks,
    chars,
    images,
    time: Date.now(),
    sessionId,
    reasoningEffort,
    tools: hash(JSON.stringify(tools)),
    names: tools.map((t) => hash(String(t.name ?? t.function?.name))),
    registry: hash(JSON.stringify(toolHistory ?? null)),
  }
}

export function capturePrefix(options) {
  try {
    return fingerprint(options)
  } catch {
    return null
  }
}

export function comparePrefix(db, request, model, usage, outcome) {
  try {
    const next = request.prefix
    if (!next) return
    let recent = stores.get(db)
    if (!recent) stores.set(db, (recent = new Map()))
    const key = JSON.stringify([request.room, request.kind || '聊天', model, !!request.apiRoute, !!request.meter?.activeContext])
    const prev = recent.get(key)
    if (outcome === 'ok' && (!prev || next.time >= prev.time)) {
      recent.delete(key)
      recent.set(key, { ...next, input: usage.input })
      if (recent.size > 64) recent.delete(recent.keys().next().value)
    }
    const info = { v: 1, chars: next.chars, images: next.images, tools: next.names.length }
    if (!prev || prev.time > next.time) return { ...info, change: 'baseline' }
    let i = 0,
      common = 0
    while (next.blocks[i] && next.blocks[i].key === prev.blocks[i]?.key) common += next.blocks[i++].n
    const a = prev.blocks[i],
      b = next.blocks[i]
    const change = !a
      ? b
        ? 'append'
        : 'same'
      : !b
        ? 'shorter'
        : a.role === 'system' || b.role === 'system'
          ? 'system'
          : a.kind === 'image' || b.kind === 'image'
            ? 'image'
            : a.index === prev.blocks.at(-1).index
              ? 'tail'
              : 'history'
    return {
      ...info,
      change,
      common,
      prevChars: prev.chars,
      prevInput: prev.input,
      gapMs: next.time - prev.time,
      sessionChanged: prev.sessionId !== next.sessionId,
      reasoningChanged: prev.reasoningEffort !== next.reasoningEffort,
      toolsChanged: prev.tools !== next.tools,
      registryChanged: prev.registry !== next.registry,
      added: next.names.filter((n) => !prev.names.includes(n)).length,
      removed: prev.names.filter((n) => !next.names.includes(n)).length,
      index: (a || b)?.index,
      before: a?.role,
      after: b?.role,
      section: b?.section ?? a?.section,
      previousImages: prev.images,
    }
  } catch {
    return undefined
  }
}
