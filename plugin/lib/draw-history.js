import { readPicture, thumbnail } from './chat-images.js'
import { check } from './config.js'
import { imageBytes, dataUrl } from './draw-api.js'
import { transaction } from './ledger.js'

const insert =
  'INSERT INTO drawing_history(ts,kind,provider,model,refs,description,prompt,thumb,original,room,sentAt) VALUES(?,?,?,?,?,?,?,?,?,?,?)'

// Only extract the image instruction. Drafts also contain unrelated conversation and memory.
function oldDescription(draft) {
  const line = String(draft || '').match(
    /^[ \t]*[@＠]?[ \t]*(?:【生图】|(?:selfie|gen_image)\s*(?:[(（][^()（）\r\n]*[)）])?\s*[=＝])([^\r\n]*)/im,
  )
  if (!line) return ''
  const text = line[1].split(/[」【]/)[0].trim()
  return (
    line[0].includes('【生图】')
      ? text.replace(
          /^(?:(?:ark|火山方舟|火山|seedream|google|谷歌|nano\s*banana|openai|gpt\s*image|随机|random)?\s*[|｜]\s*)?(?:[\d,，、 #]*[|｜]\s*)?/i,
          '',
        )
      : text
  )
    .trim()
    .slice(0, 1600)
}

// Match an old drawing only to a unique instruction in its generation window.
// A voice or text receipt in the same turn is not an image receipt.
function upgradeHistory(db) {
  const columns = db.all('PRAGMA table_info(drawing_history)')
  if (!columns.some(c => c.name === 'sendError')) db.run('ALTER TABLE drawing_history ADD COLUMN sendError TEXT')
  if (columns.some(c => c.name === 'room')) return
  transaction(db, () => {
    db.run('ALTER TABLE drawing_history ADD COLUMN room TEXT')
    db.run('ALTER TABLE drawing_history ADD COLUMN sentAt INTEGER')
    const pictures = db.all("SELECT id,ts,kind,description,original IS NULL legacy FROM drawing_history WHERE kind!='测试'")
    for (const pic of pictures) {
      const nearby = db.all(`SELECT c.id,c.ts,c.room,c.mine,c.mid,d.data FROM chat c JOIN dialogue d USING(id)
        WHERE c.ts BETWEEN ? AND ? AND (json_extract(d.data,'$.modelDraft') IS NOT NULL
        OR json_extract(d.data,'$.generated') IS NOT NULL)`, pic.ts - 600000, pic.ts + 600000)
        .map(r => ({ ...r, meta: JSON.parse(r.data) }))
      const kind = pic.kind === '主动自拍' ? '自拍' : pic.kind
      const matches = nearby.filter(r => pic.legacy
        ? r.mine && r.ts === pic.ts && r.meta.generated === kind
        : pic.description && oldDescription(r.meta.modelDraft) === pic.description)
      if (matches.length !== 1) continue
      const [source] = matches
      const receipts = nearby.filter(r => r.room === source.room && r.mine && r.ts >= pic.ts &&
        r.meta.generated === kind && /^-?\d+$/.test(r.mid) &&
        (r.id === source.id || r.meta.source === source.id ||
          (source.meta.round && r.meta.round === source.meta.round)))
      db.run('UPDATE drawing_history SET room=?,sentAt=? WHERE id=?',
        source.room, receipts.length === 1 ? receipts[0].ts : null, pic.id)
    }
  })
}

function destination(db, room) {
  if (!room) return ''
  const [bot, type, id] = room.split(':')
  const name = db.one('SELECT name FROM contacts WHERE bot=? AND target=?', bot, type + ':' + id)?.name ||
    (type === 'p' && db.one('SELECT nick FROM chat WHERE room=? AND mine=0 ORDER BY id DESC LIMIT 1', room)?.nick)
  return (type === 'g' ? '群聊' : '私聊') + ' · ' + (name ? name + '（' + id + '）' : id)
}

// Use the visible QQ transcript, including our own receipts that persistent sessions skip.
export async function recentDrawing(db, room, history, text, signal, now = Date.now()) {
  const tail = history.slice(-10)
  const feedback = /画|图|成品|自拍|人设|重抽|重来|长相|长啥|像我|像你|看得见|看不见|看不到|^[？?！!\s]+$/.test(text)
  for (const row of tail.reverse()) {
    if (row.ts < now - 15 * 60000) break
    if (!row.mine) continue
    const meta = db.detail(row.id)
    if (!meta.generated) {
      if (!feedback) break
      continue
    }
    if (row.room !== room || meta.memoryHidden || row.id <= db.contextStart(room) || !/^-?\d+$/.test(row.mid)) return
    // Prefer a readable preview of the finished image. Older receipts only have the chat timestamp.
    const saved = db.one(
      'SELECT original FROM drawing_history WHERE room=? AND sentAt=? AND (? IS NULL OR id=?)',
      room, row.ts, meta.drawingId ?? null, meta.drawingId ?? null,
    )
    const original = saved?.original && Buffer.from(saved.original)
    const preview = original && await thumbnail(original, signal, 1024)
    if (signal.aborted || !db.db.isOpen || row.id <= db.contextStart(room)) return
    const live = db.detail(row.id)
    if (live.memoryHidden || !live.generated) return
    const bytes = preview || readPicture(db, room, row.id)?.bytes || original
    if (!bytes) return
    const refs = meta.drawingRefs || (meta.referenceIds || []).map(id => {
      const who = db.one('SELECT who FROM drawing_refs WHERE id=?', id)?.who
      return id + '号' + (who ? '（' + who + '）' : '')
    })
    const kind = meta.generated === '自拍' ? '自拍' : '成图'
    const label = '你在本会话发出的' + kind + '（消息 ' + row.id + '）' +
      (refs.length ? '，生成时参考了' + refs.join('、') : '') + '。请根据实际画面回应'
    return { id: row.id, bytes, label, unavailable: '你之前发送的' + kind + '本轮未能加载' }
  }
}

export function markDrawingFailed(db, id, room, reason) {
  if (!id) return
  try {
    db.run('UPDATE drawing_history SET sendError=? WHERE id=? AND room=? AND sentAt IS NULL', reason, id, room)
  } catch (e) {
    db.log('生图历史', '记录发送失败原因出错：' + e.message, true)
  }
}

export function markDrawingSent(db, id, room, seq) {
  if (!id) return
  try {
    db.run('UPDATE drawing_history SET sentAt=(SELECT ts FROM chat WHERE id=? AND room=?) WHERE id=? AND room=?',
      seq, room, id, room)
  } catch (e) {
    db.log('生图历史', '记录发送时间失败：' + e.message, true)
  }
}

export function initDrawHistory(db) {
  if (db.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='drawing_history'")) return upgradeHistory(db)
  transaction(db, () => {
    db.run(`CREATE TABLE drawing_history(
      id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, kind TEXT NOT NULL,
      provider TEXT, model TEXT, refs TEXT, description TEXT, prompt TEXT, thumb BLOB, original BLOB, room TEXT, sentAt INTEGER, sendError TEXT)`)
    // Import once, before the first new generation. Chat only cached reduced copies.
    const rows = db.all(`SELECT c.id,c.ts,c.room,c.mid,d.data FROM chat c JOIN dialogue d ON d.id=c.id
      WHERE c.mine=1 AND json_extract(d.data,'$.generated') IS NOT NULL ORDER BY c.id`)
    for (const row of rows) {
      const m = JSON.parse(row.data)
      const source = m.source && db.one('SELECT id FROM chat WHERE id=? AND room=?', m.source, row.room)
      const draft = m.modelDraft || (source && db.detail(source.id).modelDraft)
      const pic = readPicture(db, row.room, row.id)
      db.run(
        insert,
        row.ts,
        m.generated,
        m.drawProvider || '',
        m.drawModel || '',
        (m.referenceIds || []).join(', '),
        oldDescription(draft),
        null,
        pic?.bytes || null,
        null,
        row.room,
        /^-?\d+$/.test(row.mid) ? row.ts : null,
      )
    }
  })
}

export function archiveDrawing(db, cfg, kind, refs, description, image, room = null) {
  try {
    const result = db.run(
      insert,
      Date.now(),
      kind,
      cfg.provider,
      cfg.model,
      refs.map((r) => r.id).join(', '),
      description,
      image.prompt,
      null,
      image.bytes,
      room,
      null,
    )
    return Number(result.lastInsertRowid)
  } catch (e) {
    // A storage failure must not lose a paid generation or trigger another API request.
    db.log('生图历史', '保存失败：' + e.message, true)
  }
}

export async function drawingHistory(db, p, signal) {
  if (p.op === 'drawHistory') {
    const page = Math.max(0, Math.trunc(Number(p.page) || 0))
    const q = String(p.query || '')
      .trim()
      .slice(0, 160)
    const where = q
      ? " WHERE instr(lower(kind||' '||provider||' '||model||' '||description||' '||coalesce(prompt,'')),lower(?))>0"
      : ''
    const args = q ? [q] : []
    const total = db.one('SELECT count(*) n FROM drawing_history' + where, ...args).n
    const index = Math.min(page, Math.max(0, Math.ceil(total / 9) - 1))
    const rows = db.all(
      `SELECT id,ts,kind,provider,model,refs,description,prompt,room,sentAt,sendError,
      original IS NULL legacy, (original IS NOT NULL OR thumb IS NOT NULL) hasImage
      FROM drawing_history` +
        where +
        ' ORDER BY id DESC LIMIT 9 OFFSET ?',
      ...args,
      index * 9,
    )
    for (const row of rows) row.destination = destination(db, row.room)
    return { rows, total, page: index, pages: Math.ceil(total / 9) }
  }
  const id = Number(p.id)
  if (p.op === 'drawHistoryDelete') {
    db.run('DELETE FROM drawing_history WHERE id=?', id)
    return true
  }
  const cached = db.one('SELECT thumb,original IS NULL legacy FROM drawing_history WHERE id=?', id)
  check(cached, '这条生图历史已删除')
  if ((p.small || cached.legacy) && cached.thumb) return dataUrl(imageBytes(Buffer.from(cached.thumb)))
  check(!cached.legacy, '旧图缓存已过期')
  const bytes = Buffer.from(db.one('SELECT original FROM drawing_history WHERE id=?', id).original)
  if (p.small) {
    const small = await thumbnail(bytes, signal || AbortSignal.timeout(6000), 280)
    if (small) {
      db.run('UPDATE drawing_history SET thumb=? WHERE id=?', small, id)
      return dataUrl(imageBytes(small))
    }
  }
  return dataUrl(imageBytes(bytes))
}
