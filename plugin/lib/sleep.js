import { sleepPlan } from './body-clock.js'

// Base hours still determine the daily quota and the settings preview.
export function sleepRanges(c) {
  const spans = []
  function add(start, end, kind) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return
    if (start < end) spans.push({ start, end, kind })
    else {
      spans.push({ start, end: 1440, kind })
      if (end) spans.push({ start: 0, end, kind })
    }
  }
  add(c.quietStart * 60, c.quietEnd * 60, 'night')
  if (c.napEnabled) add(c.napStart, c.napEnd, 'nap')
  return spans
}
export function quiet(c, date = new Date()) {
  const plan = sleepPlan(c)
  if (plan) return plan.some(({ start, end }) => start <= +date && +date < end)
  const minute = date.getHours() * 60 + date.getMinutes()
  return sleepRanges(c).some(({start, end}) => start <= minute && minute < end)
}
export function awakeHours(c) {
  let total = 0, until = 0
  for (const {start, end} of sleepRanges(c).sort((a, b) => a.start - b.start)) {
    total += Math.max(0, end - Math.max(start, until))
    until = Math.max(until, end)
  }
  return (1440 - total) / 60
}

// Start the evening turn while replies are still allowed. No catch-up after the window.
export function sleepGreeting(c, date = new Date()) {
  if (c.quietStart === c.quietEnd || quiet(c, date)) return
  const night = sleepPlan(c)?.find(w => w.kind === 'night')
  if (night) {
    if (night.start > +date && night.start - date <= 300_000) return '晚安'
    if (night.end <= +date && date - night.end < 300_000) return '早安'
    return
  }
  const minute = date.getHours() * 60 + date.getMinutes()
  const untilBed = (c.quietStart * 60 - minute + 1440) % 1440
  const sinceWake = minute - c.quietEnd * 60
  if (untilBed > 0 && untilBed <= 5) return '晚安'
  if (sinceWake >= 0 && sinceWake < 5) return '早安'
}

// Use one logical day even if the five-minute greeting window straddles midnight.
export function greetingDate(c, now, greeting) {
  const night = sleepPlan(c)?.find(w => w.kind === 'night')
  return new Date(night ? (greeting === '晚安' ? night.bed - 300_000 : night.wake) : now)
}

export function nightStart(c, now) {
  const plan = sleepPlan(c)
  if (plan) return plan.find(w => w.kind === 'night' && w.start <= now && now < w.end)?.start || 0
  const t = new Date(now), h = t.getHours(), a = c.quietStart, b = c.quietEnd
  if (a === b || !(a < b ? h >= a && h < b : h >= a || h < b)) return 0
  if (a > b && h < b) t.setDate(t.getDate() - 1)
  return t.setHours(a, 0, 0, 0)
}

// Only explicit calls extend a conversation. Background tasks still use quiet().
export function conversationAsleep(db, room) {
  return quiet(db.config) && !(db.awakeUntil?.get(room) > Date.now())
}
