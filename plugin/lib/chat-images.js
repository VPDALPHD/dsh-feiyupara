import { reportFailure } from './errors.js'
import { WAKE_MAX_IMAGES } from './image-limits.js'
import { Poster } from './poster.js'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync, unlinkSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { resolveVideoTools } from './video_tools.js'
import { mediaType } from './store.js'
import { qqBytes } from './media.js'
import { normalize } from './onebot.js'
import { targets } from './frequency.js'

const DAY = 86400000
const CAP = 2 * 1024 ** 3
const filename = (db, hash) => {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('图片标识无效')
  return join(db.home, 'chat-images', hash + '.thumb')
}
function remove(db, hash) {
  try {
    unlinkSync(filename(db, hash))
  } catch (err) {
    if (err.code !== 'ENOENT') return false
  }
  return true
}
// Store only the relation to a message in the chat DB. No signed QQ URLs or public file paths.
export function initPictures(db) {
  db.db.exec(`CREATE TABLE IF NOT EXISTS chat_pic_files(hash TEXT PRIMARY KEY, size INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS chat_pics(seq INTEGER, slot INTEGER, hash TEXT, ts INTEGER,
      PRIMARY KEY(seq,slot)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS chat_pic_hash ON chat_pics(hash,ts);
    CREATE INDEX IF NOT EXISTS chat_pic_age ON chat_pics(ts);
    CREATE TRIGGER IF NOT EXISTS drop_chat_pics AFTER DELETE ON chat
      BEGIN DELETE FROM chat_pics WHERE seq=old.id; END;`)
  // Clean up abandoned writes after a crash, ignoring everything outside this namespace.
  try {
    const root = join(db.home, 'chat-images')
    mkdirSync(root, { recursive: true, mode: 0o700 })
    const known = new Set(db.all('SELECT hash FROM chat_pic_files').map((x) => x.hash))
    for (const f of readdirSync(root)) {
      if (/^[a-f0-9]{64}\.(img|thumb)$/.test(f) && !known.has(f.slice(0, 64))) unlinkSync(join(root, f))
    }
  } catch {}
}
export function prunePictures(db, now = Date.now(), limit = CAP) {
  db.run('DELETE FROM chat_pics WHERE ts<=?', now - 30 * DAY)
  let total = db.one('SELECT coalesce(sum(size),0) n FROM chat_pic_files').n
  const candidates = db.all(
    `SELECT f.hash,f.size,max(p.ts) newest FROM chat_pic_files f
    LEFT JOIN chat_pics p ON f.hash=p.hash GROUP BY f.hash
    HAVING newest IS NULL OR ? > ? ORDER BY newest ASC`,
    total,
    limit,
  )
  for (const { hash, size, newest } of candidates) {
    if (newest != null && total <= limit) break
    db.run('DELETE FROM chat_pics WHERE hash=?', hash)
    if (remove(db, hash)) {
      db.run('DELETE FROM chat_pic_files WHERE hash=?', hash)
      total -= size
    }
  }
}
export function readPicture(db, room, id, slot = 0) {
  const row = db.one(
    `SELECT p.hash FROM chat_pics p JOIN chat c ON c.id=p.seq
    WHERE c.room=? AND c.id=? AND p.slot=? AND p.ts>?`,
    room,
    id,
    slot,
    Date.now() - 30 * DAY,
  )
  if (!row) return
  try {
    const bytes = readFileSync(filename(db, row.hash)),
      type = mediaType(bytes)
    if (type) return { type, bytes }
  } catch {}
}
export function readPictures(db, room, id, limit = WAKE_MAX_IMAGES) {
  const rows = db.all(
    `SELECT p.slot, p.hash FROM chat_pics p JOIN chat c ON c.id=p.seq
    WHERE c.room=? AND c.id=? AND p.ts>? ORDER BY p.slot ASC LIMIT ?`,
    room,
    id,
    Date.now() - 30 * DAY,
    Math.max(1, Number(limit) || WAKE_MAX_IMAGES),
  )
  const out = []
  for (const row of rows) {
    try {
      const bytes = readFileSync(filename(db, row.hash)),
        type = mediaType(bytes)
      if (type) out.push({ slot: row.slot, type, bytes })
    } catch {}
  }
  return out
}
export function thumbnail(bytes, signal, edge = 360) {
  const { ffmpeg } = resolveVideoTools()
  if (!ffmpeg || signal.aborted) return
  return new Promise((resolve) => {
    const child = spawn(
      ffmpeg,
      [
        '-hide_banner',
        '-v',
        'error',
        '-nostdin',
        '-protocol_whitelist',
        'pipe',
        '-threads',
        '1',
        '-f',
        'image2pipe',
        '-i',
        'pipe:0',
        '-frames:v',
        '1',
        '-vf',
        `scale=w='min(iw,${edge})':h='min(ih,${edge})':force_original_aspect_ratio=decrease:flags=area`,
        '-threads',
        '1',
        '-c:v',
        'libwebp',
        '-quality',
        '77',
        '-f',
        'webp',
        'pipe:1',
      ],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], signal, timeout: 5000 },
    )
    const data = []
    let n = 0
    child.stdout.on('data', (b) => {
      n += b.length
      if (n <= 512 * 1024) data.push(b)
      else child.kill()
    })
    child.stdin.on('error', () => {})
    child.on('error', () => resolve())
    child.on('close', (code) => {
      const b = Buffer.concat(data)
      resolve(!code && n <= 512 * 1024 && mediaType(b) === 'image/webp' ? b : null)
    })
    child.stdin.end(bytes)
  })
}
export class ChatImages {
  constructor(fish) {
    this.fish = fish
    this.db = fish.db
    this.ctrl = new AbortController()
    this.queue = []
    this.tasks = new Set()
    this.previews = new Map()
    this.recovery = new Map()
    this.fallback = Promise.resolve()
    this.migration = this.upgrade().catch(error => {
      reportFailure(this.db, '图片', '旧图片迁移未完成，下次启动重试', error, this.ctrl.signal)
    })
  }
  // Discard the former full-size cache only after a readable thumbnail exists.
  async upgrade() {
    const db = this.db
    for (const { hash } of db.all('SELECT hash FROM chat_pic_files')) {
      if (this.ctrl.signal.aborted || !db.db.isOpen) return
      try {
        const old = join(db.home, 'chat-images', hash + '.img')
        const file = filename(db, hash)
        if (!existsSync(old)) continue
        const original = readFileSync(old)
        if (createHash('sha256').update(original).digest('hex') !== hash) continue
        let small = existsSync(file) ? readFileSync(file) : null
        if (!small || !mediaType(small)) {
          small = await this.encode(hash, original)
          if (
            this.ctrl.signal.aborted ||
            !db.db.isOpen ||
            !db.one('SELECT 1 FROM chat_pics WHERE hash=?', hash)
          )
            continue
          writeFileSync(file, small, { mode: 0o600 })
        }
        db.run('UPDATE chat_pic_files SET size=? WHERE hash=?', small.length, hash)
        unlinkSync(old)
      } catch (error) {
        reportFailure(db, '图片', '旧图片缩略图转换未完成，下次启动重试', error, this.ctrl.signal)
      }
    }
  }
  async encode(hash, bytes) {
    if (this.previews.has(hash)) return this.previews.get(hash)
    const signal = this.ctrl.signal
    const task = (async () => {
      const small = await thumbnail(bytes, signal)
      if (small) return small
      signal.throwIfAborted()
      // Fall back to the existing local canvas decoder, never save an original.
      const render = this.fallback.then(async () => {
        signal.throwIfAborted()
        const decoder = new Poster(this.db.home, 'chat-thumbnail')
        try {
          return (await decoder.render({ bytes, type: mediaType(bytes) }, true)).bytes
        } finally {
          await decoder.close()
        }
      })
      this.fallback = render.catch(() => {})
      return render
    })().finally(() => this.previews.delete(hash))
    this.previews.set(hash, task)
    return task
  }
  valid(row) {
    const { db, ctrl } = this
    if (ctrl.signal.aborted || !db.db.isOpen) return false
    const [bot, ...rest] = row.room.split(':')
    return (
      targets(db.config).includes(rest.join(':')) &&
      !db.config.blocked.includes(row.uid) &&
      (!db.config.bot || db.config.bot === bot) &&
      !!db.one('SELECT 1 FROM chat WHERE id=? AND room=? AND ts>?', row.id, row.room, Date.now() - 30 * DAY)
    )
  }
  offer(seq, m) {
    if (!seq || !m.image) return
    const pics = m.chatPictures || m.pictures || [m.image]
    const row = { id: seq, room: m.room, uid: m.uid }
    this.db.explain(seq, { photoCount: pics.length, photoText: m.photoText ?? m.rawText ?? '' })
    const ready = []
    pics.forEach((pic, slot) => {
      const item = { row, slot, pic }
      if (slot < WAKE_MAX_IMAGES && pics.length > 1)
        ready.push(new Promise(done => { item.done = done }))
      this.queue.push(item)
    })
    if (ready.length) m.wakeThumbsReady = Promise.all(ready)
    this.pump()
  }
  pump() {
    while (this.queue.length && this.tasks.size < 3 && !this.ctrl.signal.aborted) {
      const item = this.queue.shift()
      const task = this.cache(item)
        .catch((error) => {
          if (
            !this.ctrl.signal.aborted &&
            this.db.db.isOpen &&
            Date.now() - (this.lastFailure || 0) > 60000
          ) {
            this.lastFailure = Date.now()
            reportFailure(this.db, '图片', '本次聊天图片缩略图生成失败', error, this.ctrl.signal)
          }
        })
        .finally(() => {
          item.done?.()
          this.tasks.delete(task)
          this.pump()
        })
      this.tasks.add(task)
    }
  }
  async cache({ row, slot, pic }) {
    if (!this.valid(row)) return
    const bytes = await qqBytes(pic, this.ctrl.signal)
    if (!this.valid(row)) return
    const hash = createHash('sha256').update(bytes).digest('hex')
    const db = this.db
    const file = filename(db, hash)
    let fresh = false
    if (!db.one('SELECT 1 FROM chat_pic_files WHERE hash=?', hash) || !existsSync(file)) {
      const small = await this.encode(hash, bytes)
      if (!this.valid(row)) return
      if (!db.one('SELECT 1 FROM chat_pic_files WHERE hash=?', hash) || !existsSync(file)) {
        writeFileSync(file, small, { mode: 0o600 })
        db.run('INSERT OR REPLACE INTO chat_pic_files VALUES(?,?)', hash, small.length)
        fresh = true
      }
    }
    db.run(
      'INSERT OR REPLACE INTO chat_pics(seq,slot,hash,ts) SELECT id,?,?,ts FROM chat WHERE room=? AND id=?',
      slot,
      hash,
      row.room,
      row.id,
    )
    if (fresh && db.one('SELECT sum(size) n FROM chat_pic_files').n > CAP) prunePictures(db)
  }
  // Ask the connected QQ account for the original message, never for a user-supplied URL.
  recover(room, id) {
    if (this.recovery.has(id)) return this.recovery.get(id)
    if (this.recovery.size >= 3) return
    const task = this.retrieve(room, id)
      .catch(error => {
        reportFailure(this.db, '图片', '聊天图片回查失败', error, this.ctrl.signal)
      })
      .finally(() => this.recovery.delete(id))
    this.recovery.set(id, task)
    return task
  }
  async retrieve(room, id) {
    const { bridge } = this.fish,
      db = this.db
    const row = db.one('SELECT * FROM chat WHERE room=? AND id=? AND mine=0', room, id)
    const { self, session, online } = bridge.status()
    if (
      !online ||
      !row ||
      !room.startsWith(self + ':') ||
      !this.valid(row) ||
      !/^-?\d+$/.test(row.mid) ||
      !(
        this.db.detail(id).photoCount ||
        this.db.detail(id).geometry ||
        /\[(?:图片|动画表情)\]/.test(row.text)
      )
    )
      return
    const raw = await bridge.action('get_msg', {
      message_id: Number.isSafeInteger(+row.mid) ? +row.mid : row.mid,
    })
    if (
      !raw ||
      String(raw.message_id) !== row.mid ||
      (raw.self_id != null && String(raw.self_id) !== self) ||
      !this.valid(row) ||
      bridge.status().session !== session
    )
      return
    const m = normalize({ ...raw, post_type: 'message', user_id: raw.user_id ?? raw.sender?.user_id }, self)
    if (!m?.image || m.room !== room || m.uid !== row.uid) return
    const pics = m.chatPictures || m.pictures
    db.explain(id, { photoCount: pics.length, photoText: m.photoText })
    let failure
    for (const [slot, pic] of pics.entries()) {
      if (!this.valid(row)) return
      if (!readPicture(db, room, id, slot))
        await this.cache({ row, slot, pic }).catch(error => { failure ??= error })
    }
    if (failure) throw failure
  }
  async recent(bot) {
    const db = this.db
    if (!db.config.reply || db.get('chatImageUpgrade:' + bot, false)) return
    const rows = db.all(
      `SELECT c.id,c.room FROM chat c JOIN dialogue d ON c.id=d.id
      WHERE c.mine=0 AND c.room LIKE ? AND c.ts>? AND json_extract(d.data,'$.geometry') IS NOT NULL
      AND json_extract(d.data,'$.art') IS NULL AND json_extract(d.data,'$.photoCount') IS NULL
      ORDER BY c.id DESC LIMIT 8`,
      bot + ':%',
      Date.now() - DAY,
    )
    for (const row of rows) {
      if (this.ctrl.signal.aborted || this.fish.bridge.self !== bot) return
      await this.recover(row.room, row.id)
    }
    if (!this.ctrl.signal.aborted && db.db.isOpen) db.set('chatImageUpgrade:' + bot, true)
  }
  async close() {
    this.ctrl.abort()
    this.queue.length = 0
    await Promise.allSettled([this.migration, ...this.tasks, ...this.recovery.values()])
  }
}
