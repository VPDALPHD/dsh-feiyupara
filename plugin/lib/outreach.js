import { closedPlan } from './memory-threads.js'
import { allowed, clean, canShareWatch, roamSettings, dayStart, qq, awakeHours } from './config.js'
import { day } from './cues.js'
import { activeTargets, rates } from './frequency.js'
import { canRoute, forRoom, plans, safeSource } from './intent.js'
import { identify, validSite } from './video.js'

export function videoLink(db, r, now = Date.now()) {
  if (!r.watch) return
  const c = db.config
  const settings = roamSettings(c, r.site)
  if (settings.share !== 'auto' || !(r.site === 'bili' ? c.roamB : c.roamD) || !validSite(r.site, r.url)) return
  const link = identify(r.url)
  if (
    link?.site !== r.site ||
    link.url !== r.url ||
    settings.avoid.some((w) => (r.title + ' ' + r.summary).includes(w))
  )
    return
  if (
    !canShareWatch(db, r.site) ||
    db.one("SELECT 1 FROM watches WHERE url=? AND shared<>'' AND sharedAt>?", r.url, now - 7 * day)
  )
    return
  return link.url
}
export function lastContact(db, room, uid, now = Date.now()) {
  return db.one(
    `SELECT c.id,c.ts,c.text,c.nick FROM chat c LEFT JOIN dialogue d ON d.id=c.id
    WHERE c.room=? AND c.id>? AND c.uid=? AND c.ts>? AND ${safeSource}
    ORDER BY c.id DESC LIMIT 1`,
    room,
    db.contextStart(room),
    uid,
    now - 14 * day,
  )
}
function routes(db, bot, r, now) {
  const c = db.config
  const candidates =
    r.audience === 'private'
      ? ['p:' + r.uid]
      : r.audience === 'person'
        ? ['p:' + r.uid, ...c.groups.map((g) => 'g:' + g)]
        : [r.room.slice(bot.length + 1)]
  const options = []
  for (const target of candidates) {
    const room = bot + ':' + target
    if (!canRoute(db, r, room) || !db.canLearn(room)) continue
    const rate = rates(db, bot, target, r.uid)
    if (!rate.daily) continue
    let contactRoom = room,
      contact = lastContact(db, room, r.uid, now)
    // A friend already on the private whitelist may not have a DM history yet.
    // Only an actual recent post by this account in the origin room qualifies.
    if (
      !contact &&
      r.audience === 'private' &&
      room !== r.room &&
      !db.contextStart(room) &&
      !db.one('SELECT 1 FROM chat WHERE room=? LIMIT 1', room)
    ) {
      contactRoom = r.room
      contact = lastContact(db, contactRoom, r.uid, now)
    }
    if (!contact || db.contextStart(room) > r.clue) continue
    options.push({
      target,
      uid: rate.uid,
      daily: rate.daily,
      person: r.uid,
      contactRoom,
      contact,
      plan: forRoom(r, room),
    })
  }
  // Pick one destination. An unavailable private route must never fall back to a group.
  return options.sort((a, b) => b.contact.ts - a.contact.ts)[0]
}
const key = ({ target, uid }) => target + '|' + uid
export function outreach(db, bot, now = Date.now()) {
  const normal = activeTargets(db, bot)
  if (!db.config.memory || !normal.length || !qq(bot)) return normal
  const pending = plans(
    db,
    bot,
    'r.occasion=? AND r.dueAt>0 AND r.dueAt<=?',
    ['time', now + day],
    now,
    'r.dueAt ASC,r.created ASC',
    80,
  )
  const reserved = new Set(),
    ready = []
  const through = pending.length ? db.one('SELECT coalesce(max(id),0) id FROM chat').id : 0
  for (const r of pending) {
    if (!db.canLearn(r.room) || closedPlan(db,r)) continue
    if (r.watch && !videoLink(db, r, now)) continue
    const item = routes(db, bot, r, now)
    if (!item) continue
    const today = new Date(now).setHours(24, 0, 0, 0)
    const spent = db.one(
      'SELECT day,n FROM initiative WHERE room=? AND uid=?',
      item.plan.destination,
      item.uid,
    )
    const left = item.daily - (spent?.day === dayStart() ? spent.n : 0)
    const interval = (awakeHours(db.config) * 3600000) / item.daily
    if (r.dueAt <= now + interval * 0.8 || (left <= 1 && r.dueAt < today)) reserved.add(key(item))
    if (r.dueAt > now || (r.shown && r.shown > now - 20 * 60000)) continue
    if (r.art && (!db.roomConfig(item.plan.destination).stickers || db.config.chance <= 0 || r.last >= now - 120000)) continue
    ready.push({ ...item, through })
  }
  return [...ready, ...normal.filter((x) => !reserved.has(key(x)))]
}
// A wake verdict may still be queued when an older draft is ready. Defer the
// draft as soon as a participant speaks up, even before that verdict lands.
function superseded(db, bot, { plan, through, person }) {
  return db
    .all(
      `SELECT DISTINCT c.room FROM chat c LEFT JOIN dialogue d ON d.id=c.id
     WHERE c.id>? AND c.room GLOB ? AND ${safeSource}
       AND (c.room=? OR c.uid=? OR (c.room=? AND c.uid IN (?,?,?)))`,
      through,
      bot + ':*',
      plan.destination,
      person,
      plan.room,
      plan.author,
      plan.sender,
      db.config.owner || '',
    )
    .some(({ room }) => room === plan.room || canRoute(db, plan, room))
}
export function stillRoutable(db, bot, item) {
  if (!item?.plan) return true
  const { person, target, uid, plan, contactRoom, contact } = item
  const rate = rates(db, bot, target, person)
  return !!(
    !closedPlan(db,plan) && allowed(db.config, target) &&
    db.canLearn(plan.room) &&
    db.canLearn(plan.destination) &&
    plan.destination === bot + ':' + target &&
    rate.daily > 0 &&
    rate.uid === uid &&
    rate.daily === item.daily &&
    db.contextStart(plan.destination) < plan.clue &&
    !superseded(db, bot, item) &&
    lastContact(db, contactRoom, person)?.id === contact.id &&
    (!plan.watch || videoLink(db, plan))
  )
}
export function attachVideo(db, r, lines) {
  const url = videoLink(db, r)
  if (
    !url ||
    !lines.length ||
    lines.some((s) => /https?:|www\.|b23\.tv|douyin\.com|bilibili\.com|\bBV[\da-z]{10}\b/i.test(s))
  )
    return
  const text = clean(lines.join(' '), db.config.maxChars)
  if (text) return [text + '\n' + url]
}
