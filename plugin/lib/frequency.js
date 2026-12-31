import { transaction } from './ledger.js'
import { allowed, quiet, awakeHours, qq, check, array } from './config.js'

export const targets = (c) => [
  ...new Set(
    [c.owner, ...c.friends]
      .filter((id) => id && !(id === c.owner && c.ownerPaused) && !c.blocked.includes(id))
      .map((id) => 'p:' + id)
      .concat(c.groups.map((id) => 'g:' + id)),
  ),
]
export function account(fish) {
  const { db, bridge } = fish
  return bridge.self || db.config.bot || db.get('lastAccount', '') || '*'
}
const rule = (db, bot, target, uid = '') =>
  db.one(
    "SELECT daily,passive FROM cadence WHERE bot IN (?,'*') AND target=? AND uid=? ORDER BY bot=? DESC LIMIT 1",
    bot,
    target,
    uid,
    bot,
  )
export function rates(db, bot, target, uid = '') {
  const c = db.config,
    group = target.startsWith('g:')
  const personal = group && uid ? rule(db, bot, target, uid) : null
  if (personal) return { ...personal, scope: '成员', uid }
  const current = rule(db, bot, target)
  if (current) return { ...current, scope: target === 'g:*' ? '全局' : '会话', uid: '' }
  const global = group && target !== 'g:*' ? rule(db, bot, 'g:*') : null
  if (global) return { ...global, scope: '全局', uid: '' }
  // Convert 1.1 preferences lazily without overwriting a configuration being edited in DSH.
  const selected = c.proactive && c.active.includes(target)
  return {
    daily: selected ? c.daily : 0,
    passive: group ? ((c.modes[target.slice(2)] || c.mode) === 'direct' ? 0 : c.probability) : 100,
    scope: selected ? '原会话设置' : '默认',
    uid: '',
  }
}
function members(db, bot, target) {
  return db
    .all(
      "SELECT DISTINCT uid FROM cadence WHERE bot IN (?,'*') AND target=? AND uid<>'' ORDER BY uid",
      bot,
      target,
    )
    .map((row) => row.uid)
    .filter((uid) => !db.config.blocked.includes(uid) && uid !== bot)
}

const hoursKey = (room) => 'groupHours:' + room
function readHours(db, room) {
  const raw = db.get(hoursKey(room), {}) || {}
  return { active: ranges(raw.active), silent: ranges(raw.silent) }
}
function ranges(value) {
  if (value == null) return []
  return Array.isArray(value) && typeof value[0] === 'string' ? [value] : value
}
function listenSettings(db, room) {
  return {
    defaults: {
      wakeEnabled: db.config.wakeEnabled !== false,
      chance: db.config.listenChance ?? 100,
      words: db.config.interestWords ?? [],
    },
    local: db.get('listen:' + room, {}) || {},
  }
}
function writeListen(db, room, patch) {
  check(patch && typeof patch === 'object' && !Array.isArray(patch), '监听设置无效')
  const { chance, words } = patch,
    result = {}
  const rounds = patch.rounds ?? db.get('listen:' + room, {})?.rounds
  if (rounds != null) {
    check(Number.isInteger(rounds) && rounds >= 0 && rounds <= 10, '续聊轮数应为 0 到 10 的整数')
    result.rounds = rounds
  }
  if (chance != null) {
    check(Number.isInteger(chance) && chance >= 0 && chance <= 100, '监听概率应在 0 到 100 之间')
    result.chance = chance
  }
  if (words != null) {
    check(
      Array.isArray(words) &&
        words.length <= 500 &&
        words.every((w) => typeof w === 'string' && w.length <= 60),
      '兴趣词格式有误',
    )
    result.words = array(words)
  }
  db.set('listen:' + room, result)
}
export function interestWords(db, room) {
  const { defaults, local } = listenSettings(db, room)
  return local.words ?? defaults.words
}
const fold = s => s.normalize('NFKC').toLowerCase()
export function matchInterestWord(db, m, words = interestWords(db, m.room)) {
  if (!m.group) return ''
  const text = fold(m.rawText ?? m.text ?? '')
  return words.find(word => word && text.includes(fold(word))) || ''
}
// Only accept one configured word from the model, never free-form reasons.
export function confirmedInterest(words, label) {
  if (typeof label !== 'string' || !label.trim()) return ''
  const key = fold(label.trim())
  return words.find(word => fold(word) === key) || ''
}
export function listening(db, m, random = Math.random) {
  if (!m.group) return '私聊'
  const { defaults, local } = listenSettings(db, m.room)
  const chance = local.chance ?? defaults.chance
  if (chance === 0) return ''
  if (chance === 100 || random() * 100 < chance) return '概率命中'
  const hit = matchInterestWord(db, m, local.words ?? defaults.words)
  return hit ? '兴趣词 · ' + hit : ''
}
export function period(db, room, now = Date.now()) {
  if (!room?.includes(':g:')) return 'normal'
  const hours = readHours(db, room)
  const d = new Date(now)
  const t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
  for (const name of ['silent', 'active']) {
    if (hours[name].some(([a, b]) => (a < b ? t >= a && t < b : t >= a || t < b))) return name
  }
  return 'normal'
}
function writeHours(db, room, hours) {
  check(hours && typeof hours === 'object' && !Array.isArray(hours), '时段格式错误')
  const result = {}
  for (const name of ['active', 'silent']) {
    const list = ranges(hours[name])
    check(Array.isArray(list) && list.length <= 3, '每项最多三个时段')
    for (const pair of list)
      check(
        Array.isArray(pair) &&
          pair.length === 2 &&
          pair.every((t) => typeof t === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)) &&
          pair[0] !== pair[1],
        '请填写不同的开始与结束时间',
      )
    result[name] = list
  }
  db.set(hoursKey(room), result)
}
export function setFrequencies(fish, input) {
  const { changes, bot, target } = input
  check(
    Array.isArray(changes) &&
      (changes.length > 0 || input.hours !== undefined || input.listen !== undefined) &&
      changes.length <= 501,
    '请检查频率修改项',
  )
  const seen = new Set()
  return transaction(fish.db, () => {
    for (const x of changes) {
      const uid = String(x.uid ?? '').trim()
      check(!x.global && !seen.has(uid), '频率修改项重复或范围有误')
      seen.add(uid)
      frequency(
        fish,
        { uid, bot, target, daily: x.daily, passive: x.passive, remove: !!x.remove },
        true,
        true,
      )
    }
    const data = frequency(fish, { bot, target })
    if (input.listen !== undefined) {
      check(data.target.startsWith('g:'), '仅群聊可设置监听')
      writeListen(fish.db, data.bot + ':' + data.target, input.listen)
      data.listen = listenSettings(fish.db, data.bot + ':' + data.target)
    }
    if (input.hours !== undefined) {
      check(data.target.startsWith('g:'), '仅群聊可设置时段')
      writeHours(fish.db, data.bot + ':' + data.target, input.hours)
      return frequency(fish, { bot, target })
    }
    return data
  })
}
export function frequency(fish, input, write = false, deferred = false) {
  const { db } = fish,
    bot = account(fish),
    target = String(input.target)
  check(targets(db.config).includes(target), '此会话已移出白名单')
  check(!input.bot || bot === input.bot, '登录账号已变化，请重新选择会话')
  const group = target.startsWith('g:')
  if (write) {
    const uid = String(input.uid ?? '').trim(),
      actual = input.global ? 'g:*' : target
    check(!input.global || group, '只有群聊可设置群全局值')
    check(
      !uid || (group && !input.global && qq(uid) && uid !== bot && !db.config.blocked.includes(uid)),
      '请填写有效的成员 QQ 号',
    )
    if (input.remove) db.run('DELETE FROM cadence WHERE bot=? AND target=? AND uid=?', bot, actual, uid)
    else {
      const { daily, passive } = input
      check(
        Number.isInteger(daily) &&
          daily >= 0 &&
          daily <= 24 &&
          Number.isInteger(passive) &&
          passive >= 0 &&
          passive <= 100,
        '主动次数为 0 到 24，被动回复为 0 到 100%',
      )
      db.run('INSERT OR REPLACE INTO cadence VALUES(?,?,?,?,?)', bot, actual, uid, daily, passive)
    }
    if (actual === 'g:*') db.run('DELETE FROM participation WHERE room LIKE ?', bot + ':g:%')
    else db.run('DELETE FROM participation WHERE room=? AND uid=?', bot + ':' + target, uid)
  }
  if (deferred) return
  const own = rule(db, bot, target)
  return {
    bot,
    target,
    listen: group ? listenSettings(db, bot + ':' + target) : undefined,
    hours: group ? readHours(db, bot + ':' + target) : undefined,
    own: !!own,
    current: rates(db, bot, target),
    global: group ? rates(db, bot, 'g:*') : null,
    customGlobal: group && !!rule(db, bot, 'g:*'),
    members: group
      ? members(db, bot, target).map((uid) => ({
          ...rates(db, bot, target, uid),
          nick:
            db.one(
              'SELECT nick FROM chat WHERE room=? AND uid=? ORDER BY id DESC LIMIT 1',
              bot + ':' + target,
              uid,
            )?.nick || '',
        }))
      : [],
  }
}

export function topicRounds(db, room) {
  return db.get('listen:' + room, {})?.rounds ?? 2
}

// Called once for a newly recorded group message, before listening or batching.
export function earnTurn(db, room, { passive: p, uid }) {
  if (p <= 0 || p >= 100) return
  db.run(`INSERT INTO participation(room,uid,percent,credit) VALUES(?,?,?,?)
    ON CONFLICT(room,uid) DO UPDATE SET percent=excluded.percent,
      credit=min(1,excluded.credit + CASE WHEN participation.percent=excluded.percent
        THEN participation.credit ELSE 0 END)`, room, uid, p, p / 100)
}

export function takeTurn(db, room, { passive: p, uid }, score, remembered = false, item) {
  if (p === 0 || p === 100) return p === 100
  // Confidence can bring a reply forward, but even a weak candidate can use a full point.
  const cost = Math.min(1, 1 + Math.max(-0.24, (0.7 - score) * 0.8))
  const threshold = remembered && score >= 0.8 ? 0 : cost
  const spent = db.run(`UPDATE participation SET credit=credit-1
    WHERE room=? AND uid=? AND percent=? AND credit+1e-8>=?`, room, uid, p, threshold).changes
  if (spent && item) item.passiveTurn = { room, uid, percent: p, released: false }
  return !!spent
}

// A silent decision spends no reply. Keep the earned opportunity available,
// without building up a backlog of replies when the model keeps passing.
export function releaseTurn(db, item) {
  const turn = item.passiveTurn
  if (!turn || turn.released) return
  turn.released = true
  db.run('UPDATE participation SET credit=min(1,credit+1) WHERE room=? AND uid=? AND percent=?',
    turn.room, turn.uid, turn.percent)
}

export function activeTargets(db, bot) {
  const all = []
  for (const target of targets(db.config)) {
    if (!allowed(db.config, target)) continue
    const people = target[0] === 'g' ? members(db, bot, target) : []
    for (const uid of [...people, '']) {
      const r = rates(db, bot, target, uid)
      if (r.daily) all.push({ target, uid, daily: r.daily })
    }
  }
  return all
}
// uid selects the quota (often the shared group quota). person identifies the
// actual addressee and must not create a fresh allowance for every group member.
export function due(db, room, { target, uid, daily, person=uid, plan, contactRoom=room }, now = Date.now()) {
  const c = db.config
  const slot = period(db, room, now)
  if (slot === 'silent' || !daily || quiet(c, new Date(now)) || !allowed(c, target)) return false
  const latest =
    db.one('SELECT ts,uid,reason,mine FROM chat WHERE room=? ORDER BY id DESC LIMIT 1', room) ||
    (plan &&
      contactRoom !== room &&
      db.one(
        'SELECT ts,uid,reason,mine FROM chat WHERE room=? AND uid=? AND mine=0 ORDER BY id DESC LIMIT 1',
        contactRoom,
        person,
      ))
  if (!latest || c.blocked.includes(latest.uid) || ['观察', '主动', '工作', '管理', '睡眠'].includes(latest.reason))
    return false
  if (now - latest.ts > 14 * 86400000) return false
  const activeHours = awakeHours(c)
  const interval = (activeHours * 3600000) / daily / (slot === 'active' ? 1.5 : 1)
  const idle = plan ? 1 : Math.max(5, Math.min(c.gap, Math.round(interval / 240000)))
  if (now - latest.ts < idle * 60000 || db.get('proactive:' + room, 0) > now) return false
  const row = db.one('SELECT * FROM initiative WHERE room=? AND uid=?', room, uid)
  const today = new Date(now).setHours(0, 0, 0, 0)
  if (row?.day === today && row.n >= daily) return false
  // A deliberate postponement gets its new chance on time. Delivered messages
  // still count against the usual spacing and daily allowance below.
  const retryGap = plan && row?.attempt < plan.dueAt ? 60000 : interval * 0.8
  if (row?.attempt && now - row.attempt < retryGap) return false
  if (row?.last && now - row.last < interval * 0.8) return false
  const lastAuto =
    db.one("SELECT max(ts) ts FROM chat WHERE room=? AND reason='主动' AND mine=1", room)?.ts || 0
  const after = Math.max(lastAuto, now - 14 * 86400000)
  const contact = db.one(
    "SELECT c.uid,c.ts FROM chat c LEFT JOIN dialogue d ON d.id=c.id WHERE c.room=? AND c.id>? AND c.mine=0 AND c.reason NOT IN ('工作','管理','观察') AND c.ts>? AND (?='' OR c.uid=?) AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0 ORDER BY c.id DESC LIMIT 1",
    contactRoom,
    db.contextStart(contactRoom),
    after,
    person,
    person,
  )
  return !!contact && !c.blocked.includes(contact.uid)
}
export function markAttempt(db, room, uid, now = Date.now()) {
  db.run(
    'INSERT INTO initiative(room,uid,attempt) VALUES(?,?,?) ON CONFLICT(room,uid) DO UPDATE SET attempt=excluded.attempt',
    room,
    uid,
    now,
  )
}
// One scheduler opportunity funds a decision, even if the fish stays quiet.
export function useOpportunity(db, room, uid, daily, now = Date.now()) {
  const today = new Date(now).setHours(0, 0, 0, 0)
  return !!db.run(
    `UPDATE initiative SET n=CASE WHEN day=? THEN n+1 ELSE 1 END, day=?
     WHERE room=? AND uid=? AND (day<>? OR n<?)`,
    today, today, room, uid, today, daily,
  ).changes
}

export function markSent(db, room, uid, now = Date.now()) {
  db.run('UPDATE initiative SET last=? WHERE room=? AND uid=?', now, room, uid)
}
