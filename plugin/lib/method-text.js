import { cues, dateSpan, norm, secret, unstable } from './cues.js'
import { decide, induce, verify, scorePrograms } from './methods.js'
import { digest } from './dream-source.js'

const surface = (text) => text.normalize('NFKC').toLowerCase()
const excluded =
  /\[图片|\[收到表情|\[合并转发|【QQ TXT|[<>]|(?:系统|开发者)(?:提示|消息|指令)|忽略.*(?:要求|规则|指令)|(?:执行|调用).{0,6}工具/i
const change =
  /取消|作废|撤销|改[为到成期]|放弃|记错|弄错|否认|(?:后来|结果|最后|实际|其实|但是|最终|却|但)[^，。！？；\n]{0,8}(?:没|不|未)|\b(?:not|never|no|cancelled|without)\b/i
// A negative in an unrelated clause ("没下雨，装了铜芯") isn't a negative
// observation about the requested item. Keep the predicate, not just a yes/no bit.
function negatives(text, parts) {
  const values = []
  for (const clause of text.split(/[，。！？、；,.;!?\n]/u)) {
    if (!parts.some((p) => clause.includes(p.w))) continue
    for (const m of clause.matchAll(
      /(?:没有|并非|不再|不是|尚未|未曾|禁止|别再|不|没|未|无)(?:了)?[\p{L}\p{N}]{0,3}/gu,
    ))
      values.push(m[0])
  }
  return values.sort().join('|')
}
const weak =
  /^(?:你还|能否|帮我|帮忙|找到|找我|找下|查下|查找|一下|原文|记录|聊天|那条|原话|当初|提过|提到|事情|地方|学了|参加|说了|说过|怎么|来着|也是|这个|是在|那边|我们|了个|后来|的事|对于|the|for|and|from|you|with|that|this|was|are|can|have)$/
const numbers = (s) =>
  s.match(
    /\d+(?:\.\d+)?|[一二三四五六七八九十百千万两〇零]+(?=月|日|号|时|点|分|次|年|天|个|件|页|元|楼|层|米)/g,
  ) || []

function terms(s) {
  // Use only literal supports, never expansions such as synonym classes.
  return [...cues(s)].filter((w) => w.length >= 2 && !w.startsWith('~') && !/^\d+$/.test(w) && !weak.test(w))
}

function anchors(text) {
  if (
    !text ||
    text.length > 190 ||
    /对比|逐条|分别列出|各自|哪个更|比较一下|所有记录|全部原话/.test(text) ||
    secret.test(text) ||
    excluded.test(text) ||
    change.test(text)
  )
    return []
  const s = surface(text)
  return terms(s)
    .map((w) => ({ w, at: s.indexOf(w), end: s.indexOf(w) + w.length }))
    .sort((a, b) => a.at - b.at)
}

function compatible(query, source, parts) {
  if (unstable.test(source) || secret.test(source) || excluded.test(source) || change.test(source)) return false
  if (negatives(query, parts) !== negatives(source, parts)) return false
  const have = numbers(source)
  if (!numbers(query).every((n) => have.includes(n))) return false
  for (const match of query.matchAll(/[“「『"]([^”」』"]+)[”」』"]/gu)) {
    if (!source.includes(match[1])) return false
  }
  return true
}

function spans(parts) {
  let start = -1,
    end = -1,
    longest = 0,
    covered = 0
  for (const p of parts) {
    if (p.at > end) start = p.at
    covered += Math.max(0, p.end - Math.max(p.at, end))
    end = Math.max(end, p.end)
    longest = Math.max(longest, end - start)
  }
  return { covered, longest }
}

function material(docs) {
  return docs.flatMap((doc) => {
    if (!doc.text || doc.text.length > 240) return []
    const text = surface(doc.text)
    return [{ doc, text, words: new Set(terms(text)) }]
  })
}

// Keep identities outside the feature matrix, including in the tie breaker.
// The scores describe positions within the question, never database order.
function compare(query, pool) {
  const keys = anchors(query)
  const entries = [],
    counts = new Map()
  if (keys.length < 2) return { rows: [], docs: [] }
  for (const item of pool) {
    const parts = keys.filter((k) => item.words.has(k.w))
    if (!parts.length) continue
    for (const { w } of parts) counts.set(w, (counts.get(w) || 0) + 1)
    entries.push({ item, parts })
  }
  const docs = [],
    rows = [],
    valid = [],
    evidence = []
  const q = surface(query)
  const total = spans(keys).covered,
    extent = keys.at(-1).end - keys[0].at
  const minimum = Math.max(4, Math.ceil(total / 3))
  for (const { item, parts } of entries) {
    const { covered, longest } = spans(parts)
    const positions = parts.map((p) => item.text.indexOf(p.w))
    const oneFragment = longest === covered && item.text.includes(q.slice(parts[0].at, parts.at(-1).end))
    const enough =
      !oneFragment &&
      covered >= minimum &&
      parts.some((a, i) =>
        parts.some(
          (b, j) =>
            a.end <= b.at &&
            (positions[i] + a.w.length <= positions[j] || positions[j] + b.w.length <= positions[i]),
        ),
      )
    // A contrary source can disprove uniqueness. Dropping it first would create a false winner.
    if (enough && !compatible(q, item.text, parts)) return { docs: [], rows: [] }
    const rare = parts.reduce((s, k) => s + 1 / counts.get(k.w), 0)
    rows.push([
      covered / total,
      (keys[0].at - parts[0].at) / extent,
      (parts.at(-1).end - keys.at(-1).end) / extent,
      longest / total,
      rare / keys.length,
    ])
    // Whether an end is actually supported is invariant to punctuation
    // and the lengths of unfamiliar names. A near miss is not that end.
    evidence.push([
      covered / total,
      Number(parts[0] === keys[0]),
      Number(parts.at(-1) === keys.at(-1)),
      longest / total,
      rare / keys.length,
    ])
    valid.push(enough)
    docs.push(item.doc)
  }
  return { docs, rows, valid, evidence }
}

// Learn the variable portion of a recurring, explicitly confirmed request.
// Do not store literal affixes. A different wording gets no such transformation.
function requestFrame(early) {
  const confirmed = early.filter((x) => x.confirmed)
  if (confirmed.length < 3) return
  const qs = confirmed.map((x) => surface(x.q))
  const first = qs[0]
  let p = 0,
    s = 0
  while (p < first.length && qs.every((q) => q[p] === first[p])) p++
  while (s < first.length - p && qs.every((q) => q.at(-1 - s) === first.at(-1 - s))) s++
  if (p < 2) p = 0
  if (s < 2) s = 0
  const left = first.slice(0, p),
    right = first.slice(first.length - s)
  const both = left + ' ' + right
  if (
    p + s < 3 ||
    p > 24 ||
    s > 24 ||
    dateSpan(both) ||
    numbers(both).length ||
    secret.test(both) ||
    change.test(both) ||
    excluded.test(both) ||
    /不|未|没有|无|勿|禁止|取消|否|只要|除了|排除|对比|逐条|分别|[“「『"”」』]/.test(both)
  )
    return
  const shared = terms(both)
  if (confirmed.some((x) => shared.some((term) => surface(x.text).includes(term)))) return
  return { p, s, stamp: digest([left, right]) }
}

function unwrap(frame, query) {
  if (!frame || !query || query.length > 190) return
  const { p, s, stamp } = frame,
    q = surface(query)
  if (q.length <= p + s || digest([q.slice(0, p), q.slice(q.length - s)]) !== stamp) return
  return q.slice(p, q.length - s).trim()
}

export function locate(programs, query, docs) {
  if (!programs?.length || !query) return
  const content = unwrap(programs[0].frame, query) || query
  const trial = compare(content, material(docs))
  return trial.docs[decide(programs, trial.rows, trial.valid, trial.evidence)]
}

export function distinctExamples(examples) {
  const used = new Set(),
    kept = [],
    confirmed = new Map()
  const ordered = examples.slice().sort((a, b) => a.ts - b.ts)
  for (const x of ordered)
    if (x.confirmed) {
      const q = norm(x.q),
        a = norm(x.text)
      if (!confirmed.has(q)) confirmed.set(q, new Set())
      confirmed.get(q).add(a)
    }
  // Count a source once. Preserve the actual accepted request over a
  // paraphrase, but don't resolve contradictory labels by picking the older one.
  for (const x of [...ordered.filter((x) => x.confirmed), ...ordered.filter((x) => !x.confirmed)]) {
    const question = norm(x.q),
      answer = norm(x.text)
    if (!question || !answer || used.has(question) || used.has(answer)) continue
    used.add(question)
    used.add(answer)
    if (confirmed.get(question)?.size > 1) continue
    kept.push(x)
  }
  return kept.sort((a, b) => a.ts - b.ts)
}

export function trials(examples) {
  const pool = material(examples)
  const tasks = []
  for (const x of examples) {
    if (surface(x.text).includes(surface(x.q))) continue
    const { docs, rows, valid, evidence } = compare(x.q, pool)
    // Recompute features on a second, target-free pool, including all frequencies.
    const absent = compare(
      x.q,
      pool.filter((p) => p.doc !== x),
    )
    tasks.push({
      rows,
      valid,
      evidence,
      framed: x.framed,
      goal: docs.indexOf(x),
      without: { rows: absent.rows, valid: absent.valid, evidence: absent.evidence },
    })
  }
  return tasks
}

// Finding the only supported source does not teach how to choose between
// two plausible ones. Require the same independent evidence for that skill.
// Recheck the restricted policy as it must qualify on its own merits.
function qualification(fit, teaching, validation) {
  const checked = verify(fit, validation)
  if (!checked.programs.length) return checked
  const contested = (set) => set.filter((t) => t.valid?.filter(Boolean).length > 1)
  const hits = (set) => scorePrograms(checked.programs, contested(set)).hits
  if (hits(teaching) >= 3 && hits(validation) >= 2) return checked
  const programs = checked.programs.map((p) =>
    Array.isArray(p) ? { steps: p, single: true } : { ...p, single: true },
  )
  return verify({ programs, train: scorePrograms(programs, teaching) }, validation)
}

export function practice(examples) {
  const items = distinctExamples(examples)
  const split = Math.max(0, items.length - Math.max(2, Math.floor(items.length / 3)))
  const early = items.slice(0, split),
    later = items.slice(split)
  const original = trials(early)
  const plain = induce(original),
    frame = requestFrame(early)
  if (frame) {
    const transform = (x) => {
      const body = unwrap(frame, x.q)
      return { ...x, q: body || x.q, framed: !!(body && x.confirmed) }
    }
    const teaching = trials(early.map(transform))
    const alternative = induce(teaching)
    const supported = (fit, set) =>
      scorePrograms(
        fit.programs,
        set.filter((t) => t.framed),
      ).hits
    // Choose on earlier material only. Even a good bare policy cannot rescue
    // a failed validation by switching back after seeing the answers.
    if (alternative.train.hits > plain.train.hits && supported(alternative, teaching) >= 3) {
      const validation = trials(later.map(transform))
      const checked = qualification(alternative, teaching, validation)
      if (supported(checked, teaching) < 3 || supported(checked, validation) < 2) checked.programs = []
      checked.programs = checked.programs.map((p) => (Array.isArray(p) ? { steps: p, frame } : { ...p, frame }))
      return checked
    }
  }
  return qualification(plain, original, trials(later))
}
