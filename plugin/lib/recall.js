import {nameTerms,topicWeights} from './memory-signals.js'
import {currentPreferences} from './memory-preferences.js'
import {activeSteps,originalPlan} from './memory-threads.js'
import {modeFor,keyOf} from './memory-delivery.js'
import { unrefuted } from './memory-facts.js'
import { dreamParts, projectDreams } from './dream-store.js'
import { directMemories, rehearsedCue } from './dream-cues.js'
import { quiet } from './sleep.js'
import { presentNote } from './note-people.js'
import { createHash } from 'node:crypto'
import { sourceName } from './profiles.js'
import { periods } from './ledger.js'
import { clean, check } from './config.js'
import {
  day,
  cues,
  asksPast,
  pastValue,
  norm,
  requestedSlot,
  similarity,
  dateSpan,
  secret,
  words,
  polarity,
} from './cues.js'
import { hasLocal, signature, artSignature, cosine, maxInputs, unitVector } from './vectors.js'

import { access, sharedRoomsFor } from './memory-v2.js'
export { sharedRoomsFor }
const family = room=>room
const bound = (x) => Math.max(0, Math.min(1, x))
const quietWords =
  /^(?:嗯+|啊+|哈哈+|好[的吧]?|行吧?|在吗|你好|晚安|早上好|早安|哦+|收到|知道了|拜拜|谢谢|好的呀|再见|没有|没事|随便|ok|点头|图片|表情|拍了拍你|叫了你一声|[0-9]+)$/i
export const isFollow = (q) =>
  norm(q).length <= 28 &&
  !quietWords.test(norm(q)) &&
  /^(那|这|还|再|然后|后来|以前|当时|之前|之后|现在|结果|所以|为啥|为什么|呢|在哪|放哪|放在|哪|几时|何时|多[久少]|怎么|什么|他|她|它|对了|是不是|还有|上次|刚刚|接着|说说|记得|你说|你还记得|再讲)/.test(
    q.trim(),
  )
export function queryFor(q, history, uid, quote = '', now = Date.now()) {
  const s = clean(q, 600)
  const out = [s]
  if (quote && !secret.test(quote)) out.push(clean(quote, 145))
  if (isFollow(s) && uid) {
    let added = 0
    for (const x of history.slice(-12).reverse()) {
      if (x.ts && now - x.ts > 2 * 3600000) break
      if (x.mine || x.uid !== uid || x.other || x.all || secret.test(x.text) || quietWords.test(norm(x.text)))
        continue
      if (!out.includes(x.text)) out.push(clean(x.text, 100))
      if (++added === 2 || out.join(' ').length > 360) break
    }
  }
  return out.join('\n').slice(0, 600)
}
export function candidates(db, room, uid, q) {
  // Keep cold, distinctive memories reachable without scanning the whole archive on every message.
  const {sql:scope,args}=access(db,room,uid||'')
  const rows = db.all(
    'SELECT n.* FROM notes n WHERE ' + scope + ' ORDER BY n.pin DESC,n.confirmedAt DESC,n.id DESC LIMIT 1600',
    ...args,
  )
  const terms = [...cues(q)].slice(0, 160)
  if (rows.length >= 1600 && terms.length) {
    const extra = db.all(
      `SELECT n.* FROM memory_cues t JOIN notes n ON t.noteId=n.id WHERE t.term IN (SELECT value FROM json_each(?)) AND ` +
        scope +
        ' GROUP BY n.id ORDER BY count(*) DESC,n.confirmedAt DESC LIMIT 400',
      JSON.stringify(terms),
      ...args,
    )
    const seen = new Set(rows.map((r) => r.id))
    for (const r of extra) if (!seen.has(r.id)) rows.push(r)
  }
  const seen = new Set(rows.map((n) => n.id))
  let more = rows
  for (let i = 0; i < 8; i++) {
    const next = [
      ...new Set(more.filter((n) => n.replacedBy && !seen.has(n.replacedBy)).map((n) => n.replacedBy)),
    ]
    if (!next.length) break
    more = db.all(
      'SELECT n.* FROM notes n WHERE n.id IN (SELECT value FROM json_each(?)) AND ' + scope,
      JSON.stringify(next),
      ...args,
    )
    for (const r of more) {
      rows.push(r)
      seen.add(r.id)
    }
  }
  const meta=new Map(db.all('SELECT * FROM memory_items WHERE id IN (SELECT value FROM json_each(?))',JSON.stringify(rows.map(r=>r.id))).map(x=>[x.id,x]))
  return rows.filter(n=>!secret.test(n.text)||n.origin?.startsWith('导入')).map(n=>Object.assign(n,meta.get(n.id)))
}
function experience(db, room, uid, now) {
  const times = db.all(
    `SELECT cast(ts/86400000 AS INTEGER) d,count(DISTINCT cast(ts/60000 AS INTEGER)) minutes FROM chat
    WHERE NOT EXISTS (SELECT 1 FROM dialogue d WHERE d.id=chat.id AND json_extract(d.data,'$.noLearn')=1) AND room GLOB ? AND uid=? AND mine=0 AND reason NOT IN ('工作','管理','观察') AND ts BETWEEN ? AND ? GROUP BY d ORDER BY d DESC`,
    family(room, uid),
    uid,
    now - day * 90,
    now,
  )
  let elapsed = 0
  const total = Array(91).fill(0)
  const today = Math.floor(now / day)
  for (const x of times) total[today - x.d] = Math.sqrt(x.minutes / 32)
  for (let i = 0; i < total.length; i++) {
    elapsed += total[i]
    total[i] = elapsed
  }
  return (since) => {
    const days = Math.max(0, (now - since) / day)
    const active = total[Math.min(90, Math.floor(days))] * Math.min(1, days) + Math.max(0, days - 90) * 0.5
    return days * 0.65 + active * 0.35
  }
}
import { memoryDays, retention } from './memory-decay.js'
export { memoryDays, retention }
const labels = {
  pin: '置顶',
  bm: '原词',
  cue: '关联线索',
  time: '时间吻合',
  vector: '语义相近',
  slot: '同一事实',
  corrected: '已沿旧说法找到更正',
  past: '历史版本',
  plan: '临近约定',
  promise: '肥鱼自己的承诺',
  valid: '该时段的有效说法',
  link: '同一事物的关联记忆',
}
const dateMatch = (t, span) => span && t >= span[0] && t < span[1]
function entities(n) {
  const result = new Set(n.keywords.split(/\s+/).filter((x) => x.length >= 3 && !secret.test(x)))
  for (const m of n.text.matchAll(
    /(?:取名为?|起名叫?|名字叫|昵称是|外号是|叫做?|名为|称作|名字是|名叫)[「“《]?([a-zA-Z0-9_\u4e00-\u9fa5]{2,14})/gu,
  )) {
    const key = m[1].split(/(?:的时候|以后|之后|以前|喜欢|因为|但是|其实|现在|经常|特别|很爱)/)[0]
    if (
      key.length >= 2 &&
      !/^(?:我|你|他|她|大家|朋友|什么|这个|那个|一下|可以|我的)/.test(key) &&
      !secret.test(key)
    )
      result.add(key)
  }
  return [...result].slice(0, 5)
}
// One additional hop across literal names from original statements. The second fact
// has to belong to the same speaker and scope. Never infer an unseen relation.
function associate(docs, question, now) {
  if (/(?:叫什么|叫什么名字|名字是什么|昵称是什么|谁命名)/.test(question)) return
  if (!/[?？]|多少|哪里|哪儿|哪个|谁|怎样|什么|怎么|还记|上次|记得|发生|最近|后来|那次|有没有/.test(question))
    return
  const seeds = docs
    .filter(
      (d) => d.n.uid && d.n.actor === 'human' && d.n.state === 'active' && !d.outOfTime && d.match >= 0.48,
    )
    .sort((a, b) => b.match - a.match)
    .slice(0, 3)
  let budget = 2
  for (const seed of seeds) {
    for (const key of entities(seed.n)) {
      if (question.includes(key) || budget <= 0) continue
      const related = docs.filter(
        (d) =>
          d !== seed &&
          !d.outOfTime &&
          d.n.state === 'active' &&
          d.n.room === seed.n.room &&
          d.n.uid === seed.n.uid &&
          d.n.actor === seed.n.actor &&
          d.n.text.includes(key),
      )
      if (related.length > 8) continue
      const ranked = related.sort(
        (a, b) => b.match - a.match || Math.abs(now - a.n.ts) - Math.abs(now - b.n.ts),
      )
      for (const target of ranked.slice(0, budget)) {
        if (target.s.link || target.match >= 0.8) continue
        target.s.link = 0.76
        target.entity = key
        target.match = Math.max(target.match, 0.54 + 0.16 * Math.min(1, seed.match))
        budget--
      }
    }
  }
}
function scoreRows(db, rows, q, now, age, vectors, { strict = false, weightOf, seenMemory, mode, rehearsed } = {}) {
  const direct = q.split('\n')[0],
    past = pastValue(direct),
    requested = requestedSlot(q)
  const span = dateSpan(direct, now)
  const asOf = span && requested && !/说过|说了|告诉|提过|讲过/.test(direct)
  const spans = asOf
    ? periods(
        db,
        rows.filter((n) => n.slot === requested),
      )
    : []
  const terms = cues(q),
    first = cues(direct)
  const directKey=norm(direct), directLower=direct.toLowerCase()
  const docs = rows.map((n) => ({
    n,
    terms: cues(n.text + ' ' + n.keywords + ' ' + n.slot),
    tf: new Map(),
    len: 0,
    s: {},
  }))
  const freq = new Map()
  let sumLength = 0
  for (const d of docs) {
    for (const t of d.terms) if (terms.has(t)) freq.set(t, 1 + (freq.get(t) || 0))
    const contents = words(d.n.text + ' ' + d.n.keywords)
    for (const t of contents) if (terms.has(t)) d.tf.set(t, 1 + (d.tf.get(t) || 0))
    d.len = contents.length
    sumLength += d.len
  }
  const avg = sumLength / Math.max(1, docs.length) || 1
  // Compare with the user's other memories. A single sharply separated hit is more
  // useful than the same cosine in a cluster of near-ties about unrelated topics.
  const sims = vectors ? [...vectors.values()].sort((a, b) => b - a) : []
  let distinctive = false
  if (sims.length >= 12) {
    const background = sims.slice(1)
    const mean = background.reduce((s, v) => s + v, 0) / background.length
    const sigma = Math.sqrt(background.reduce((s, v) => s + (v - mean) ** 2, 0) / background.length)
    distinctive =
      sims[0] >= 0.46 &&
      sims[0] - sims[1] >= Math.max(0.07, sigma) &&
      sims[0] - mean > Math.max(0.12, 2.35 * sigma)
  }
  const prefersPositive = /喜欢|爱[吃喝]|最爱|偏爱/.test(direct) && !polarity(direct)
  const byId = new Map(docs.map((d) => [d.n.id, d]))
  const lineage = (n) => JSON.stringify([family(n.room, n.uid), n.uid, n.actor, n.slot])
  const current = new Map(
    docs.filter((d) => d.n.slot && d.n.state === 'active').map((d) => [lineage(d.n), d]),
  )
  const occurred =
    /(?:哪天|做[了过]|干[了过]|哪些|发生|去了|约|要去|见面|那天|当天|干了什么|考试|复诊|什么事|去哪|怎么过)/.test(
      direct,
    )
  const said = /(?:说过|告诉|提过|说了|聊过|讲的|说的)/.test(direct)
  const spoken = new Map()
  if (span && said && rows.length) {
    const evidence = db.all(
      'SELECT noteId,max(ts) as ts FROM memory_sources WHERE noteId IN (SELECT value FROM json_each(?)) AND ts>=? AND ts<? GROUP BY noteId',
      JSON.stringify(rows.map((n) => n.id)),
      span[0],
      span[1],
    )
    for (const e of evidence) spoken.set(e.noteId, e.ts)
  }
  const weak = quietWords.test(norm(direct)) && !q.includes('\n')
  const asks = asksPast(direct)
  const pending = /约|答应|承诺|计划|接下来|明天|到时候|说好|下次|别忘/.test(direct)
  const questionAboutFish =
    /^(?:小鱼[，, ]*)?你(?:自己|平时|会|也|到底|最|是|现在|还|曾经|有)?(?:喜欢|爱|讨厌|住|吃|想|叫什么|在干嘛|去过|觉得)/.test(
      direct.trim(),
    ) && !/我|咱/.test(direct)
  const lookingBack =
    asks || /我|咱|家里|那次|什么|哪[里儿个些]|怎么|后来|还在|[放藏丢]哪/.test(direct) || q.includes('\n')
  const asksMe = /你.{0,10}(?:答应|承诺|说好|要陪|约定|保证)/.test(direct)
  for (const d of docs) {
    const { n, s } = d
    d.next = byId.get(n.replacedBy)
    let raw = 0,
      support = 0
    const hits = []
    if (!weak)
      for (const [t, df] of freq) {
        if (!d.terms.has(t)) continue
        const weight = (first.has(t) ? 1 : 0.74) * weightOf(t)
        if (!weight) continue
        const tf = d.tf.get(t) || 0
        if (tf)
          raw +=
            (weight * Math.log(1 + (docs.length - df + 0.5) / (df + 0.5)) * tf * 2.2) /
            (tf + 1.2 * (0.25 + (0.75 * d.len) / avg))
        support += (weight * (t.startsWith('~') ? 1.34 : 1)) / Math.sqrt(df)
        if (!t.startsWith('~')) { if(weight>=.5) hits.push(t) }
        else if (df === 1 && (first.has(t) || isFollow(direct))) d.rareMeaning = true
      }
    const exact = !!(norm(n.text).length >= 3 && norm(q).includes(norm(n.text)))
    // Count matched character positions once, even for overlapping bigrams.
    const positions=new Set()
    for(const t of hits){
      const offset=directLower.indexOf(t)
      if(offset>=0)for(let i=0;i<t.length;i++)positions.add(offset+i)
    }
    const breadth=positions.size
    const long=directKey.length>32
    const isolated=mode==='natural' && !exact && !d.rareMeaning &&
      ((long && breadth<Math.min(6,Math.max(4,Math.ceil(directKey.length/12)))) || (breadth<3 && directKey.length>14 && hits.every(t=>t.length<=2)))
    if(isolated){raw=0;support=0;hits.length=0}
    s.bm = exact ? 1 : 1 - Math.exp(-raw * 0.78)
    s.cue = 1 - Math.exp(-support * 0.83)
    if (!['调侃','转述','待核实'].includes(n.nature) && requested && (n.slot === requested || (!n.slot && requestedSlot(n.text) === requested)))
      s.slot = n.slot ? 1 : 0.72
    if(norm(direct).length>=2 && norm(n.text).includes(norm(direct)) && support>0)s.cue=1
    // A lone common bigram can have high BM25 in a small set of eligible notes.
    if(!exact && support<.55 && hits.length<2) s.bm=Math.min(.32,s.bm)
    if(!isolated && breadth>=3 && hits.length>=2 && !n.anchor)
      s.cue = 1 - Math.exp(-support * (0.83 + Math.min(.5,breadth*.12)))
    if (n.pin) s.pin = 1
    const vec = vectors?.get(n.id) || 0
    if (!weak && !/^\[/.test(direct) && !questionAboutFish) {
      if (vec >= 0.57) s.vector = bound((vec - 0.48) / 0.39)
      if (distinctive && vec === sims[0] && (lookingBack || vec > 0.62))
        s.vector = Math.max(s.vector || 0, 0.64 + bound((vec - 0.46) / 0.33) * 0.3)
    }
    if (asOf && n.slot === requested) {
      const found = spans.findLast(
        (s) => s.id === n.id && s.confirmedAt < span[1] && (!s.until || s.until > span[0]),
      )
      if (found) {
        n.validFrom = found.confirmedAt
        n.validUntil = found.until
        s.valid = 1
        s.time = 1
      } else d.outOfTime = true
    } else if (span) {
      if (said && spoken.has(n.id)) n.saidAt = spoken.get(n.id)
      const date = said ? n.saidAt || n.ts : n.eventAt || n.ts
      if (dateMatch(date, span)) s.time = 1
      else if ((n.eventAt && occurred) || said) d.outOfTime = true
    }
    if (pending && ['约定', '承诺'].includes(n.kind) && n.eventAt >= now - day && n.eventAt < now + day * 7)
      s.plan = 0.87
    if (n.actor === 'fish' && n.category!=='自我记忆' && asksMe) s.promise = 1
    d.hits = hits.slice(0, 4)
    d.match = Math.max(s.bm, s.cue, s.slot || 0, s.plan || 0, s.promise || 0, s.vector || 0)
    d.explicit = exact || s.slot === 1 || s.cue > 0.78 || s.vector > 0.79 || s.promise === 1
    if (s.time && (said || occurred || !terms.size || d.match > 0.28)) d.match = Math.max(d.match, 0.66)
    if (n.state === 'past' && (past || s.time)) {
      s.past = 1
      d.match += 0.13
    }
  }
  // A search for an obsolete name or city must reach the current one, even without lexical overlap.
  for (const d of docs)
    if (d.n.state === 'past' && d.match >= 0.39) {
      const active = current.get(lineage(d.n)) || d.next
      if (active?.n.state === 'active') {
        active.match = Math.max(active.match, d.match * 0.96)
        active.s.corrected = 1
        active.explicit = true
      }
    }
  associate(docs, direct, now)
  // Apply after association. A rehearsed cue must never seed another hop.
  const reviewed = rehearsed && byId.get(rehearsed.id)
  if (reviewed && !reviewed.outOfTime) {
    reviewed.s.rehearsal = 1
    reviewed.match = Math.max(1, reviewed.match)
    reviewed.explicit = true
  }
  const eligible = docs.filter((d) => {
    if (d.n.state === 'past' && !past && !d.s.time) return false
    if (questionAboutFish && d.n.uid && d.n.actor === 'human') return false
    if (d.n.pin && !d.outOfTime) return true
    if (d.outOfTime || (weak && !d.s.plan)) return false
    if (d.n.actor === 'fish' && d.n.category!=='自我记忆' && !pending && !d.s.time && !d.explicit) return false
    if (d.n.state === 'past' && !d.next && !current.has(lineage(d.n))) return false
    if (requested && d.n.slot && d.n.slot !== requested && !d.s.time && !d.s.corrected && !d.explicit)
      return false
    if (
      !d.explicit &&
      !d.s.time &&
      !d.s.plan &&
      !d.s.corrected &&
      !d.s.link &&
      !d.s.slot &&
      d.s.cue < 0.35 &&
      (d.s.vector || 0) < 0.48 &&
      d.hits.length < 2
    )
      return false
    return d.match >= (d.hits.length || d.s.cue >= 0.39 ? 0.39 : 0.49)
  })
  // Rank fusion prevents abundant weak keyword hits from overwhelming time and semantic evidence.
  for (const d of eligible) d.fusion = 0
  for (const key of [
    'bm',
    'cue',
    'time',
    'vector',
    'slot',
    'plan',
    'corrected',
    'promise',
    'past',
    'valid',
    'link',
    'rehearsal',
  ]) {
    const channel = eligible
      .filter((d) => d.s[key] > 0)
      .sort((a, b) => b.s[key] - a.s[key] || b.n.confirmedAt - a.n.confirmedAt)
    channel.forEach((d, i) => {
      d.fusion += (d.s[key] * 6) / (6 + i)
    })
  }
  for (const d of eligible) {
    const { n } = d
    const baseDays = n.dreamBaseDays ?? memoryDays(n)
    const living = retention(n, age(n.confirmedAt || n.ts), baseDays)
    const repeat = !asks && !d.explicit && !d.s.time && n.usedAt && n.usedAt<=now && now - n.usedAt < 600000
    const reliability =
      ['转述','待核实','调侃','来源缺失'].includes(n.nature)?0.66:n.origin === '手记' || n.pin ? 1 : n.confirmations > 1 ? 0.97 : n.confirmations ? 0.88 : 0.76
    const transient = baseDays <= 4 && !n.pin
    const floor = transient && !asks && !d.s.time && !d.s.plan ? 0.12 : 0.63
    const freshness = (asks||requested) && n.category==='人物事实'?1:floor + (1 - floor) * living
    const timePenalty = span && !d.s.time && !d.s.corrected ? 0.3 : 0
    const opposite =
      prefersPositive &&
      n.kind === '偏好' &&
      polarity(n.text) &&
      !d.hits.some((t) => !['喜欢', '喝奶', '爱喝', '爱吃'].includes(t) && direct.includes(t))
    const penalty =
      (opposite ? 0.22 : 0) +
      (repeat ? 0.22 : 0) +
      (mode==='natural' && seenMemory[keyOf(n)]==='profile' && !d.explicit &&
       !d.s.time && !d.s.corrected && d.hits.length<2 ? .32 : 0) +
      (n.state === 'active' && past && d.s.corrected ? 0.17 : 0) +
      timePenalty
    d.score =
      (n.pin ? 2 : 0) +
      (0.59 * d.match + 0.32 * Math.min(1, d.fusion / 2) + 0.09 * n.importance) * freshness * reliability +
      (d.s.time ? 0.24 : 0) +
      (d.s.past ? 0.22 : 0) -
      penalty
    if (d.s.link) d.score += 0.07
    if (d.s.valid) d.score += 0.31
    d.strength = Math.round(living * 100)
    d.basis = Object.keys(labels)
      .filter((k) => d.s[k] > 0.11)
      .map((k) => (k === 'bm' && d.hits.length ? '原词「' + d.hits.slice(0, 2).join('、') + '」' : labels[k]))
    if(n.anchor && d.hits.length)d.basis.push('来源匹配「'+n.anchor+'」')
    if(d.s.rehearsal)d.basis.push('夜间复习原词')
    if (d.s.link && d.entity) d.basis.push('关联词「' + d.entity + '」')
    if (repeat) d.basis.push('近期用过，降低优先级')
    if (!n.pin && living < 0.24) d.basis.push('久远记忆，注意核实')
  }
  return eligible
    .filter((d) =>
      strict
        ? d.n.pin || d.explicit || d.score >= 0.52
        : d.n.pin || d.explicit || (d.rareMeaning && d.score > 0.21) || d.score >= 0.31,
    )
    .sort((a, b) => b.score - a.score || b.n.confirmedAt - a.n.confirmedAt)
}
function diversify(docs, limit) {
  const out = []
  const pool = docs.slice(0, 90)
  while (out.length < limit && pool.length) {
    let index = -1,
      max = -Infinity
    for (const [i, d] of pool.entries()) {
      const overlap = out.reduce((m, x) => Math.max(m, similarity(d.n.text, x.text)), 0)
      if (overlap > 0.8 && !d.n.pin && !d.n.slot) continue
      const score = d.score - (d.n.pin ? 0 : 0.22 * overlap)
      if (score > max) {
        index = i
        max = score
      }
    }
    if (index === -1) break
    const d = pool.splice(index, 1)[0]
    const row={ ...d.n, strength: d.strength, basis: d.basis, score: Math.round(d.score * 100) / 100 }
    // Internal selection hints only. Do not put scores into the model context or its saved record.
    Object.defineProperty(row,'relevance',{value:{
      exact:d.s.bm===1, rare:!!d.rareMeaning, distinct:!!d.rareMeaning || d.s.vector>=0.79,
      semantic:d.s.vector>=0.48, linked:!!d.s.link, strong:d.s.cue>0.78 || d.hits.length>=3,
    }})
    out.push(row)
  }
  return out
}
function historyEvidence(db, room, uid, q, left, now) {
  if (!uid || !left || !asksPast(q.split('\n')[0])) return []
  const span = dateSpan(q.split('\n')[0], now)
  const terms = cues(q),
    old = db.all(
      `SELECT c.id,c.text,c.ts,c.room FROM chat c LEFT JOIN dialogue d ON d.id=c.id
    WHERE c.room GLOB ? AND (c.room<>? OR c.id>?) AND c.uid=? AND c.mine=0 AND c.ts<? AND c.reason NOT IN ('观察','工作','管理')
      AND coalesce(json_extract(d.data,'$.noLearn'),0)=0 AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0
      AND coalesce(json_extract(d.data,'$.replyRemoved'),0)=0
      AND NOT EXISTS(SELECT 1 FROM memory_sources s WHERE s.room=c.room AND s.mid=c.mid)
      AND (?=0 OR (c.ts>=? AND c.ts<?)) ORDER BY c.id DESC LIMIT 650`,
      family(room, uid),
      room,
      db.contextStart(room),
      uid,
      now - db.config.idle * 60000,
      span ? 1 : 0,
      span?.[0] || 0,
      span?.[1] || 0,
    )
  return old
    .filter((x) => (x.room===room || (db.canRead(x.room) && x.id>db.contextStart(x.room))) && x.text.length <= 240 && !secret.test(x.text) && !/^\[|^\//.test(x.text))
    .map((x) => {
      const matches = [...cues(x.text)].filter((t) => terms.has(t))
      return {
        text: x.text,
        ts: x.ts,
        kind: '过往原话',
        uid,
        room: x.room,
        pin: 0,
        seq: x.id,
        state: 'evidence',
        score: matches.length,
        basis: ['同一人曾提到，未确认为当前事实'],
      }
    })
    .filter((x) => x.score > 0 || (span && !terms.size))
    .sort((a, b) => b.score - a.score || b.ts - a.ts)
    .slice(0, Math.min(2, left))
}
export function recall(
  db,
  room,
  uid,
  q,
  { now = Date.now(), vectors, limit = db.config.recall, raw = true, strict = false, seenMemory={},mode=modeFor(q),resume=false,diagnostics } = {},
) {
  if (!db.canRead(room) || !db.config.memory || db.config.blocked.includes(uid)) return []
  const event=directMemories(db,room,uid,q,now,limit)
  if(event)return event
  const visible = candidates(db, room, uid, q).filter(n => !db.config.blocked.includes(n.uid))
  const question=q.split('\n',1)[0]
  const data = pastValue(question) || dateSpan(question,now) ? visible : currentPreferences(visible)
  const namesInRoom=nameTerms(db,room)
  const weightOf=topicWeights(db,room,q,namesInRoom)
  const linked = new Set(db.all('SELECT DISTINCT noteId FROM note_people WHERE noteId IN (SELECT value FROM json_each(?))',
    JSON.stringify(data.map(n=>n.id))).map(r=>r.noteId))
  for (const n of data) {
    if (linked.has(n.id)) {
      const view = presentNote(db,n,room)
      n.text = view.resolvedText
      n.participants = view.participants
    }
  }
  // A short summary may omit the word the user remembers. Only match against authorised
  // same-room sources and superseded wording, never append source messages to the prompt.
  const querySize=norm(q.split('\n')[0]).length
  const anchors=[...cues(q.split('\n')[0])].filter(t=>!t.startsWith('~') && t.length>=2 && !secret.test(t) &&
    !/^(?:主人|今天|明天|昨天|早上|喜欢|知道|什么|事情|还记得|以前|自己|那个|记得|说过|我们|你们|他们)$/.test(t)).filter(t=>weightOf(t)>=.55).slice(0,64)
  if(anchors.length){
    const ids=JSON.stringify(data.filter(n=>n.room===room && !n.origin?.startsWith('导入')).map(n=>n.id))
    const byId=new Map(data.map(n=>[n.id,n]))
    const sources=db.all(`SELECT s.noteId item,c.text FROM memory_sources s JOIN chat c ON c.id=s.seq AND c.mid=s.mid AND c.room=s.room
      LEFT JOIN dialogue d ON d.id=c.id WHERE s.noteId IN (SELECT value FROM json_each(?)) AND s.room=?
      AND c.uid NOT IN (SELECT value FROM json_each(?)) AND c.reason NOT IN ('管理','工作','观察','睡眠')
      AND coalesce(json_extract(d.data,'$.replyRemoved'),0)=0
      AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0 AND coalesce(json_extract(d.data,'$.noLearn'),0)=0
      UNION ALL SELECT e.src,n.text FROM memory_edges e JOIN notes n ON n.id=e.dst
      WHERE e.src IN (SELECT value FROM json_each(?)) AND n.room=? AND e.relation='纠正' AND n.state IN ('active','past')
      AND n.uid NOT IN (SELECT value FROM json_each(?)) AND NOT EXISTS(SELECT 1 FROM note_people p WHERE p.noteId=n.id AND p.uid IN (SELECT value FROM json_each(?)))`,
      ids,room,JSON.stringify(db.config.blocked),ids,room,JSON.stringify(db.config.blocked),JSON.stringify(db.config.blocked))
    for(const {item,text} of sources){
      const n=byId.get(item)
      if(!text || secret.test(text))continue
      const existing=(n.text+' '+n.keywords+' '+n.slot).toLowerCase()
      const body=text.toLowerCase()
      const found=anchors.filter(t=>body.includes(t)&&!existing.includes(t))
      // A single source-only bigram in a long message cannot carry the query.
      // A short direct lookup, coherent phrase or independent evidence can.
      if(!found.length)continue
      if(mode==='natural' && querySize>4 && !(vectors?.get(item)>=.67) &&
         found.length<(querySize>32?3:2) && found.every(t=>t.length<4))continue
      n.keywords+=' '+found.join(' ')
      n.anchor ||= found[0]
    }
  }
  const receipts=new Set(db.all('SELECT DISTINCT item FROM memory_receipts WHERE item IN (SELECT value FROM json_each(?))',JSON.stringify(data.map(n=>n.id))).map(r=>r.item))
  for(const n of data)if(receipts.has(n.id)){n.nature='已承认误会';n.kind='更正'}
  const subject=originalPlan(q)
  const projected = projectDreams(db, room, data, q, vectors)
  const safe=projected.filter(n=>!n.origin?.startsWith('导入') || n.pin || n.part)
  // Resolve a deliberate follow-up before ordinary session deduplication.
  // A plan the model already saw can be required to verify the new outcome.
  const rehearsed=rehearsedCue(db,room,uid,q,now,safe,weightOf,namesInRoom)
  if((rehearsed || subject) && mode==='natural')mode='explicit'
  const unseen=safe.filter(n=>mode!=='natural'||!seenMemory[keyOf(n)]||seenMemory[keyOf(n)]==='profile')
  const {rows:eligible,restored}=activeSteps(db,unseen,mode,resume,subject?{room,uid,subject}:null)
  const ranked=scoreRows(db,eligible,q,now,experience(db,room,uid,now),vectors,{strict:strict&&mode==='natural',weightOf,seenMemory,mode,rehearsed})
  const hits=diversify(ranked,limit)
  if(rehearsed?.detail){
    const hit=hits.find(n=>n.id===rehearsed.id)
    if(hit){
      hit.text+='（当时记录「'+rehearsed.detail+'」）'
      hit.rehearsedSource=rehearsed.source
    }
  }
  if(resume && restored && !hits.length && limit>0 && /继续|接着|进展|然后|怎么样了|接下来/.test(q))hits.push({...restored,basis:['压缩后续接']})
  if(mode==='deep' && hits.length){
    const head=hits[0]
    const linked=db.all(`SELECT CASE WHEN src=? THEN dst ELSE src END id,relation FROM memory_edges WHERE src=? OR dst=?`,head.id,head.id,head.id)
    for(const {id,relation} of linked){
      if(hits.length>=limit)break
      const n=eligible.find(x=>x.id===id)
      if(n && !hits.some(h=>h.id===id))hits.push({...n,basis:['关联回顾',relation]})
    }
    for(const n of hits)n.provenance=db.all('SELECT speaker,ts,source FROM memory_evidence WHERE item=? AND revision=? ORDER BY ts DESC LIMIT 3',n.id,n.revision)
  }
  if(raw && !strict && mode!=='natural')hits.push(...historyEvidence(db,room,uid,q,limit-hits.length,now))
  if(diagnostics)for(const n of safe){
    if(!hits.some(h=>h.id===n.id))diagnostics.push({id:n.id,reason:!eligible.includes(n)?(seenMemory[keyOf(n)]?'本轮已见':'旧节点或已结束'):ranked.some(x=>x.n.id===n.id)?'名额或内容重复':'匹配不足或已过时'})
  }
  for(const n of hits)n.memoryMode=mode
  const names = new Map()
  for (const h of hits) {
    if(['转述','待核实','调侃','来源缺失'].includes(h.nature)) h.kind=h.nature+'·未证实'
    if(h.room!==room && h.uid) { h.nick=db.one('SELECT nick FROM people WHERE room=? AND uid=?',room,h.uid)?.nick||h.uid }
    if (!h.room || h.room === 'public') continue
    if (!names.has(h.room)) names.set(h.room, sourceName(db, h.room).replace(/\b\d{4,15}\b/g, ''))
    if (h.uid && !h.nick && h.room.includes(':g:')) {
      h.nick = db.one('SELECT nick FROM people WHERE room=? AND uid=?', room, h.uid)?.nick ||
        db.one('SELECT nick FROM people WHERE room=? AND uid=?', h.room, h.uid)?.nick ||
        db.one("SELECT nick FROM chat WHERE room=? AND uid=? AND mine=0 ORDER BY id DESC LIMIT 1", h.room, h.uid)?.nick
    }
    h.fromRoom = names.get(h.room).replace(/ · $/, '') + (h.room === room ? '（本会话）' : '')
  }
  return hits
}
export function markRecall(db, hits) {
  for (const n of hits)
    if (n.id)
      db.run(
        'UPDATE notes SET exposures=exposures+1,usedAt=? WHERE id=? AND revision=?',
        Date.now(),
        n.id,
        n.revision,
      )
}
export function noteRefs(notes) {
  return notes.map((n) => ({
    id: n.id,
    seq: n.seq,
    fromRoom: n.fromRoom,
    revision: n.revision,
    basis: n.basis,
    ...(n.eventSources && {eventSources:n.eventSources}),
    strength: n.strength,
    state: n.state,
  }))
}
function mayRecallWatch(db, room, uid) {
  const c = db.config
  return c.memory && uid && uid === c.owner && /^\d+:p:\d+$/.test(room) &&
    room.endsWith(':p:' + uid) && db.canRead(room) && !c.blocked.includes(uid) &&
    (c.videoMemory || c.dyVideoMemory)
}

const watchLine = (s, n) => secret.test(s || '') ? '' : clean(s, n).replace(/\s+/g, ' ')
function watchRows(db, key, id) {
  const c = db.config
  if (!c.memory || !c.owner || c.blocked.includes(c.owner) || !(c.videoMemory || c.dyVideoMemory)) return []
  const result = []
  for (const site of ['bili', 'douyin']) {
    if (!(site === 'bili' ? c.videoMemory : c.dyVideoMemory)) continue
    const rows = db.all(`SELECT w.id,w.ts,w.title,w.author,w.summary,c.ts posted,c.name,c.original,c.body,
      v.revision,v.data FROM watches w
      LEFT JOIN ${site}_comments c ON c.watch=w.id AND c.state='sent'
      LEFT JOIN watch_vectors v ON v.watch=w.id AND v.signature=?
      WHERE w.source='漫游' AND w.site=?${id ? ' AND w.id=?' : ''}`, key, site, ...(id ? [id] : []))
    for (const r of rows) {
      const title = watchLine(r.title, 90), author = watchLine(r.author, 36)
      const summary = watchLine(r.summary, 180)
      const target = r.original ? watchLine(r.name, 32) + '「' + watchLine(r.original, 90) + '」' : ''
      const body = watchLine(r.body, 180)
      const text = [title, body, target, author, summary].filter(Boolean).join(' ')
      if (!text || secret.test(text)) continue
      const revision = createHash('sha256').update(JSON.stringify([r.id, site, text])).digest('hex')
      result.push({ id: 'watch:' + r.id, watch: r.id, uid: c.owner, site, ts: r.ts, posted: r.posted,
        title, author, summary, body, target, text, revision, data: revision === r.revision ? r.data : null })
    }
  }
  return result
}

function watchIntent(q) {
  const direct = q.split('\n')[0]
  const platform = s => {
    const b = /b\s*站|哔哩|bilibili/i.test(s), d = /抖音|douyin/i.test(s)
    return b && d ? 'both' : b ? 'bili' : d ? 'douyin' : ''
  }
  const site = platform(direct) || platform(q)
  const comment = /评论|楼中楼|留了?言|发了?啥评|回了?谁|回了?啥|怎么回的|回复[了过]?谁|回过谁|评了什么|评了啥|怎么评|发过什么评|给谁回/.test(direct) ||
    (!/刷|看/.test(direct) && /评论|楼中楼/.test(q))
  const explicit = !!site || comment || /视频|漫游|刷(?:了|到|过|啥|的|什么)|看了?啥|看了什么|在看|见闻|有什么好玩|新鲜事|最近干嘛/.test(q)
  const span = dateSpan(direct) || dateSpan(q)
  const recent = span ? 0 : /刚才|刚刚/.test(direct) ? Date.now() - 3600000 : /前几天|这几天|最近几天/.test(direct) ? Date.now() - 7 * day : 0
  const terms = [...cues(q.replace(/b\s*站|哔哩哔哩|bilibili|抖音|douyin|视频|漫游|评论|楼中楼|见闻|刷[了到过]?|看[了到过]?|发[了过]?|回了谁|聊聊|下面|什么样|有啥|有什么|讲讲|最近干嘛|还记得|怎么|说了|的啥|好看的|最近|今天|昨天|前天|刚刚|刚才|什么|啥|好玩|有趣|回复|分享|推荐|新鲜事/gi, ' '))].filter(t => !/^(有点|有些|一点|几个|一条|一部|一下|那个|好像|东西|好看|好笑|好奇|最近|什么|刚刚|下面|过谁|了谁|你在|你有|谁的|发过|说了|[你我他她它的了在吗呢呀啊].|.[你我他她它的了吗呢呀啊])$/.test(t))
  return { site, comment, explicit, span, recent, terms }
}

function watchCandidates(db, q, key = '', intent = watchIntent(q)) {
  const { site, comment, span, recent, terms } = intent
  return watchRows(db, key).filter(w => {
    if (site && site !== 'both' && w.site !== site) return false
    if (comment && !w.body) return false
    w.time = comment ? w.posted : w.ts
    if (w.time < recent || (span && (w.time < span[0] || w.time >= span[1]))) return false
    const matches = cues(w.text)
    const hits = terms.filter(t => matches.has(t))
    w.hits = hits.length + hits.filter(t => w.title.toLowerCase().includes(t)).length * 0.5
    w.specific = hits.length > 1 || hits.some(t => t.length >= 3 || w.title.toLowerCase().includes(t) || w.author.toLowerCase().includes(t) || w.body.toLowerCase().includes(t) || w.target.toLowerCase().includes(t))
    return true
  }).sort((a,b) => b.hits - a.hits || b.time - a.time)
}

const watchDate = ts => new Date(ts).toLocaleString('zh-CN', {hour12:false})
function selectWatches(db, q, scores, proactive) {
  const intent = watchIntent(q)
  if (!proactive && !intent.explicit && (!intent.terms.length || quietWords.test(norm(q)))) return []
  const rows = watchCandidates(db, q, '', intent)
  const broad = proactive || intent.explicit
  for (const w of rows) {
    const sim = scores?.get(w.revision) || 0
    const lexical = broad || w.specific || intent.terms.length <= 2 ? w.hits : 0
    w.score = lexical + (intent.terms.length && sim >= 0.63 ? sim : 0)
  }
  const relevant = rows.filter(w => w.score >= (broad ? 0.63 : 0.76))
  const recent = broad && (!intent.terms.length || /^(?:今天|昨天|前天|最近|刚才|刚刚)?(?:你)?(?:又|都)?(?:刷|看)(?:了|到|过)?(?:什么|啥)[啊呀吗呢？?！!]*$/.test(q.split('\n')[0]))
  const selected = recent ? rows.sort((a,b) => b.time - a.time) : relevant.length
    ? relevant.sort((a,b) => b.score - a.score || b.time - a.time)
    : broad && (proactive || !/关于|有关|提到|《/.test(q)) ? rows : []
  return selected.slice(0, proactive ? 2 : broad ? 4 : 1).map(w => {
    const platform = w.site === 'bili' ? 'B站' : '抖音'
    const title = platform + ' · ' + watchDate(w.ts) + ' 《' + w.title + '》' + (w.author ? ' 作者 ' + w.author : '')
    const comment = w.body ? watchDate(w.posted) + (w.target ? ' 我回复' + w.target : ' 我发表的评论') + '：' + w.body : ''
    return { ts: w.time, category:'世界知识',nature:'漫游见闻',source:w.site,watch:w.watch,revision:w.revision, kind: comment ? "漫游及评论" : "漫游见闻", 标题: title, 摘要: [w.summary, comment].filter(Boolean).join('；') }
  })
}

function indexable(db,n) {
  return db.config.memory && db.canLearn(n.room) && !db.config.blocked.includes(n.uid) && (!n.origin?.startsWith('导入')||n.pin) &&
    !db.one(`SELECT 1 FROM memory_items i WHERE i.id=? AND i.audience IN ('archive','internal')
      UNION ALL SELECT 1 FROM note_people WHERE noteId=? AND uid IN (SELECT value FROM json_each(?))
      UNION ALL SELECT 1 FROM notes n WHERE n.id=? AND NOT ${unrefuted}`,n.id,n.id,JSON.stringify(db.config.blocked),n.id)
}
export class Memory {
  constructor(db, semantics) {
    this.db = db
    this.service = semantics
    this.queryVectors = new Map()
    this.queryConfig = null
    this.life = new AbortController()
    this.lastFailure = 0
    this.graceAfter = 0
    this.lastTick = Date.now()
    this.noteQueue = new Set()
    db.queueNoteVector = id => {
      this.noteQueue.add(id)
      this.queueFlush()
    }
    this.queueFlush()
  }
  queueFlush() {
    if (this.flushTimer || this.life.signal.aborted) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null
      this.flushNotes().catch(e => {
        if (!this.life.signal.aborted) this.db.log('记忆向量', '自动建索引失败 · ' + clean(e.message, 100), true, e)
      })
    }, 1500)
    this.flushTimer.unref?.()
  }
  async flushNotes() {
    const { db } = this, c = db.config
    if (this.life.signal.aborted || !db.db.isOpen || !c.reply || !c.memory || quiet(c) || !this.route()) return
    if (this.running || Date.now() < this.retryAfter) return
    // Recover recent writes after a restart without rebuilding an old library on model changes.
    if (!this.recovered) {
      for (const row of db.all(`SELECT id FROM notes WHERE ts>=? AND state IN ('active','past')
        AND NOT EXISTS (SELECT 1 FROM note_vectors WHERE noteId=notes.id)`, Date.now()-day))
        this.noteQueue.add(row.id)
      for (const d of dreamParts(db)) if(!d.data) this.noteQueue.add('dream:'+d.part)
      this.recovered = true
    }
    if (!this.noteQueue.size) return
    const ids = this.noteQueue
    this.noteQueue = new Set()
    const result = await this.backfill('记忆自动建索引', undefined, undefined, ids)
    if (result?.error || result?.failed) {
      for (const id of ids) this.noteQueue.add(id)
      this.retryAfter = Date.now() + 300000
    } else if (this.noteQueue.size) this.queueFlush()
  }
  route() {
    const choice = this.db.config.memoryVector
    if (choice === 'shared' && this.service.config.provider !== 'off') return this.service.config
    if (choice === 'local' && hasLocal(this.db.home)) return { provider: 'local' }
  }
  scan(route = this.route(), ids) {
    const db = this.db,
      key = route ? signature(route) : ''
    const dim = key
      ? db.one(
          `SELECT dim,count(*) n FROM (
     SELECT length(v.data)/4 dim FROM note_vectors v JOIN notes n ON n.id=v.noteId WHERE v.signature=? AND n.revision=v.revision AND length(v.data)%4=0 AND length(v.data)>0
     UNION ALL SELECT length(vector)/4 dim FROM art WHERE signature IN (?,?) AND length(vector)>0 AND length(vector)%4=0)
     GROUP BY dim ORDER BY n DESC LIMIT 1`,
          key,
          key, artSignature(route),
        )?.dim || 0
      : 0
    let filtered = 0
    const bySource = { notes: 0, bili: 0, douyin: 0 }
    const archived=db.one("SELECT count(*) c FROM notes WHERE origin LIKE '导入%' AND pin=0 AND state='active'").c
    const pending = []
    const cursor = db.db
      .prepare(`SELECT n.id,n.uid,n.room,n.revision,n.text,v.data FROM notes n LEFT JOIN note_vectors v
      ON n.id=v.noteId AND n.revision=v.revision AND v.signature=?
      WHERE n.state IN ('active','past') AND (coalesce(n.origin,'') NOT LIKE '导入%' OR n.pin=1) AND ${unrefuted} ${ids ? 'AND n.id IN (SELECT value FROM json_each(?))' : ''} ORDER BY n.pin DESC,n.confirmedAt DESC,n.id DESC`)
    for (const n of cursor.iterate(key, ...(ids ? [JSON.stringify([...ids])] : []))) {
      if (!indexable(db,n) || !n.text.trim() || secret.test(n.text) || db.config.blocked.includes(n.uid)) {
        filtered++
        continue
      }
      if (key && unitVector(n.data, dim)) bySource.notes++
      else pending.push({ id: n.id, revision: n.revision, text: n.text, uid: n.uid, room: n.room })
    }
    for (const item of ids ? [] : watchRows(db, key)) {
      if (key && unitVector(item.data, dim)) bySource[item.site]++
      else pending.push(item)
    }
    const partIds=ids && [...ids].filter(x=>String(x).startsWith('dream:')).map(x=>Number(x.slice(6)))
    bySource.dream=0
    if(!partIds || partIds.length) for(const d of dreamParts(db,null,partIds)) {
      if(key && key===d.signature && unitVector(d.data,dim)) bySource.dream++
      else pending.push({id:'dream:'+d.part,part:d.part,text:d.text,uid:d.uid,room:d.room})
    }
    const indexed = bySource.notes + bySource.bili + bySource.douyin + bySource.dream
    return { pending, indexed, bySource, archived, filtered, dim, total: indexed + pending.length }
  }
  status() {
    const route = this.route(),
      db = this.db
    const token = [
      route ? signature(route) : '',
      db.one('SELECT total_changes() n').n,
      db.one('PRAGMA data_version').data_version,
      db.config.blocked.join(','),
    ].join('/')
    if (token !== this.statusKey) {
      const { pending, ...info } = this.scan(route)
      this.cached = { ...info, missing: pending.length }
      this.statusKey = token
    }
    return {
      ...this.cached,
      provider: route?.provider || 'off',
      local: hasLocal(db.home),
      running: !!this.running && !this.autoIndexing,
      progress: this.progress,
      last: db.get('vectorReport', null),
    }
  }
  // Only a clock crossing during this plugin lifetime counts. Starting after 23:00,
  // a resume much later, and reloading twice in one day do not enqueue catch-up work.
  schedule(now = Date.now()) {
    if (!this.recovered || this.noteQueue.size) this.queueFlush()
    const prior = this.lastTick
    this.lastTick = now
    const stamp = new Date(now).setHours(23, 0, 0, 0)
    if (prior >= stamp || now < stamp || now >= stamp + 60000 || this.life.signal.aborted) return
    if (!this.db.config.memory || !this.route() || this.db.get('vectorNight', 0) === stamp) return
    this.db.set('vectorNight', stamp)
    const job = this.scheduled = new AbortController()
    return Promise.resolve(this.backfill('每日 23:00', undefined, job.signal)).finally(() => {
      if (this.scheduled === job) this.scheduled = undefined
    })
  }
  backfill(reason = '手动补齐', progress, signal, ids) {
    if (!ids && this.autoIndexing) return this.running.then(() => this.backfill(reason, progress, signal))
    if (this.running) return this.running
    if (!this.db.config.memory || !this.route() || this.life.signal.aborted) return
    this.autoIndexing = !!ids
    this.running = this.fill(this.route(), reason, progress, signal, ids)
      .catch((e) => {
        if (!this.life.signal.aborted) this.db.log('记忆向量', '补齐中断 · ' + clean(e.message, 100), true, e)
        return { error: this.life.signal.aborted ? '已取消' : '补齐中断' }
      })
      .finally(() => {
        this.autoIndexing = false
        this.running = null
        if (!ids && this.noteQueue.size) this.queueFlush()
        this.progress = null
      })
    return this.running
  }
  async fill(route, reason, progress, scheduled, ids) {
    const { db } = this,
      signal = scheduled ? AbortSignal.any([scheduled, this.life.signal]) : this.life.signal
    const key = signature(route),
      { pending, filtered, indexed, dim } = this.scan(route, ids)
    if (ids && !pending.length) return { added: 0 }
    const current = () => db.db.isOpen && db.config.memory && (!ids || (db.config.reply && !quiet(db.config))) && this.route() && signature(this.route()) === key
    const stats = {
      reason,
      started: Date.now(),
      total: pending.length,
      indexed,
      filtered,
      added: 0,
      failed: 0,
      skipped: 0,
      attempted: 0,
      batches: 0,
    }
    if (!ids) this.progress = stats
    let failure
    let errors = 0,
      width = dim
    const chunk = maxInputs
    for (let i = 0; i < pending.length; i += chunk) {
      signal.throwIfAborted()
      if (!current()) {
        stats.error = '记忆设置或模型已更改'
        break
      }
      const batch = pending.slice(i, i + chunk).filter((x) => {
        if (db.config.blocked.includes(x.uid) || (ids && !db.canLearn(x.room))) return false
        if(x.part){
          const d=dreamParts(db,null,[x.part])[0]
          return d && d.text===x.text && (key!==d.signature || !unitVector(d.data,width))
        }
        if (x.watch) {
          const current = watchRows(db, key, x.watch)[0]
          return current?.revision === x.revision && !unitVector(current.data, width)
        }
        if(!indexable(db,x))return false
        const row = db.one(
          `SELECT v.data FROM notes n LEFT JOIN note_vectors v ON n.id=v.noteId AND n.revision=v.revision AND v.signature=?
          WHERE n.id=? AND n.revision=? AND n.text=? AND n.state IN ('active','past')`,
          key,
          x.id,
          x.revision,
          x.text,
        )
        return row && !unitVector(row.data, width)
      })
      if (!batch.length) continue
      stats.batches++
      stats.attempted += batch.length
      try {
        const vectors = await this.service.vectors.embed(
          route,
          batch.map((x) => x.text.slice(0, 225)),
          signal, '记忆补建',
        )
        signal.throwIfAborted()
        if (!current()) {
          stats.error = '记忆设置或模型已更改'
          break
        }
        width ||= vectors[0]?.length
        check(
          vectors.length === batch.length &&
            vectors.every(
              (v) =>
                v instanceof Float32Array &&
                unitVector(Buffer.from(v.buffer, v.byteOffset, v.byteLength), width),
            ),
          '向量数据异常或模型维度不一致',
        )
        if (ids && batch.some(x => db.config.blocked.includes(x.uid) || !db.canLearn(x.room))) {
          stats.error = '记忆权限已更改'
          break
        }
        stats.added += this.cache(batch, vectors, key).size
        errors = 0
      } catch (e) {
        signal.throwIfAborted()
        stats.failed += batch.length
        failure = e
        stats.error = clean(e.message, 100)
        if (/401|403|404|模型维度/.test(stats.error) || ++errors >= 3) break
      }
      progress?.({ ...stats })
    }
    stats.skipped = stats.total - stats.added - stats.failed
    if (ids) {
      if (stats.error && !signal.aborted) db.log('记忆向量', reason + ' · ' + stats.error, stats.failed > 0, failure)
      return stats
    }
    stats.remaining = this.scan(route).pending.length
    stats.ended = Date.now()
    if (db.db.isOpen && !signal.aborted) {
      db.set('vectorReport', stats)
      db.log(
        '记忆向量',
        reason +
          ' · 新增 ' +
          stats.added +
          ' · 过滤 ' +
          filtered +
          ' · 失败 ' +
          stats.failed +
          ' · 剩余 ' +
          stats.remaining +
          (stats.error ? ' · ' + stats.error : ''),
        stats.failed > 0,
        failure,
      )
    }
    return stats
  }
  cache(missing, vectors, stamp) {
    const stored = new Map()
    for (const [i, n] of missing.entries()) {
      const data = Buffer.from(vectors[i].buffer, vectors[i].byteOffset, vectors[i].byteLength)
      if(n.part){
        if(!dreamParts(this.db,null,[n.part]).length)continue
        if(this.db.run('UPDATE dream_parts SET data=?,signature=? WHERE id=? AND text=?',data,stamp,n.part,n.text).changes)
          stored.set(n.id,{data})
        continue
      }
      if (n.watch) {
        if (watchRows(this.db, stamp, n.watch)[0]?.revision !== n.revision) continue
        this.db.run('INSERT OR REPLACE INTO watch_vectors VALUES(?,?,?,?)', n.watch, n.revision, stamp, data)
        stored.set(n.id, { data, revision: n.revision })
        continue
      }
      if(!indexable(this.db,n))continue
      const result = this.db.run(
        "INSERT OR REPLACE INTO note_vectors SELECT id,revision,?,? FROM notes WHERE id=? AND revision=? AND text=? AND state IN ('active','past')",
        stamp,
        data,
        n.id,
        n.revision,
        n.text,
      )
      if (result.changes) stored.set(n.id, { data, revision: n.revision })
    }
    return stored
  }
  async similarity(rows, q, c, signal, room, watches = [], current = () => true) {
    const db = this.db,
      key = signature(c)
    const records = db.all(
      'SELECT noteId,revision,data FROM note_vectors WHERE signature=? AND noteId IN (SELECT value FROM json_each(?))',
      key,
      JSON.stringify(rows.map((x) => x.id)),
    )
    const existing = new Map(records.map((r) => [r.noteId, r]))
    for (const item of watches) if (item.data) existing.set(item.id, item)
    const missing = this.running || !db.canLearn(room)
      ? []
      : [...rows, ...watches]
          .filter(x=>x.watch || indexable(db,x))
          .filter((x) => existing.get(x.id)?.revision !== x.revision || !unitVector(existing.get(x.id)?.data))
          .slice(0, maxInputs - 1)
    const query = q.replace(/\s+/g, ' ').slice(0, 260)
    // Cache only the query embedding, never results, evidence, permissions or rankings.
    // The image of a query is scoped to the bot, room, context reset and exact model.
    const hash=createHash('sha256').update(JSON.stringify([room,db.contextStart(room),key,query])).digest('hex')
    const config=this.service.config
    if(this.queryConfig?.deref()!==config){
      this.queryVectors.clear()
      this.queryConfig=config && new WeakRef(config)
    }
    const entry=this.queryVectors.get(hash)
    const cached=entry && entry.until>Date.now() ? entry.vector : null
    const texts=missing.map(n=>n.text.slice(0,225))
    const inputs=cached?texts:[query,...texts]
    const vectors=inputs.length?await this.service.vectors.embed(c,inputs,signal,'记忆检索'):[]
    signal.throwIfAborted()
    if (!db.db.isOpen || !current() || config!==this.service.config || !this.route() || signature(this.route()) !== key || !db.canRead(room)) return
    const vec=cached||vectors[0]
    const newVectors=cached?vectors:vectors.slice(1)
    if(cached && newVectors.length && newVectors[0].length!==vec.length){
      this.queryVectors.delete(hash)
      return this.similarity(rows,q,c,signal,room,watches,current)
    }
    if(!cached && vec?.length && vec.length<=16384){
      for(const [k,item] of this.queryVectors)if(item.until<=Date.now())this.queryVectors.delete(k)
      if(this.queryVectors.size>=64)this.queryVectors.delete(this.queryVectors.keys().next().value)
      this.queryVectors.set(hash,{vector:vec,until:Date.now()+90000})
    }
    if (missing.length && db.canLearn(room)) for (const [id, cached] of this.cache(missing, newVectors, key)) existing.set(id, cached)
    const scores = new Map()
    for (const n of [...rows, ...watches]) {
      const r = existing.get(n.id)
      if (r?.revision !== n.revision) continue
      if (!unitVector(r.data, vec.length)) {
        if (db.canLearn(room) && n.watch) db.run('DELETE FROM watch_vectors WHERE watch=? AND signature=?', n.watch, key)
        else if (db.canLearn(room)) db.run('DELETE FROM note_vectors WHERE noteId=? AND signature=?', n.id, key)
        continue
      }
      scores.set(n.id, cosine(vec, new Float32Array(Uint8Array.from(r.data).buffer)))
    }
    scores.dream=new Map()
    for(const d of dreamParts(db,room)) if(d.signature===key && unitVector(d.data,vec.length))
      scores.dream.set(d.part,cosine(vec,new Float32Array(Uint8Array.from(d.data).buffer)))
    return scores
  }
  sightings(room, uid, q, scores, proactive = false) {
    if (!mayRecallWatch(this.db, room, uid)) return []
    return selectWatches(this.db, q, scores, proactive)
  }
  async search(room, uid, q, { signal, preview = false, raw = true, strict = false, limit, roam, seenMemory, mode, resume } = {}) {
    const db = this.db
    signal?.throwIfAborted()
    if (!db.canRead(room) || !db.config.memory || db.config.blocked.includes(uid)) return []
    if (preview && !roam) roam = new Map()
    const route = this.route()
    let vectors
    if (route && !preview) {
      this.life.signal.throwIfAborted()
      const event = directMemories(db, room, uid, q, Date.now(), limit ?? db.config.recall)
      if (event) return event
    }
    const select = (scores, diagnostics) => {
      let seenForTurn = seenMemory
      if (!seenForTurn) {
        const seen = JSON.parse(db.one('SELECT seen FROM chat_sessions WHERE room=?',room)?.seen || '{}').memoryIds || {}
        seenForTurn = preview ? seen : Object.fromEntries(Object.entries(seen).filter(([,value]) => value === 'profile'))
      }
      return recall(db, room, uid, q, {
        vectors: scores, seenMemory: seenForTurn, mode, resume, diagnostics,
        raw: strict ? false : raw, strict,
        ...(limit != null ? { limit } : {}),
      })
    }
    if (
      route &&
      !secret.test(q) &&
      norm(q).length > 1 &&
      !quietWords.test(norm(q)) &&
      (preview || Date.now() - this.lastFailure > 60000)
    ) {
      const rows = candidates(db, room, uid, q).filter((x) => !secret.test(x.text) && !x.origin?.startsWith('导入'))
      const watches = roam && mayRecallWatch(db, room, uid) ? watchCandidates(db, q, signature(route)) : []
      if (rows.length || watches.length || db.one(`SELECT 1 FROM dreams WHERE room=? AND state='accepted' AND kind='history' LIMIT 1`,room)) {
        // Only grant a slow remote lookup extra time if the same turn would
        // otherwise come back empty. Never retry an embedding for this turn.
        const boundary = db.contextStart(room)
        const current = () => db.db.isOpen && db.config.memory && !db.config.blocked.includes(uid) &&
          db.canRead(room) && boundary === db.contextStart(room)
        const mayExtend = !preview && route.provider === 'api' && Date.now() >= this.graceAfter
        const enough = mayExtend ? new AbortController() : null
        const deadline = AbortSignal.timeout(preview ? 13000 : mayExtend ? 3600 : 2100)
        const stop = AbortSignal.any([signal, deadline, this.life.signal, enough?.signal].filter(Boolean))
        let extended = false
        const timer = mayExtend && setTimeout(() => {
          if (stop.aborted) return
          try {
            if (current() && this.route() === route && Date.now() >= this.graceAfter && !select().length) {
              extended = true
              return
            }
            enough.abort(new DOMException('本地检索结束', 'TimeoutError'))
          } catch (error) {
            enough.abort(error)
          }
        }, 2100)
        timer?.unref?.()
        try {
          vectors = await Promise.race([
            this.similarity(rows, q, route, stop, room, watches, current),
            new Promise((_, no) => stop.addEventListener('abort', () => no(stop.reason), { once: true })),
          ])
          if (!current()) return []
          for (const w of watches) {
            if (vectors?.has(w.id)) roam.set(w.revision, vectors.get(w.id))
            vectors?.delete(w.id)
          }
          this.lastFailure = 0
        } catch (e) {
          signal?.throwIfAborted()
          this.life.signal.throwIfAborted()
          if (!current()) return []
          if (enough?.signal.aborted && enough.signal.reason?.name !== 'TimeoutError') throw enough.signal.reason
          const timedOut = deadline.aborted || enough?.signal.aborted
          if (!timedOut) this.lastFailure = Date.now()
          // A stalled provider loses the extra allowance, not the next normal search.
          if (extended && deadline.aborted) this.graceAfter = Date.now() + 60000
          db.log(
            '记忆',
            timedOut ? '语义召回超时，本轮使用文字和时间线索' : '向量暂不可用，本轮使用文字和时间线索',
          )
        } finally {
          if (timer) clearTimeout(timer)
        }
      }
    }
    this.life.signal.throwIfAborted()
    signal?.throwIfAborted()
    const diagnostics=preview?[]:null
    const hits = select(vectors, diagnostics)
    if (preview) {
      for(const h of hits)h.basis=[...(h.basis||[]),h.nature,h.fromRoom].filter(Boolean)
      if(diagnostics.length) hits.push({kind:'未采用',text:diagnostics.slice(0,5).map(n=>'#'+n.id+' '+n.reason).join(' · '),state:'excluded',basis:[]})
      for (const item of this.sightings(room, uid, q, roam)) {
        hits.push({ ts: item.ts, kind: item.kind, state: 'active', text: [item.标题, item.摘要].filter(Boolean).join('：') })
      }
    }
    return hits
  }
  close() {
    clearTimeout(this.flushTimer)
    delete this.db.queueNoteVector
    this.life.abort()
    this.queryVectors.clear()
    return this.running
  }
}
