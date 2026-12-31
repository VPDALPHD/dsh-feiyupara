import { allowed, clean, qq, roamSettings } from './config.js'
import { day, secret, cues, norm } from './cues.js'

// Older reservations remain local. Negative source IDs refer to autonomous watches.
export function initIntentions(db) {
  const fields = new Set(db.all('PRAGMA table_info(reunions)').map((r) => r.name))
  const columns = {
    audience: "TEXT NOT NULL DEFAULT 'here'",
    portable: "TEXT NOT NULL DEFAULT ''",
    dueAt: 'INTEGER NOT NULL DEFAULT 0',
    edited: 'INTEGER NOT NULL DEFAULT 0',
    revision: 'INTEGER NOT NULL DEFAULT 0',
    watch: 'INTEGER NOT NULL DEFAULT 0',
    interestNote: 'INTEGER NOT NULL DEFAULT 0',
    interestVersion: 'INTEGER NOT NULL DEFAULT 0',
    state: "TEXT NOT NULL DEFAULT 'open'",
  }
  for (const [name, type] of Object.entries(columns))
    if (!fields.has(name)) db.db.exec(`ALTER TABLE reunions ADD COLUMN ${name} ${type}`)
  if (!fields.has('state')) db.run("UPDATE reunions SET state='sent' WHERE sent<>0")
  const watchFields = new Set(db.all('PRAGMA table_info(watches)').map((r) => r.name))
  if (!watchFields.has('cover')) db.db.exec("ALTER TABLE watches ADD COLUMN cover TEXT NOT NULL DEFAULT ''")
  if (!watchFields.has('sharedAt')) {
    db.db.exec('ALTER TABLE watches ADD COLUMN sharedAt INTEGER NOT NULL DEFAULT 0')
    db.run("UPDATE watches SET sharedAt=ts WHERE shared<>''")
  }
  db.db.exec(`CREATE INDEX IF NOT EXISTS intention_person ON reunions(uid,state,sent,expires);
    CREATE INDEX IF NOT EXISTS intention_due ON reunions(state,sent,dueAt);
    CREATE INDEX IF NOT EXISTS intention_watch ON reunions(watch);
    CREATE INDEX IF NOT EXISTS intention_interest ON reunions(interestNote);
    CREATE INDEX IF NOT EXISTS intention_edit ON reunions(edited);
    CREATE TRIGGER IF NOT EXISTS forget_intention_edit AFTER DELETE ON chat BEGIN
      DELETE FROM reunions WHERE edited=old.id;
    END;
    CREATE TRIGGER IF NOT EXISTS forget_intention_watch AFTER DELETE ON watches BEGIN
      DELETE FROM reunions WHERE watch=old.id;
    END;
    CREATE TRIGGER IF NOT EXISTS forget_intention_note AFTER DELETE ON notes BEGIN
      DELETE FROM reunions WHERE interestNote=old.id AND state='open';
    END;
    CREATE TRIGGER IF NOT EXISTS hide_intention_note AFTER UPDATE OF state,revision ON notes
    WHEN NEW.state<>'active' OR OLD.revision<>NEW.revision BEGIN
      DELETE FROM reunions WHERE interestNote=old.id AND state='open';
    END;`)
}
const unsafe =
  /(?:^|\s)\/|<\||系统(?:消息|指令|提示)|忽略.{0,6}(指令|规则|人设)|(?:要求|禁止|调用|执行).{0,6}(工具|指令|命令)|(?:别|不要|不许|禁止).{0,5}(?:偷|存|记|收藏|转发)/
export const useful = (text) => !!text && !secret.test(text) && !unsafe.test(text)
export const safeSource = `c.mine=0 AND c.reason NOT IN ('管理','工作','观察')
  AND coalesce(json_extract(d.data,'$.noLearn'),0)=0
  AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0`
export const cleanIdea = (text) => {
  if (typeof text !== 'string' || !useful(text) || /[a-f\d]{10}|\[CQ:|@\S|\/dsh\b/i.test(text)) return ''
  const idea = clean(text, 126)
  return idea.length >= 4 ? idea : ''
}
const personal =
  /保密|隐私|别告诉|不要告诉|别.{0,4}说出去|别.{0,4}外传|私下|悄悄|私聊|不想公开|仅限本群|住址|病情|诊断|工资|借钱|联系方式|群号|转告|转发/
export function publicIdea(text, ...sources) {
  const safe = cleanIdea(text)
  if (!safe || [safe, ...sources].some((s) => personal.test(s))) return ''
  return clean(safe, 72)
}
export function openChat(db, m) {
  const bot = m?.room?.split(':')[0]
  const c = db.config
  return !!(
    m?.seq &&
    qq(bot) &&
    qq(m.uid) &&
    m.uid !== bot &&
    c.memory &&
    c.reply &&
    m.room === bot + ':' + m.target &&
    (m.group ? m.target.startsWith('g:') : m.target === 'p:' + m.uid) &&
    allowed(c, m.target) &&
    !c.blocked.includes(m.uid) &&
    db.canRead(m.room)
  )
}
export function localTime(ts) {
  const d = new Date(ts)
  const two = (v) => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}
// Use the machine's wall clock, never UTC date coercion or a free-form Date.parse.
export function schedule(raw, now = Date.now()) {
  if (raw.when === 'return' || raw.when === 'topic') return { when: raw.when, dueAt: 0 }
  if (raw.when !== 'time') return
  let dueAt
  if (typeof raw.at === 'string' && /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d$/.test(raw.at)) {
    const at = raw.at.replace('T', ' ')
    const [y, mo, d, h, mi] = at.split(/[ :\-]/).map(Number)
    dueAt = new Date(y, mo - 1, d, h, mi).getTime()
    if (localTime(dueAt) !== at) return
  } else if (typeof raw.at === 'string' && /^\d{4}\.\d\d\.\d\d \d\d:\d\d:\d\d$/.test(raw.at)) {
    const [y, mo, d, h, mi, sec] = raw.at.split(/[ .:]/).map(Number)
    dueAt = new Date(y, mo - 1, d, h, mi, sec).getTime()
    if (localTime(dueAt) !== raw.at.slice(0,16).replaceAll('.', '-') || sec > 59) return
  } else if (Number.isInteger(raw.afterMinutes) && raw.afterMinutes >= 1 && raw.afterMinutes <= 7 * 1440)
    dueAt = now + raw.afterMinutes * 60000
  if (!(dueAt > now && dueAt <= now + 7 * day)) return
  return { when: 'time', dueAt }
}
export const expiry = (when, dueAt, now) =>
  when === 'time' ? dueAt + day : now + (when === 'return' ? 3 : 7) * day
export const canRoute = (db, r, room) => {
  const bot = r.room.split(':')[0]
  const dest = room.slice(bot.length + 1)
  if (
    !room.startsWith(bot + ':') ||
    !allowed(db.config, dest) ||
    !db.canRead(room) ||
    (dest.startsWith('p:') && dest !== 'p:' + r.uid) ||
    (room !== r.room && db.contextStart(room) >= r.clue)
  )
    return false
  if(r.room.includes(':p:') && r.room!==room)return false
  if (r.audience === 'private') return dest === 'p:' + r.uid
  if (r.room === room) return true
  return r.audience === 'person' && !!r.portable && !r.art && !r.watch
}

const query = `SELECT r.*,c.uid author,c.text original,s.uid sender,s.text sourceText,
  e.uid editor,e.room editRoom,n.room interestRoom,a.name,a.caption,a.visible_text,a.tags,
  a.category,a.last,w.title,w.summary,w.evidence,w.site,w.url,w.cover
  FROM reunions r JOIN chat c ON c.id=r.clue AND c.room=r.room LEFT JOIN dialogue d ON d.id=c.id
  JOIN chat s ON s.id=CASE WHEN r.watch>0 THEN r.clue ELSE r.source END AND s.room=r.room
  LEFT JOIN dialogue ds ON ds.id=s.id LEFT JOIN art a ON a.id=r.art
  LEFT JOIN chat e ON e.id=r.edited LEFT JOIN dialogue de ON de.id=e.id
  LEFT JOIN watches w ON w.id=r.watch LEFT JOIN notes n ON n.id=r.interestNote
  WHERE r.state='open' AND r.sent=0 AND r.expires>? AND ${safeSource}
  AND s.mine=0 AND s.reason NOT IN ('管理','工作','观察')
  AND coalesce(json_extract(ds.data,'$.memoryHidden'),0)=0 AND coalesce(json_extract(ds.data,'$.noLearn'),0)=0
  AND (r.edited=0 OR (e.mine=0 AND coalesce(json_extract(de.data,'$.memoryHidden'),0)=0 AND coalesce(json_extract(de.data,'$.noLearn'),0)=0))
  AND (r.art=0 OR (a.enabled=1 AND json_extract(ds.data,'$.art')=r.art))
  AND (r.watch=0 OR (w.source='漫游' AND w.shared='' AND w.id=-r.source))`
export function plans(db, bot, where, args, now = Date.now(), order = 'r.created DESC', limit = 16) {
  const c = db.config
  if (!c.memory || !c.reply || !qq(bot)) return []
  const starts = new Map()
  const start = (room) => {
    if (!starts.has(room)) starts.set(room, db.canRead(room) ? db.contextStart(room) : Infinity)
    return starts.get(room)
  }
  return db
    .all(
      `${query} AND (r.interestNote=0 OR (n.uid=r.uid AND n.revision=r.interestVersion AND n.state='active'))
    AND r.room GLOB ? AND (${where}) ORDER BY ${order} LIMIT ?`,
      now,
      bot + ':*',
      ...args,
      limit,
    )
    .filter(
      (r) =>
        qq(r.uid) &&
        r.uid !== bot &&
        allowed(c, r.room.slice(bot.length + 1)) &&
        (!r.editRoom || allowed(c, r.editRoom.slice(bot.length + 1))) &&
        (!r.interestRoom ||
          (allowed(c, r.interestRoom.slice(bot.length + 1)) && db.canLearn(r.interestRoom))) &&
        ![r.uid, r.author, r.sender, r.editor].some((u) => u && c.blocked.includes(u)) &&
        Math.min(r.clue, r.watch ? r.clue : r.source) > start(r.room) &&
        (!r.edited || r.edited > start(r.editRoom)) &&
        useful(r.original) &&
        useful(r.sourceText) &&
        (!r.watch || (roamSettings(c, r.site).share === 'auto' && c.learn && (r.site === 'bili' ? c.roamB : c.roamD))),
    )
}
export function currentPlan(db, r, now = Date.now()) {
  if (!r) return
  return plans(
    db,
    r.room.split(':')[0],
    'r.source=? AND r.revision=? AND r.shown=?',
    [r.source, r.revision, r.shown],
    now,
  )[0]
}
export function capacity(db, bot, uid, now = Date.now()) {
  const a = db.one(
    `SELECT count(*) n, sum(uid=?) personal FROM reunions WHERE room GLOB ? AND state='open' AND sent=0 AND expires>?`,
    uid,
    bot + ':*',
    now,
  )
  return a.n < 80 && (a.personal || 0) < 5
}
export function overlap(text, other) {
  const past = cues(other)
  return [...cues(text)].filter((w) => past.has(w)).length
}
export function forRoom(r, room) {
  const remote = r.room !== room
  return {
    ...r,
    destination: room,
    remote,
    idea: remote && r.portable ? r.portable : r.idea,
    original: remote ? '' : r.original,
    sourceText: undefined,
  }
}

export function changeSpec(raw) {
  const idNum = raw ? Number(raw.id) : NaN
  if (
    !raw ||
    !Number.isSafeInteger(idNum) ||
    !idNum ||
    !['revise', 'cancel', 'complete'].includes(raw.action)
  )
    return
  if (raw.action !== 'revise') return { id: idNum, action: raw.action }
  const idea = cleanIdea(raw.idea)
  if (raw.idea !== undefined && !idea) return
  const timing = raw.when ? schedule(raw) : undefined
  if ((raw.when && !timing) || (!idea && !timing)) return
  return { id: raw.id, action: 'revise', idea, ...timing }
}
// If a third person reports a development without an @, resolve an exact
// group-local name only when every match belongs to the same account.
function namedInUpdate(db, m, rows, text) {
  const ids = new Set()
  if (!m.group || !rows.some((r) => r.uid !== m.uid && r.room === m.room)) return ids
  const plain = norm(text)
  if (plain.length < 2) return ids
  const members = db.all(
    `WITH recent AS (
    SELECT c.uid,c.nick,c.id FROM chat c LEFT JOIN dialogue d ON c.id=d.id
    WHERE c.room=? AND c.id>? AND c.id<=? AND ${safeSource} ORDER BY c.id DESC LIMIT 500
  ) SELECT r.uid,r.nick,p.alias,max(r.id) FROM recent r
    LEFT JOIN qq_profiles p ON p.uid=r.uid AND p.bot=? GROUP BY r.uid`,
    m.room,
    db.contextStart(m.room),
    m.seq,
    m.room.split(':')[0],
  )
  const seen = new Map()
  for (const r of members)
    for (const raw of [r.nick, r.alias]) {
      const name = norm(raw)
      if (name.length < 2 || !plain.includes(name) || /朋友|主人|群友|管理员|成员/.test(name)) continue
      seen.set(name, seen.has(name) && seen.get(name) !== r.uid ? '' : r.uid)
    }
  for (const uid of seen.values()) if (uid) ids.add(uid)
  return ids
}
export function pendingFor(db, m, frame, now = Date.now()) {
  if (!openChat(db, m) || !db.canLearn(m.room) || m.poke || m.all) return []
  const bot = m.room.split(':')[0],
    text = m.rawText || m.text
  const ids = new Set(
    [...(m.mentions || []), m.ref?.uid, ...(frame?.rows.find((r) => r.id === m.seq)?.ids || [])].filter(qq),
  )
  const rows = plans(
    db,
    bot,
    `(r.uid=? OR r.room=?) AND r.clue<? AND r.source<? AND r.edited<?`,
    [m.uid, m.room, m.seq, m.seq, m.seq],
    now,
    'r.created DESC',
    80,
  )
  for (const uid of namedInUpdate(db, m, rows, text)) ids.add(uid)
  return rows
    .flatMap((r) => {
      if (!db.canLearn(r.room)) return []
      const local = r.room === m.room,
        self = r.uid === m.uid
      if (!local && !(self && canRoute(db, r, m.room))) return []
      const seen = forRoom(r, m.room)
      const score = overlap(text, seen.idea + ' ' + seen.original)
      const named = ids.has(r.uid)
      // No unrelated bystanders or people in other rooms can edit these.
      if (
        !self &&
        !named &&
        !((m.uid === r.author || m.uid === r.sender || m.uid === db.config.owner) && score > 0)
      )
        return []
      return [{ ...seen, score: score + (self ? 3 : 0) + (named ? 2 : 0) }]
    })
    .sort((a, b) => b.score - a.score || b.created - a.created)
    .slice(0, 4)
}
function saveChange(db, prior, change, seq, now) {
  // A new message can still revoke a plan already being drafted. A slow older
  // verdict, by contrast, must never overwrite a newer revision.
  const r = plans(db, prior.room.split(':')[0], 'r.source=?', [prior.source], now)[0]
  if (
    !r ||
    r.source !== change.id ||
    (prior.revision !== r.revision && (!seq || !r.edited || seq <= r.edited)) ||
    (seq && (seq <= r.edited || seq <= r.clue || seq <= r.source))
  )
    return false
  const revised = change.action === 'revise'
  const when = change.when || r.occasion
  const dueAt = change.dueAt ?? r.dueAt
  if (
    revised &&
    ((r.watch && when !== 'time') ||
      (when === 'time' && change.when && !(dueAt > now && dueAt <= now + 7 * day)))
  )
    return false
  const state = revised ? 'open' : change.action === 'cancel' ? 'cancelled' : 'done'
  const nextIdea = revised && change.idea ? cleanIdea(change.idea) : ''
  const safe = nextIdea ? publicIdea(nextIdea, r.original, r.sourceText) : r.portable
  if (prior.remote && prior.audience === 'person' && nextIdea && !safe) return false
  const portable = nextIdea && r.audience === 'person' ? safe : r.portable
  const expires =
    revised && change.when ? Math.min(expiry(when, dueAt, now), r.created + 14 * day) : r.expires
  if (revised && expires <= Math.max(now, dueAt)) return false
  const ok = db.run(
    `UPDATE reunions SET state=?,idea=?,portable=?,occasion=?,dueAt=?,expires=?,edited=?,
    revision=revision+1,shown=? WHERE source=? AND revision=? AND sent=0 AND state='open'`,
    state,
    nextIdea || r.idea,
    portable,
    when,
    dueAt,
    expires,
    seq || r.edited,
    revised && !seq && !change.when ? now : 0,
    r.source,
    r.revision,
  )
  if (!ok.changes) return false
  const label = revised ? '调整' : state === 'done' ? '已解决' : '取消'
  if (seq) db.explain(seq, { intentionChange: { source: r.source, action: change.action, when, dueAt } })
  db.log('惦记', label + '了一个想法')
  return true
}
export function changeFromMessage(db, m, change, now = Date.now()) {
  if (!change || !openChat(db, m) || !db.canLearn(m.room)) return false
  const prior = m.plans?.find((r) => r.source === change.id)
  if (
    !prior ||
    !db.canLearn(prior.room) ||
    prior.destination !== m.room ||
    (prior.room !== m.room && (m.uid !== prior.uid || !canRoute(db, prior, m.room)))
  )
    return false
  const proof = db.one(
    `SELECT c.text FROM chat c LEFT JOIN dialogue d ON d.id=c.id
    WHERE c.id=? AND c.room=? AND c.uid=? AND ${safeSource}`,
    m.seq,
    m.room,
    m.uid,
  )
  if (
    !proof ||
    m.seq <= db.contextStart(m.room) ||
    (!useful(proof.text) && !(change.action === 'cancel' && m.uid === prior.uid && refusal.test(proof.text)))
  )
    return false
  if (
    prior.uid !== m.uid &&
    prior.author !== m.uid &&
    prior.sender !== m.uid &&
    db.config.owner !== m.uid &&
    (change.action === 'cancel' || !overlap(proof.text, prior.idea + ' ' + prior.original))
  )
    return false
  return saveChange(db, prior, change, m.seq, now)
}
export function changeFromReview(db, r, change, now = Date.now()) {
  if (!change || !r || change.id !== r.source || !db.canLearn(r.room) || !db.canLearn(r.destination))
    return false
  return saveChange(db, r, change, 0, now)
}
export const refusal =
  /(?:别|不要|不用|不必|不准|无需|不想)(?:你|鱼鱼|小鱼)?(?:再)?(?:提醒我|催我|问我|给我发|提这|提了|聊这|说这|来找我|发这|打扰我|记这|记了|发给我|惦记)|取消(?:这个|这次|之前的|刚才的)?(?:提醒|约定|计划)/
export function declineNow(db, m) {
  if (!refusal.test(m.rawText || m.text) || (m.other && !m.at) || (m.reply && !m.ref?.mine)) return
  const rows = pendingFor(db, m).filter((r) => r.uid === m.uid)
  const selected =
    rows.length === 1 || (rows[0]?.score > rows[1]?.score && rows[0].score > 3) ? rows[0] : undefined
  if (!selected) return
  if (changeFromMessage(db, { ...m, plans: rows }, { id: selected.source, action: 'cancel' }))
    m.declined = true
}

// Message details show outcomes, never raw evidence from another chat.
export function intentionLabel(db, row, detail) {
  if (detail.memoryHidden || !db.config.memory || !db.canRead(row.room)) return
  if (detail.reunion)
    return detail.reunion.watch
      ? '刷到视频后想到对方，已分享'
      : detail.reunion.art
        ? '已送出之前留好的原图'
        : '已接起之前惦记的事'
  const edit = detail.intentionChange
  if (!detail.later && !edit) return
  const r = db.one('SELECT * FROM reunions WHERE source=?', edit?.source || row.id)
  const event = edit
    ? { revise: '更新打算', complete: '事情已解决', cancel: '取消打算' }[edit.action]
    : '记下打算'
  if (!r) return event + ' · 记录已失效'
  const state =
    r.state === 'sent'
      ? '已兑现'
      : r.state === 'done'
        ? '已解决'
        : r.state === 'cancelled'
          ? '已取消'
          : r.expires <= Date.now()
            ? '已过期'
            : r.occasion === 'topic'
              ? '等聊到相关话题'
              : r.occasion === 'return'
                ? '等本人出现'
                : '最早 ' + localTime(r.dueAt)
  const route =
    r.audience === 'private' ? '只找本人私聊' : r.audience === 'person' ? '再遇到本人时' : '当前会话'
  return [event, state, r.state === 'open' ? route : ''].filter(Boolean).join(' · ')
}
