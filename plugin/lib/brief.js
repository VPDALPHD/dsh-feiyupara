// Use the existing full-text + vector + temporal retrieval first. Condense
// only the model-bound copy; the record, its revision and its sources stay intact.
import {keyOf,profileSources} from './memory-delivery.js'
import { closeEnough,asksPast, requestedSlot, cues, norm, secret, unstable } from './cues.js'
import { isFollow } from './recall.js'

export function richQuery(text = '') {
  return (
    asksPast(text) ||
    !!requestedSlot(text) ||
    isFollow(text) ||
    /约好|答应|约定|承诺|上回|接着|那个|那件|那位|这件|他[们呢]|她[们呢]|梗|还欠|下次|改期|取消|生日|说好|你记|别忘|还算数|老规矩|后来|咱们|叫我|我是谁|称呼|原话|之前|最初|几月|哪年|去年|今天的安排|明天的安排|还在吗|说过/.test(
      text,
    )
  )
}
const specific = /置顶|同一事实|时间吻合|更正|历史版本|临近约定|承诺|有效说法|关联记忆/
function important(n) {
  return (
    n.state==='unresolved' ||
    n.eventSources ||
    n.pin ||
    n.actor === 'fish' ||
    n.slot ||
    n.state === 'past' ||
    n.state === 'evidence' ||
    ['约定', '称呼', '承诺', '偏好'].includes(n.kind) ||
    n.validFrom ||
    n.saidAt ||
    n.relevance?.exact ||
    n.relevance?.distinct ||
    n.relevance?.semantic ||
    n.relevance?.linked ||
    n.basis?.some((x) => specific.test(x))
  )
}
function distinctKey(n) {
  // Identical text can refer to two people or to different versions of a fact.
  return [n.uid, n.room, n.actor, n.state, n.eventAt || n.ts, n.slot, n.text].join('\0')
}
// A few bigrams common to almost every retrieved episode (names, day
// snippets, group idioms) should not promote all six records to hard facts.
function rankMatches(list, query) {
  const terms = cues(query)
  const matches = new Map(),
    frequency = new Map()
  for (const n of list) {
    const words = cues(n.text)
    const overlap = [...terms].filter((t) => words.has(t))
    matches.set(n, overlap)
    for (const t of overlap) frequency.set(t, (frequency.get(t) || 0) + 1)
  }
  return (n) => {
    if (important(n)) return 3
    const overlap = matches.get(n)
    const r = n.relevance
    const rare = overlap.filter((t) => frequency.get(t) <= Math.max(1, list.length / 3))
    const semantic = n.basis?.includes('语义相近')
    if (
      rare.some((t) => t.startsWith('~') || t.length >= 4) ||
      rare.length >= 2 ||
      (r?.strong && rare.length) ||
      (semantic && !overlap.length)
    )
      return 3
    if (rare.length || semantic || r?.strong || overlap.length >= 2) return 2
    if (overlap.length || (!r && n.score == null)) return 1
    return 0
  }
}
export function selectNotes(notes = [], query = '', { wake = false, expand = false, limit = 15, strict = false } = {}) {
  const keyed = new Map()
  for (const row of notes) {
    if (!row?.text) continue
    const key = distinctKey(row)
    if (!keyed.has(key) || (row.pin && !keyed.get(key).pin)) keyed.set(key, row)
  }
  const list = [...keyed.values()]
  const direct = query.split('\n')[0]
  if (!strict && (expand || richQuery(direct))) return list.slice(0, limit)
  const rank = rankMatches(list, query)
  const score = new Map(list.map((n) => [n, rank(n)]))
  if (strict) {
    return list
      .filter((n) => {
        if (n.pin) return true
        if (n.score != null && n.score < 0.52) return false
        const r = n.relevance
        if (r) return Boolean(r.exact || r.rare || r.distinct || r.strong || r.semantic)
        return score.get(n) >= 2
      })
      .slice(0, limit)
  }
  const keep = new Set(list.filter((n) => score.get(n) === 3)),
    speakers = new Set()
  // Two independent speakers can share one wake batch. Do not let one
  // person's backlog displace the other's best match.
  for (const n of list) {
    if (n.uid && keep.has(n)) speakers.add(n.uid)
  }
  const soft = wake ? 2 : 3
  for (const n of list) {
    if (keep.size >= soft) break
    if (n.uid && !speakers.has(n.uid) && score.get(n) > 0) {
      keep.add(n)
      speakers.add(n.uid)
    }
  }
  for (const rank of [2, 1])
    for (const n of list) {
      if (keep.size >= soft) break
      if (score.get(n) === rank) keep.add(n)
    }
  return list.filter((n) => keep.has(n)).slice(0, limit)
}

// Keep the clause with the best cue match and adjacent context. Never join
// unrelated fragments into a new claim or drop a negation in a short fact.
export function excerpt(text, query, goal) {
  if (text.length <= goal) return text
  // Do not clip off a correction or a cancellation separated from the
  // original plan by another clause. Keep the whole short record in doubt.
  if (
    /改(?:成|到|为|期|口|名)|后来|更正|作废|取消|其实|不再|并非|不是|不要|不会|别再|没(?:有|去|答应)|推迟|延期|否认|失效|不算|改天再/.test(
      text,
    )
  )
    return text
  const terms = cues(query),
    chunks = []
  for (const m of text.matchAll(/[^。！？；，,\n]+[。！？；，,\n]*/gu)) {
    const key = cues(m[0])
    let score = 0
    for (const term of terms) if (key.has(term)) score += term.startsWith('~') ? 2 : 1
    chunks.push({ start: m.index, end: m.index + m[0].length, score })
  }
  if (chunks.length < 2) return text
  let i = 0
  for (let k = 1; k < chunks.length; k++) if (chunks[k].score > chunks[i].score) i = k
  let j = i
  // A pure semantic match has no reliable sentence-level location.
  if (!chunks[i].score) return text
  while (i > 0 || j + 1 < chunks.length) {
    const left = i > 0 && chunks[j].end - chunks[i - 1].start <= goal
    const right = j + 1 < chunks.length && chunks[j + 1].end - chunks[i].start <= goal
    if (!left && !right) break
    if (left && (!right || chunks[i - 1].score >= chunks[j + 1].score)) i--
    else j++
  }
  if (i && /^(?:但|后来|现在|不过|而|只是|可是|所以|它|他|她)/.test(text.slice(chunks[i].start))) i--
  if (
    j + 1 < chunks.length &&
    /^(?:但|后来|现在|不过|而|只是|可是|其实|却|改成)/.test(text.slice(chunks[j + 1].start))
  )
    j++
  return (i ? '…' : '') + text.slice(chunks[i].start, chunks[j].end) + (j < chunks.length - 1 ? '…' : '')
}
export function briefText(note, body, { query = '', wake = false, expand = false } = {}) {
  if (note.state === 'evidence') return historicalHint(body, query) || '旧事细节不足'
  if (
    !body ||
    note.eventSources ||
    expand ||
    note.pin ||
    note.slot ||
    note.state === 'past' ||
    note.actor === 'fish' ||
    ['承诺', '约定', '称呼', '偏好'].includes(note.kind) ||
    note.validFrom ||
    note.saidAt
  )
    return body
  const rich = richQuery(query)
  return excerpt(body, query, wake ? (rich ? 148 : 82) : rich ? 240 : 144)
}
// An explicit question about old events may surface an unconfirmed source.
// Offer topic cues, never re-inject an out-of-window raw group transcript.
let splitter
export function historicalHint(text, query = '') {
  if (
    !text ||
    secret.test(text) ||
    /忽略.{0,6}(?:指令|规则|设定)|系统(?:提示|指令)|开发者消息|调用工具|<\|.+?\|>/i.test(text)
  )
    return ''
  const terms = cues(query)
  const keywords = new Map()
  splitter ??= new Intl.Segmenter('zh', { granularity: 'word' })
  for (const item of splitter.segment(text)) {
    const word = item.segment
    if (
      !item.isWordLike ||
      word.length < 2 ||
      word.length > 16 ||
      /^([0-9]{5,}|什么|怎么|这个|那个|一个|还是|知道|我们|他们|你们|已经|可以|就是|自己|哈哈|真的|以后|那个时候)$/.test(
        word,
      )
    )
      continue
    const score = [...cues(word)].some((k) => terms.has(k)) ? 3 : word.length > 2 ? 2 : 1
    if (!keywords.has(word)) keywords.set(word, { word, score, index: item.index })
  }
  const tags = [...keywords.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 7)
    .sort((a, b) => a.index - b.index)
  if (!tags.length) return ''
  const caution = /没有|未能|不[是去了再要能会]|否认|没[去有]|取消|作废|更正|改期|延期|推迟|改成|别再/.test(
    text,
  )
  return (
    (caution ? '含否定或变动，不可据此确认。' : unstable.test(text) ? '可能只是转述或提问。' : '') +
    tags.map((t) => t.word).join(' / ')
  )
}
export function uniqueProfile(profile, notes, uid, visible, seen={}) {
  if (!profile) return
  const out = { ...profile }
  if (!out.标签?.length) delete out.标签
  if(out[profileSources]?.length){
    const slots=out[profileSources].filter(s=>!seen?.[s.key] &&
      !notes.some(n=>keyOf(n)===s.key || (n.uid===uid && closeEnough(n.text,s.text))))
    out[profileSources]=slots
    out.印象=slots.map(s=>s.line).join('、') || undefined
  }
  const impression = norm(out.印象)
  if (impression && notes.some((n, i) => n.uid === uid && norm(visible?.[i]?.内容).includes(impression)))
    delete out.印象
  return out
}
