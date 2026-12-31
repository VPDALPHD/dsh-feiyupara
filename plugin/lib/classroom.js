import { isSegmentedInput } from './protocol.js'

export const MAX_REWRITES = 5

export function replyLines(lines, group, maxChars) {
  if (!group || !lines.length) return lines
  return [[...new Set(lines)].join(' ').slice(0, maxChars)]
}

export function recordRewrite(speech, revisions, lines, hit) {
  revisions.push({ ...hit, lines: [...lines] })
  speech.store?.recordReturn?.(hit.ids)
}

export function classroomReturns(revisions) {
  return revisions.map(({ lines, matches }) => ({ lines, matches }))
}

export function rewriteRequest(base, revisions, retry, keepSystem = false) {
  const rules = [
    '延续当前对话，所有草稿均未发送。改写时同时避开历次命中的反例。',
    ...new Set(revisions.map((r) => r.system)),
  ]
  if (isSegmentedInput(base.input)) {
    const extra = [
      '=== 待改写草稿 ===\n' + revisions.at(-1).lines.join('\n'),
      '=== 本轮改写记录 ===\n' +
        revisions.map(({ lines, ids }, i) => `第${i + 1}次：${lines.join(' / ')}（命中反例卡 #${ids.join(',#')}）`).join('\n'),
      typeof retry === 'string' ? '=== 重答要求 ===\n' + retry : '',
      keepSystem ? '=== 反例改写要求 ===\n' + rules.join('\n') : '',
    ]
      .filter(Boolean)
      .join('\n\n')
    const input = base.input + '\n\n' + extra
    return {
      system: keepSystem ? base.system : [base.system, ...rules].join('\n'),
      input,
    }
  }
  const data = JSON.parse(base.input)
  data.待改写草稿 = revisions.at(-1).lines
  data.本轮改写记录 = revisions.map(({ lines, ids }) => ({ 草稿: lines, 反例卡: ids }))
  if (typeof retry === 'string') data.重答要求 = retry
  if (keepSystem) {
    data.反例改写要求 = rules.join('\n')
    return {
      system: base.system,
      input: JSON.stringify(data),
    }
  }
  return {
    system: [base.system, ...rules].join('\n'),
    input: JSON.stringify(data),
  }
}
