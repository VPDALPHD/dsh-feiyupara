// One rhythm for the whole fish. Only numbers and sleep windows go into prefs.
const minute = 60_000, hour = 60 * minute, day = 1440
const clamp = (n, low, high) => Math.max(low, Math.min(high, n))
const wall = date => date.getHours() * 60 + date.getMinutes()
const fields = ['quietStart', 'quietEnd', 'napEnabled', 'napStart', 'napEnd']
const schedules = new WeakMap()
function publish(c, windows) {
  schedules.set(c, { settings: fields.map(k => c[k]), windows })
}
export function sleepPlan(c) {
  const entry = schedules.get(c)
  if (entry && fields.every((k, i) => c[k] === entry.settings[i])) return entry.windows
}

// Each period changes date in the gap after waking. A midnight bedtime can thus
// move into yesterday without choosing another pair of offsets at midnight.
function periods(c, now) {
  const today = new Date(now)
  const local = m => new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, m).getTime()
  const pairs = []
  if (c.quietStart !== c.quietEnd) pairs.push(['night', c.quietStart * 60, c.quietEnd * 60])
  if (c.napEnabled && c.napStart !== c.napEnd) pairs.push(['nap', c.napStart, c.napEnd])
  const edges = pairs.flatMap(([, a, b]) => [a, b])
  // Even a short nap or two adjacent/overlapping periods keep their edge order.
  function room(index) {
    return Math.floor(Math.min(...edges.map((other, i) => {
      const distance = Math.abs(edges[index] - other)
      return i === index ? day : Math.min(distance, day - distance)
    })) / 3)
  }
  return pairs.map(([kind, a, b], i) => {
    const gap = (a - b + day) % day
    const change = b + Math.min(60, Math.floor(gap / 2))
    const offset = (Math.floor((wall(today) - change) / day) + 1) * day
    const limit = kind === 'night' ? 60 : 10
    return {
      kind, bed: local(offset + a - (a > b ? day : 0)), wake: local(offset + b),
      bedLimit: Math.min(limit, room(i * 2)), wakeLimit: Math.min(limit, room(i * 2 + 1)),
    }
  }).sort((a, b) => a.bed - b.bed)
}

function initialEnergy(c, now) {
  const night = c.quietStart !== c.quietEnd
  const awake = night ? (c.quietStart - c.quietEnd + 24) % 24 : 16
  const elapsed = (wall(new Date(now)) / 60 - (night ? c.quietEnd : 9) + 24) % 24
  return Math.min(100, 100 - 4 * Math.min(awake, elapsed) + 11 * Math.max(0, elapsed - awake))
}

// Idle wakefulness costs 4 points/hour, sleep restores 11. Apply the rates in
// time order so a full night tops out at 100 and overlapping naps count once.
function advance(state, until, windows) {
  let { at, energy, mood } = state
  if (until <= at) return { at, energy, mood }
  mood *= Math.exp((at - until) / (2 * hour))
  for (const { start, end } of windows) {
    if (end <= at || start >= until) continue
    energy = Math.max(0, energy - 4 * Math.max(0, start - at) / hour)
    energy = Math.min(100, energy + 11 * (Math.min(end, until) - Math.max(at, start)) / hour)
    at = Math.min(end, until)
  }
  return { at: until, energy: Math.max(0, energy - 4 * Math.max(0, until - at) / hour), mood }
}

// If the host was off at the next bedtime, count that rest at its configured
// time. Never draw retroactive offsets or send missed greetings.
function elapsedSleep(windows, now) {
  const elapsed = [...windows]
  for (const { bed, wake } of windows) {
    if (now <= wake) continue
    const a = new Date(bed), b = new Date(wake)
    while (a.setDate(a.getDate() + 1) < now)
      elapsed.push({ start: +a, end: b.setDate(b.getDate() + 1) })
  }
  return elapsed.sort((a, b) => a.start - b.start)
}

function timing(slot, previous, body, earlier, positive) {
  const { bed, wake, kind, bedLimit, wakeLimit } = slot
  const night = kind === 'night'
  const now = body.at
  // Never revise a goodnight already offered, a sleeping fish, or a completed nap.
  if (previous && now >= previous.start - 5 * minute) return slot
  if (!previous && now >= bed - 5 * minute) return { ...slot, start: bed, end: wake }

  const { energy, mood } = advance(body, bed, earlier)
  const fatigue = night ? Math.max(0, 28 - energy) * 1.7 : clamp((70 - energy) / 8, 0, 6)
  const jitter = (roll, width) => Math.round((2 * roll - 1) * width)
  const drift = jitter(slot.bedRoll, night ? 18 - 12 * mood : 5 - 3 * mood)
  const wakeDrift = jitter(slot.wakeRoll, night ? 22 - 14 * mood : 5 - 3 * mood)
  const floor = (Math.ceil(now / minute) + 5) * minute
  let start = Math.max(floor, bed + clamp(drift - Math.round(fatigue), -bedLimit, bedLimit) * minute)

  // One chance per night, not per message. Continuing an unusually happy chat
  // can buy another short stretch, but never more than an hour past the setting.
  let extra = previous?.extra || 0
  if (night && positive && body.joy.length >= 3 && body.mood >= 0.5 && energy >= 12 &&
      slot.chatRoll < 0.6 && previous && previous.start - now <= 18 * minute && bed - now <= 30 * minute) {
    extra = Math.min(bedLimit, Math.max(15, Math.ceil((now - bed) / minute) + 28))
  }
  if (extra) start = Math.max(start, bed + extra * minute)
  const end = wake + clamp(wakeDrift + Math.round(extra / 2), -wakeLimit, wakeLimit) * minute
  return { ...slot, start, end, extra }
}

const samePeriod = (a, b) => a?.kind === b.kind && a.bed === b.bed && a.wake === b.wake

export class BodyClock {
  constructor(db, random = Math.random) {
    this.db = db
    this.random = random
    this.state = db.get('sleepRhythm', null)
  }
  current(now = Date.now()) {
    const s = this.state
    if (!s || now < s.at || now - s.at > 36 * hour)
      return { at: now, energy: initialEnergy(this.db.config, now), mood: 0 }
    return advance(s, now, elapsedSleep(s.windows, now))
  }
  replied(delta, now = Date.now()) {
    this.sync(now, clamp(Number(delta) || 0, -2, 2))
  }
  sync(now = Date.now(), delta) {
    const c = this.db.config
    const specs = periods(c, now)
    const old = this.state?.windows || []
    const reply = delta !== undefined
    if (!reply && this.state && old.length === specs.length &&
        specs.every((p, i) => samePeriod(old[i], p) && old[i].bedLimit === p.bedLimit && old[i].wakeLimit === p.wakeLimit)) {
      publish(c, old)
      return
    }
    const body = this.current(now)
    const resting = old.some(w => w.start <= now && now < w.end)
    let joy = (this.state?.joy || []).filter(t => t <= now && now - t <= 12 * minute)
    if (reply) {
      body.energy = Math.max(0, body.energy - 0.25)
      body.mood = clamp(body.mood + delta * 0.2, -1, 1)
      if (delta < 0 || resting) joy = []
      else if (delta > 0) joy = [...joy.slice(-2), now]
    }
    const windows = []
    for (const spec of specs) {
      const previous = old.find(w => samePeriod(w, spec))
      const rolls = previous || { bedRoll: this.random(), wakeRoll: this.random(), chatRoll: this.random() }
      windows.push(timing({ ...rolls, ...spec }, previous, { ...body, joy }, windows, delta > 0 && !resting))
    }
    this.state = { ...body, joy, windows }
    publish(c, windows)
    this.db.set('sleepRhythm', this.state)
  }
}
