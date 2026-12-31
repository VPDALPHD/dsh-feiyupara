import { day, unstable } from './cues.js'
import { digest } from './dream-source.js'
import { nightNotes } from './dream-evidence.js'
import { transaction } from './ledger.js'
import { practice, distinctExamples } from './method-text.js'
import { allowedPractice, original, simpleSource, judgments } from './method-feedback.js'

export const methodVersion = 2
const key = (room, uid) => digest([room, uid])
const sign = (scope, night, examples, programs) => digest([methodVersion, scope, night, examples, programs])

export function practiceGroups(db, batch, night, feedback = []) {
  const groups = new Map()
  const add = (x) => {
    const scope = key(x.room, x.uid)
    if (!groups.has(scope)) groups.set(scope, [])
    groups.get(scope).push(x)
  }
  for (const n of batch.byId.values()) {
    const { room, uid } = n
    if (
      n.invalid ||
      n.revision ||
      n.others ||
      n.subject !== uid ||
      n.audience !== 'room' ||
      !['自述', '经历'].includes(n.nature) ||
      n.sources.length !== 1 ||
      n.seqs.length !== 1 ||
      n.sources[0].sourceQuote ||
      unstable.test(n.text) ||
      !allowedPractice(db, room, uid)
    )
      continue
    const seq = n.sources[0].id
    if (!simpleSource(db.detail(seq))) continue
    const row = original(db, room, uid, seq, night)
    if (!row || row.text.length > 240 || unstable.test(row.text)) continue
    add({ room, uid, q: n.text, text: row.text, ts: n.confirmedAt, note: n.id, links: [seq] })
  }
  for (const x of feedback) if (x.ts < night) add(x)
  for (const [scope, items] of groups) {
    // A rejection ends this run of evidence. Rebuild from later independent experiences only.
    let since = 0
    for (const x of items) if (x.confirmed === false) since = Math.max(since, x.ts)
    const clean = items.filter((x) => x.ts > since).sort((a, b) => a.ts - b.ts || a.links[0] - b.links[0])
    groups.set(scope, distinctExamples(clean))
  }
  return groups
}

export function learnMethods(db, batch, night) {
  const feedback = judgments(db, night - 1)
  const groups = practiceGroups(db, batch, night, feedback)
  const stats = {
    version: methodVersion,
    examples: 0,
    approved: feedback.filter((x) => x.confirmed).length,
    rejected: feedback.filter((x) => !x.confirmed).length,
    ready: 0,
  }
  return transaction(db, () => {
    db.run('DELETE FROM dream_methods')
    for (const [scope, items] of groups) {
      stats.examples += items.length
      if (items.length < 5) continue
      const { programs, train, validation } = practice(items)
      if (!programs.length) continue
      db.run(
        'INSERT INTO dream_methods(scope,night,stamp,programs,scores) VALUES(?,?,?,?,?)',
        scope,
        night,
        sign(scope, night, items, programs),
        JSON.stringify(programs),
        JSON.stringify({ train, validation }),
      )
      for (const item of items)
        for (const seq of item.links)
          db.run(
            'INSERT OR IGNORE INTO method_evidence(scope,seq,note) VALUES(?,?,?)',
            scope,
            seq,
            item.note || 0,
          )
      stats.ready++
    }
    return stats
  })
}

// Re-open the actual teaching and check sources. This also covers changes to
// permissions, source text, alias binding, and corrections after the last sleep.
export function activeMethod(db, room, uid, now = Date.now()) {
  if (!allowedPractice(db, room, uid)) return
  const scope = key(room, uid)
  const stored = db.one('SELECT * FROM dream_methods WHERE scope=?', scope)
  if (!stored || stored.night > now || now - stored.night > 2 * day) return
  const { night, stamp } = stored
  const links = db.all('SELECT note,seq FROM method_evidence WHERE scope=?', scope)
  const ids = links.filter((x) => x.note).map((x) => x.note)
  const feedback = judgments(db, now, { room, uid })
  if (feedback.some((x) => !x.confirmed && x.ts >= night)) return
  const batch = nightNotes(db, night, ids)
  const items = practiceGroups(db, batch, night, feedback).get(scope)
  if (
    !items?.length ||
    db.one(
      'SELECT 1 FROM chat WHERE id IN (SELECT value FROM json_each(?)) AND ts<? LIMIT 1',
      JSON.stringify(links.map((x) => x.seq)),
      now - db.config.retention * day,
    )
  )
    return
  const programs = JSON.parse(stored.programs)
  if (stamp !== sign(scope, night, items, programs)) return
  return { programs, stamp, seqs: links.map((x) => x.seq) }
}
