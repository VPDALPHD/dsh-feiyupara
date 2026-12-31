import { day, secret, unstable } from './cues.js'
import { eligible } from './dream-store.js'
import { learningSource } from './memory-audit.js'

export function allowedPractice(db, room, uid) {
  return !!(room && uid && db.config.dream && db.config.learn && eligible(db, room, [uid]))
}

export function original(db, room, uid, id, now, actor = 'human') {
  const row = db.one('SELECT * FROM chat WHERE id=? AND room=?', id, room)
  if (
    !row ||
    !row.mid ||
    row.ts > now ||
    row.ts < now - db.config.retention * day ||
    secret.test(row.text) ||
    secret.test(row.nick || '')
  )
    return
  return learningSource(db, { room, uid, seq: id, mid: row.mid }, actor)
}

export function simpleSource(d) {
  return !(
    d.quoteId ||
    d.quoteUid ||
    d.replyMid ||
    d.imageNote ||
    d.voiceAsr ||
    d.photoCount ||
    d.txtAttachments ||
    d.forward ||
    d.memoryHidden ||
    d.noLearn ||
    d.replyRemoved
  )
}

function delivered(db, room, uid, trial, now) {
  const { reply, source, target } = trial
  if (!(reply > source && source > target)) return
  const sent = original(db, room, uid, reply, now, 'fish')
  const request = original(db, room, uid, source, now)
  const hit = original(db, room, uid, target, now)
  const d = db.detail(reply)
  if (
    !sent ||
    !/^-?\d+$/.test(sent.mid) ||
    !request ||
    !hit ||
    d.toUid !== uid ||
    d.source !== source ||
    d.merged > 1 ||
    d.phase !== 'QQ 已回执' ||
    !simpleSource(db.detail(target)) ||
    !simpleSource(db.detail(source)) ||
    hit.text.length < 4 ||
    hit.text.length > 240 ||
    unstable.test(hit.text) ||
    !sent.text.includes(hit.text) ||
    request.text.length > 190
  )
    return
  return { q: request.text, text: hit.text, mid: sent.mid }
}

// Tie a possibly verifiable result to what QQ actually acknowledged. Only
// the direct author's later, explicit judgement can turn it into feedback.
export function linkDelivery(db, methods, reply) {
  if (!reply || methods?.targets?.size !== 1) return
  const { room, uid, seq: source } = methods.request
  if (!allowedPractice(db, room, uid)) return
  const [target] = methods.targets
  if (delivered(db, room, uid, { reply, source, target }, Date.now()))
    db.run('INSERT OR IGNORE INTO method_trials(reply,source,target) VALUES(?,?,?)', reply, source, target)
}

const yes =
  /^(?:对(?:了)?[，, ]*)?(?:就是这(?:一)?(?:条|句)(?:原话|消息|记录)?|(?:你)?找对了(?:这(?:条|句))?)[！!。]*$/
const no =
  /^(?:不对[，, ]*)?(?:不是这(?:一)?(?:条|句)(?:原话|消息|记录)?|(?:你)?找错了(?:这(?:条|句))?)[！!。]*$/

export function judgments(db, now, scope) {
  if (!db.one('SELECT 1 FROM method_trials LIMIT 1')) return []
  const rows = db.all(
    `SELECT p.*,c.id,c.room,c.uid,c.ts,c.text,c.mid FROM method_trials p
    JOIN chat a ON a.id=p.source JOIN chat c ON c.room=a.room AND c.uid=a.uid AND c.id>p.reply
    JOIN dialogue d ON d.id=c.id AND json_extract(d.data,'$.quoteId')=p.reply
    WHERE c.mine=0 AND c.ts<=? AND c.ts>=? ` +
      (scope ? 'AND a.room=? AND a.uid=? ' : '') +
      'ORDER BY c.id DESC',
    now,
    now - db.config.retention * day,
    ...(scope ? [scope.room, scope.uid] : []),
  )
  const used = new Set(),
    out = []
  for (const r of rows) {
    const { room, uid, id, source, target, reply } = r
    const text = r.text.trim()
    if (used.has(reply) || (!yes.test(text) && !no.test(text)) || !allowedPractice(db, room, uid)) continue
    const detail = db.detail(id)
    if (
      detail.other ||
      detail.all ||
      detail.mentions?.length ||
      !detail.quoteMine ||
      detail.quoteUid !== room.split(':')[0] ||
      !learningSource(db, { ...r, seq: id })
    )
      continue
    const item = delivered(db, room, uid, r, now)
    if (!item || (detail.replyMid && String(detail.replyMid) !== item.mid)) continue
    used.add(reply)
    out.push({
      room,
      uid,
      q: item.q,
      text: item.text,
      ts: r.ts,
      confirmed: yes.test(text),
      links: [target, source, reply, id],
    })
  }
  return out
}
