/** Local dates, absolute deadlines, and experience-weighted elapsed time. */

export const DAY = 86400

function pad2(n) {
  return String(n).padStart(2, '0')
}

export function formatLocalDate(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function formatLocalDateTime(d) {
  return `${formatLocalDate(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** Return YYYY-MM-DD for a Date with local day-cut hour (hours < cut belong to previous day). */
export function journalDay(at = new Date(), cut = 0) {
  const d = new Date(at.getTime())
  if (d.getHours() < cut) {
    d.setDate(d.getDate() - 1)
  }
  return formatLocalDate(d)
}

/** Return [startDate, endDate] in local time for a journal day string YYYY-MM-DD. */
export function dayBounds(day, cut = 0) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || '').trim())
  if (!m) {
    const now = new Date()
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), cut, 0, 0, 0)
    const end = new Date(start.getTime() + DAY * 1000)
    return [start, end]
  }
  const start = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), cut, 0, 0, 0)
  const end = new Date(start.getTime())
  end.setDate(end.getDate() + 1)
  return [start, end]
}

/** Return the most recent scheduled instant at local `hour:00:00`, including a missed night. */
export function dailySlot(at = new Date(), hour = 21) {
  const slot = new Date(at.getFullYear(), at.getMonth(), at.getDate(), hour, 0, 0, 0)
  if (slot.getTime() > at.getTime()) {
    slot.setDate(slot.getDate() - 1)
  }
  return slot
}

function bisectRight(arr, x) {
  let lo = 0
  let hi = arr.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (arr[mid] <= x) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** Integrate active minutes after learning, preserving pre-upgrade ages. */
export class Experience {
  constructor(since, minutes) {
    this.since = Number(since) || 0
    this.times = []
    this.total = [0.0]
    let lastDay = null
    let count = 0
    for (const row of minutes || []) {
      const at = Array.isArray(row) ? Number(row[0]) : Number(row.at)
      const day = Array.isArray(row) ? String(row[1]) : String(row.day)
      if (day !== lastDay) {
        count = 0
        lastDay = day
      }
      // 32 distinct minutes count as one day, 128 as two.
      const increment = Math.sqrt((count + 1) / 32) - Math.sqrt(count / 32)
      count += 1
      this.times.push(at)
      this.total.push(this.total[this.total.length - 1] + increment)
    }
  }

  /** Return effective idle seconds between two Unix timestamps (seconds). */
  elapsed(start, end) {
    if (start >= end) return 0.0
    const boundary = Math.min(end, Math.max(start, this.since))
    const active =
      this.total[bisectRight(this.times, end)] - this.total[bisectRight(this.times, boundary)]
    return boundary - start + 0.6 * (end - boundary) + 0.4 * DAY * active
  }
}
