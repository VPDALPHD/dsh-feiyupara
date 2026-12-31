import { day, similarity } from './cues.js'
import { clean } from './config.js'

// Derive preferences from live receipts. Deleting a source or resetting context
// invalidates the evidence without maintaining a second copy of the conversation.
export function stickerHistory(db, m, now = Date.now()) {
  if (!db.config.memory || !db.canRead(m.room) || db.config.blocked.includes(m.uid)) return []
  return db
    .all(
      `SELECT c.id,c.ts,c.mine,c.uid,substr(c.text,1,180) text,
      json_extract(d.data,'$.source') source, json_extract(d.data,'$.toUid') recipient,
      json_extract(d.data,'$.quoteId') quoted, json_extract(d.data,'$.art') art,
      json_extract(d.data,'$.collection.id') collected, json_extract(d.data,'$.duelInput') duel
    FROM chat c LEFT JOIN dialogue d ON d.id=c.id
    WHERE c.room=? AND c.id>? AND c.id<? AND c.ts>=?
      AND c.reason NOT IN ('工作','管理','观察')
      AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0
      AND coalesce(json_extract(d.data,'$.noLearn'),0)=0
      AND c.uid NOT IN (SELECT value FROM json_each(?))
    ORDER BY c.id DESC LIMIT 800`,
      m.room,
      db.contextStart(m.room),
      m.seq,
      now - 30 * day,
      JSON.stringify(db.config.blocked),
    )
    .reverse()
}

export function duelState(rows, m, now = Date.now()) {
  const chain = []
  let end = now
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]
    if (end - r.ts > 90000) break
    if (!r.mine && r.uid !== m.uid) continue
    if (!r.mine || r.recipient !== m.uid || !r.art) break
    // Text and image bubbles may share one incoming message.
    let j = i - 1
    while (
      j >= 0 &&
      ((rows[j].mine && rows[j].source === r.source) || (!rows[j].mine && rows[j].uid !== m.uid))
    )
      j--
    const src = rows[j]
    if (
      !src ||
      src.mine ||
      src.id !== r.source ||
      !(src.duel || src.art || src.collected) ||
      r.ts - src.ts > 90000
    )
      break
    chain.unshift(r.art)
    if (chain.length >= 3) break
    end = src.ts
    i = j
  }
  return chain
}

export function applyDuel(db, rows, m, plan) {
  if (!plan.exchange || plan.declined) return
  const chain = duelState(rows, m)
  if (!chain.length) return
  if (chain.length >= 3 && !plan.requested) {
    plan.available = false
    plan.basis = '斗图三轮已收手'
    return
  }
  plan.available = true
  plan.basis = '斗图第' + (chain.length + 1) + '轮'
  const names = chain
    .map((id) => db.one('SELECT name FROM art WHERE id=? AND enabled=1', id)?.name)
    .filter(Boolean)
    .map((x) => clean(x, 18))
  plan.duel =
    plan.basis +
    (names.length ? '，我刚用过「' + names.join('」「') + '」' : '') +
    (chain.length >= 2 ? '。接住这个梗就收尾。' : '。顺着对方的动作接招。')
}

export function preferences(rows, m, now = Date.now()) {
  const credited = new Set()
  const byId = new Map(rows.map((r) => [r.id, r]))
  const scores = new Map()
  const recent = new Set()
  const turns = new Set()
  const stats = (id) => {
    if (!scores.has(id)) scores.set(id, { score: 0, seen: 0, positive: 0, shared: false })
    return scores.get(id)
  }
  for (const [i, r] of rows.entries()) {
    const decay = 2 ** (-(now - r.ts) / (7 * day))
    if (r.mine) {
      const src = byId.get(r.source)
      if (!r.art || !src || src.mine || src.uid !== r.recipient) continue
      const s = stats(r.art)
      s.seen++
      if (src.uid === m.uid) {
        const match = similarity(m.rawText || m.text, src.text)
        if (match >= 0.28) {
          s.score += match * decay
          s.similar = true
        }
      }
      continue
    }
    if (r.uid === m.uid && (r.collected || r.art)) {
      const s = stats(r.collected || r.art)
      s.shared = true
      s.score = Math.max(s.score, 0.65 * decay)
    }
    // Only an adjacent reaction from the intended recipient can be implicit feedback.
    const prev = rows[i - 1]
    const adjacent =
      !r.quoted &&
      prev?.mine &&
      prev.art &&
      prev.recipient === r.uid &&
      r.ts >= prev.ts &&
      r.ts - prev.ts <= 45000
    const sent = adjacent ? prev : byId.get(r.quoted)
    if (!sent?.mine || !sent.art || !byId.has(sent.source)) continue
    const s = stats(sent.art)
    const personal = r.uid === m.uid
    const reply = r.text.split('[收到表情')[0].trim()
    if (
      adjacent
        ? /(?:这张|这图|这表情|这个图).{0,6}(?:不喜欢|别发|讨厌|不合适)|(?:别再发|不喜欢|别用).{0,4}(?:这张|这图|这表情)/.test(
            reply,
          )
        : /不喜欢|别再发|不好笑|讨厌|别发|不合适|别用|不要发|不贴切|没意思/.test(reply)
    ) {
      if (personal) s.avoid = true
      continue
    }
    const positive =
      r.art === sent.art ||
      (adjacent
        ? /^(?:哈哈+|笑死我了|好可爱|这图我偷了|好图|这图好贴切|这张好好笑|这张我收了)[啊呀啦了！!。~～]*$/u.test(
            reply,
          )
        : /哈哈|笑死|喜欢这|好可爱|偷了|收了|好贴切|绝了|太好笑|好图/.test(reply))
    if (positive && !credited.has(sent.id)) {
      credited.add(sent.id)
      s.positive++
      s.score += (personal ? 2 : 0.65) * decay * (adjacent ? 0.32 : 1)
      if (personal) s.liked = true
    }
  }
  for (let i = rows.length - 1; i >= 0 && turns.size < 5; i--) {
    const r = rows[i]
    if (!r.mine) continue
    turns.add(r.source || r.id)
    if (r.art) recent.add(r.art)
  }
  return { scores, recent }
}

export function personalize(
  db,
  profile,
  m,
  choices,
  limit,
  exclude,
  plan,
  now = Date.now(),
  random = Math.random,
) {
  const { scores, recent } = profile
  const skip = new Set([...exclude, ...recent, m.incomingArt, m.collectedArt])
  for (const [id, s] of scores) if (s.avoid) skip.add(id)
  const kept = choices.filter((x) => !skip.has(x.id))
  const ids = [...scores]
    .filter(
      ([id, s]) =>
        !skip.has(id) &&
        s.score >= 0.3 &&
        (s.similar || s.liked || s.positive >= 2 || (plan.exchange && s.shared)),
    )
    .map(([id]) => id)
  const pool = ids.length
    ? db.all(
        `SELECT id,name,caption,visible_text,tags,category FROM art
    WHERE id IN (SELECT value FROM json_each(?)) AND enabled=1 AND last<?`,
        JSON.stringify(ids),
        now - 120000,
      )
    : []
  const weight = (x) => scores.get(x.id).score / (1 + 0.15 * scores.get(x.id).seen)
  pool.sort((a, b) => weight(b) - weight(a))
  const fav = pool[0]
  if (
    fav &&
    !kept.some((x) => x.id === fav.id) &&
    (kept.length < limit || (limit > 1 && random() < (plan.exchange ? 0.8 : 0.45)))
  ) {
    if (kept.length === limit) kept.pop()
    kept.push(fav)
  }
  return kept.map((x) => {
    const s = scores.get(x.id)
    const hint = s?.liked
      ? '对方之前有过正面回应'
      : s?.shared
        ? '对方以前发过这张'
        : s?.positive >= 2
          ? '本会话多次有人接梗'
          : s?.similar
            ? '上次类似话题用过'
            : ''
    return hint ? { ...x, originHint: hint } : x
  })
}

// Names only. The model must still query the live library to obtain a sendable id.
export function drawer(db, choices, exclude, now = Date.now()) {
  const skip = [...exclude, ...choices.map((x) => x.id)]
  const items = db.all(
    `SELECT name FROM art WHERE enabled=1 AND last<?
    AND length(trim(name)) BETWEEN 2 AND 16 AND name<>'未命名'
    AND id NOT IN (SELECT value FROM json_each(?))
    GROUP BY name ORDER BY min(uses),random() LIMIT 24`,
    now - 120000,
    JSON.stringify(skip),
  )
  const titles = items
    .map((r) => r.name)
    .filter((x) => /^[\p{L}\p{N} ·，。？！~～…、]+$/u.test(x))
    .slice(0, 8)
  return titles.length ? '还可以按图名搜：' + titles.map((x) => '「' + x + '」').join('') : ''
}
