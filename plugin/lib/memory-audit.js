import { randomUUID } from 'node:crypto'
import { allowed } from './config.js'

// Sight.caption appends an annotation after the incoming message is queued.
// A matching pair in chat and dialogue identifies which words came from vision.
export function imageParts(db, row) {
  if (!row.text) return
  const at = row.text.indexOf(' [图片描述 · ')
  if (at < 0) return
  const { caption, photoText } = db.detail(row.id)
  const body = row.text.slice(0, at).replaceAll('[图片]', '').trim()
  const words = typeof photoText === 'string' && body.includes(photoText) ? photoText : body
  const verified = caption && row.text.slice(at) === ' [图片描述 · ' + caption + ']'
  return { words, caption: verified ? caption : '' }
}

// Resolve a persisted source again at commit time. Model input and queued
// verdicts are snapshots, not permission to learn from an old conversation.
export function learningSource(db, item, actor = 'human') {
  const c = db.config
  const { seq, room, uid } = item
  if (!seq || !room || !uid || !c.memory || !c.learn || item.withdrawn || item.redirected ||
      item.noLearn || item.memoryHidden || item.poke || c.blocked.includes(uid) ||
      !db.canLearn(room) || seq <= db.contextStart(room)) return
  const [bot, ...target] = room.split(':')
  if ((c.bot && String(c.bot) !== bot) || !allowed(c, target.join(':')) ||
      (target[0] === 'p' && uid !== target[1])) return
  const row = db.one('SELECT * FROM chat WHERE id=? AND room=? AND mid=? AND mine=?',
    seq, room, String(item.mid), +(actor === 'fish'))
  if (!row || row.uid !== (actor === 'fish' ? bot : uid) ||
      ['管理','工作','观察','睡眠'].includes(row.reason)) return
  const d = db.detail(seq)
  if (d.noLearn || d.memoryHidden || d.replyRemoved || c.blocked.includes(d.quoteUid)) return
  // A quoted local message can be revoked between generation and commit.
  // Validate it, but never turn it into another source by proximity.
  const quote = d.quoteId || (!item.ref?.remote && item.ref?.id)
  if (quote) {
    const ref = db.one('SELECT * FROM chat WHERE id=? AND room=?', quote, room)
    const meta = db.detail(quote)
    if (!ref || quote >= seq || quote <= db.contextStart(room) || meta.memoryHidden || meta.noLearn ||
        ['管理','工作','观察','睡眠'].includes(ref.reason) || c.blocked.includes(ref.uid) ||
        (d.replyMid && ref.mid !== String(d.replyMid)) || (d.quoteUid && ref.uid !== d.quoteUid)) return
  }
  if (actor === 'fish' && d.source) {
    const input = db.one('SELECT uid FROM chat WHERE room=? AND id=? AND mine=0',room,d.source)
    const detail = db.detail(d.source)
    if (!input || d.source <= db.contextStart(room) || detail.noLearn || detail.memoryHidden ||
        c.blocked.includes(input.uid)) return
  }
  return row
}

// A single settlement per input. Keep the records on dialogue, so removing
// the source also removes its diagnostic. No prompts, summaries or QQ IDs.
export function memoryRound(round = randomUUID()) {
  return { round, main: new Map(), count: 0, state: '旁听', attempted: false }
}

export function recordAudit(db, item, trace, wake, classify) {
  const row = learningSource(db, item)
  if (!row) return
  const d = db.detail(item.seq)
  // Follow-up reviews can revisit an input. Keep the first settlement.
  if (d.memoryAudit) return
  const current = trace.main.get(item.seq)
  const main = current?.size ? '已写' : trace.error ? '失败' : current || trace.ambiguous ? '被拒'
    : trace.count ? '未覆盖' : trace.attempted ? '未提取' : '未出场'
  const state = trace.state
  const other = [...trace.main].some(([seq, ids]) => seq !== item.seq && ids.size)
  const kinds = d.savedNote ? db.all(`SELECT DISTINCT n.kind FROM memory_sources s JOIN notes n ON n.id=s.noteId
    WHERE s.room=? AND s.seq=? AND s.mid=? AND n.actor='human'`,row.room,row.id,row.mid).map(x=>x.kind) : []
  const rawKind = classify(imageParts(db, row)?.words ?? row.text)
  const audit = {
    v: 1, at: Date.now(), round: trace.round, batch: item.memoryBatch, state, main, wake, otherMain: other,
    rawKind, kinds, kindDiff: kinds.some(kind=>kind !== rawKind),
    ambiguous: !!trace.ambiguous, failedReply: state === '回复失败',
  }
  db.explain(item.seq, { memoryAudit: audit })
}
