import { check } from './config.js'
import { digest } from './catalog.js'
import { normalize } from './onebot.js'
import { qqBytes } from './media.js'
import { declinesCollection } from './reunion.js'

// offset counts original pictures, not messages. A quoted message never falls back to an unrelated photo.
export async function historicalSticker(fish, current, { offset = 1, quoted = false }, signal) {
  const { db, bridge } = fish
  const { owner } = db.config,
    room = current.room,
    session = bridge.session
  check(
    owner &&
      current.uid === owner &&
      room === bridge.self + ':p:' + owner &&
      db.canRead(room) &&
      !declinesCollection(current) &&
      (!quoted || current.reply),
    '仅可读取主人本私聊的有效图片',
  )
  const row = db.one(
    "SELECT c.id,c.mid,c.ts,c.text,p.slot,p.hash FROM chat c JOIN chat_pics p ON p.seq=c.id LEFT JOIN dialogue d ON d.id=c.id WHERE c.room=? AND c.uid=? AND c.mine=0 AND c.id>? AND c.id<? AND c.reason NOT IN ('管理','工作','观察') AND COALESCE(json_extract(d.data,'$.memoryHidden'),0)=0 AND (?='' OR c.mid=?) ORDER BY c.id DESC,p.slot ASC LIMIT 1 OFFSET ?",
    room,
    owner,
    db.contextStart(room),
    current.seq,
    quoted ? current.reply : '',
    quoted ? current.reply : '',
    offset - 1,
  )
  check(row && /^-?\d+$/.test(row.mid) && !declinesCollection(row), '未找到可用的历史图片')
  const raw = await bridge.action('get_msg', {
    message_id: Number.isSafeInteger(+row.mid) ? +row.mid : row.mid,
  })
  signal.throwIfAborted()
  check(
    raw && String(raw.message_id) === row.mid && (raw.self_id == null || String(raw.self_id) === bridge.self),
    '原消息不可用',
  )
  const m = normalize(
    { ...raw, post_type: 'message', user_id: raw.user_id ?? raw.sender?.user_id },
    bridge.self,
  )
  check(m?.room === room && m.uid === owner && !declinesCollection(m), '原消息已变化')
  m.seq = row.id
  const pic = (m.chatPictures || m.pictures)?.[row.slot]
  check(pic, '原图已不可用')
  const bytes = await qqBytes(pic, signal)
  check(bytes && digest(bytes) === row.hash, '原图指纹不符，请重新发送')
  const sheet = await fish.still(Buffer.from(bytes), signal)
  signal.throwIfAborted()
  check(session === bridge.session && fish.collector.valid({ m }) && db.canRead(room), '来源已失效')
  return { m, pic, index: row.slot, bytes, hash: row.hash, sheet, ts: row.ts }
}
