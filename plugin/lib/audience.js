// Route only explicit non-chat protocol directives (/agy orders, AGY receipts, @all).
// Quote checks run after the judge, separately for each bubble.
// Only a resolved reply to a different person supplies a default addressee.
export const peerReply = m => !!(m.group && m.ref?.uid && !m.ref.mine && !m.at && !m.all &&
  !m.poke && String(m.ref.uid) !== String(m.uid))

function callsByName(text, name) {
  const key = String(name || '').normalize('NFKC').trim().toLowerCase()
  if (!key || key === '我') return false
  const i = text.indexOf(key)
  if (i < 0) return false
  const before = text.slice(0, i), after = text.slice(i + key.length).trimStart()
  if (/(?:问问|问下|问一下|请问|换|轮到)$/.test(before)) return true
  if (before && before !== '那' && !/[\s,。!?:、~]$/.test(before)) return false
  return /^(?:$|[,。!?:、~]|你|呢|在吗|来[说看试]|帮我|请|说说|试试|怎么看)/.test(after)
}

export function resolveQuote(m, v, c, card) {
  if (!peerReply(m)) return v
  const text = content(m).toLowerCase()
  if ([c.name, ...(c.aliases || []), card].some(n => callsByName(text, n))) return v
  // A shared subject alone cannot continue the bot's conversation.
  if (v.relation !== 'self') return { ...v, topic: '新话题' }
  const open = /你们|大家|各位|大伙|群里(?:有|谁|还)|全群|有没有人|还有谁|谁能|谁会|谁知道/.test(text)
  return {
    ...v, quoteAdjusted: true, relation: open ? 'join' : 'pass', topic: '新话题',
    reason: (open ? '引用群友，正文面向多人，按普通参与处理' : '正在回复其他群友，正文未明确转向我，旁听') +
      '（模型原判与我有关 ' + Math.round(v.confidence * 100) + '%：' + v.reason + '）',
  }
}

const command = /^\/agy(?![a-z0-9_])/i
const receipt = /^(?:⚡️?\s*)?已接单\s*[\[【]T\d+[\]】]/i
const content = m => String(m.rawText ?? m.text ?? '').normalize('NFKC').trim()
export const agyOrder = m => m.group && command.test(content(m))

export function audience(db, m, now = Date.now()) {
  if (!m.group) return
  const floor = db.contextStart(m.room)
  const last = db.one('SELECT id,uid,ts,mine FROM chat WHERE room=? AND id>? AND id<? ORDER BY id DESC LIMIT 1',
    m.room, floor, m.seq)
  m.previousSeq = last?.id || 0
  if (agyOrder(m)) return { target: 'AGY', reason: '/agy 是派给 AGY 的工作指令' }
  if (m.all) return { target: '全体', reason: '全体通知' }
  if (!last || last.mine || now - last.ts > 15000) return
  const d = db.detail(last.id)
  if (d.memoryHidden || d.audience !== 'AGY') return
  if (receipt.test(content(m)))
    return { target: 'AGY 回执', reason: 'AGY 的接单回执' }
}

export function markAside(db, m, route) {
  db.run("UPDATE chat SET reason='旁听' WHERE id=?", m.seq)
  db.explain(m.seq, {
    state: '旁听', judge: '本地规则', relation: 'pass', reason: route.reason, basis: route.reason,
    speak: false, mandatory: false, eligibleForCheck: false,
    audience: route.target, addressedId: route.root || m.seq, addressedAt: route.at || Date.now(),
    at: m.at, all: m.all, other: m.other, mentions: m.mentions,
    quoteId: m.ref?.id, quoteUid: m.ref?.uid, quoteMine: !!m.ref?.mine,
    quote: m.ref ? (m.ref.nick + '：' + m.ref.text).slice(0, 140) : undefined,
  })
}
