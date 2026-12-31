import { reportFallback } from './errors.js'
import { readPicture } from './chat-images.js'
import { createHash } from 'node:crypto'
import { clean } from './config.js'
import { secret } from './cues.js'
import { mediaType } from './store.js'
import { qqBytes, fetchQqVideo, clip } from './media.js'
import { setTimeout as delay } from 'node:timers/promises'

const identityQuestion = /是你|像你|认出|本人|自设|是谁|像谁|认得|画的你|你自己|哪位是|哪个是|合照|全家福/
const portraitFollowup = /^(?:这|那|这个|那个|这里面|这几位|她们?|他们?)?(?:都?是谁|认得吗|像谁|哪[个位]是你|就是你)[呀啊呢吗吧？?！!。]*$/
const explicit =
  /是不是你|是你吗|像不像你|像你吗|认出自己|图片|动图|照片|相片|表情包|画面|截图|这张|上面那张|前面那张|刚才那张|看得清|上面写|看(?:下|看|一下)?(?:这个|这幅|这张|那张|上面|图)|拍得怎么样|几只|画的什么|写的什么|识别|这是什么|这个报错/
const videoExplicit =
  /视频|短片|片段|合集|剪辑|配乐|BGM|bgm|片子|这个视频|那视频|上面那个|刚才那个|评价|点评|看(?:下|看|一下)(?:这个|那个|上面|视频)?|怎么看|啥内容|讲的啥|讲啥|演的啥|说了啥|什么内容|笑死|抽象|发癫|难绷|整活/
// Implicit references require adjacency. A direct quote always wins.
const followQuestion =
  /^(?:你们?(?:觉得|说|看)?)?(?:这|那|这个|那个|这事|上面这个|刚才那个)?(?:到底|真的?)?(?:是?真的?|真的假的|真假|是真是假|是?假的?|是?p的?|是?(?:合成|摆拍|AI生成|AI画)的?|可信|靠谱|可能|合理|能信|是啥|是啥意思|是怎么回事|什么情况|什么鬼|什么意思|怎么看|咋看|怎么样|好看|能用|可行|对不对|对吗|能不能信)[吗嘛么不呢啊呀吧诶]*$/iu
function followsImage(text, c) {
  let line = text.replace(/[\s，,。.!！?？~～…]/g, '')
  for (const name of [c.name, ...(c.aliases || [])].filter(Boolean).sort((a, b) => b.length - a.length)) {
    if (line.startsWith(name)) {
      line = line.slice(name.length)
      break
    }
  }
  return followQuestion.test(line) || portraitFollowup.test(line)
}
export function dimensions(data, type) {
  try {
    if (type === 'image/png') return [data.readUInt32BE(16), data.readUInt32BE(20)]
    if (type === 'image/gif') return [data.readUInt16LE(6), data.readUInt16LE(8)]
    if (type === 'image/webp' && data.toString('ascii', 12, 16) === 'VP8X')
      return [1 + data.readUIntLE(24, 3), 1 + data.readUIntLE(27, 3)]
    if (type === 'image/webp' && data.toString('ascii', 12, 16) === 'VP8 ')
      return [data.readUInt16LE(26) & 16383, data.readUInt16LE(28) & 16383]
    if (type === 'image/webp' && data.toString('ascii', 12, 16) === 'VP8L') {
      const bits = data.readUInt32LE(21)
      return [(bits & 16383) + 1, ((bits >>> 14) & 16383) + 1]
    }
    if (type === 'image/jpeg') {
      for (let i = 2; i + 10 < data.length && i < 262144;) {
        if (data[i++] !== 255) break
        const code = data[i++]
        if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(code))
          return [data.readUInt16BE(i + 5), data.readUInt16BE(i + 3)]
        if (code === 217 || code === 218) break
        const size = data.readUInt16BE(i)
        if (size < 2) break
        i += size
      }
    }
  } catch {}
  return []
}
export function geometry(data) {
  const type = mediaType(data)
  const [w, h] = dimensions(data, type)
  const name =
    type === 'image/gif'
      ? 'GIF 动图'
      : !w || !h
        ? '图片'
        : h >= w * 2
          ? '竖向长图'
          : w >= h * 1.6
            ? '横向宽图'
            : Math.abs(w - h) < w * 0.15
              ? '方图'
              : '图片'
  return name + (w && h ? ' ' + w + '×' + h : '')
}
export const needsSight = (m) => !m.group || m.imageOnly || explicit.test(m.rawText ?? m.text)
export class Sight {
  constructor(fish) {
    this.fish = fish
    this.db = fish.db
    this.entries = new Map()
    this.videos = new Map()
    this.videoCache = new Map()
    this.queue = []
    this.running = new Set()
  }
  prune() {
    let total = 0
    const now = Date.now()
    for (const [seq, e] of [...this.entries].reverse()) {
      total += (e.preview?.length || e.animated?.length || 0) + (e.inlineBytes || 0)
      if (
        e.at < now - 6 * 60000 ||
        total > 12 * 1024 ** 2 ||
        (this.entries.size > 30 && seq === this.entries.keys().next().value)
      )
        this.drop(seq)
    }
    for (const [seq, v] of this.videos) {
      if (v.at < now - 15 * 60000 || this.videos.size > 40) this.videos.delete(seq)
    }
    for (const [hash, item] of this.videoCache) {
      if (item.at < now - 30 * 60000 || this.videoCache.size > 12) this.videoCache.delete(hash)
    }
  }
  drop(seq) {
    const e = this.entries.get(seq)
    if (!e) return
    e.ctrl.abort()
    e.done()
    this.entries.delete(seq)
    this.queue = this.queue.filter((x) => x.seq !== seq)
  }
  cancel(room, mid) {
    for (const [id, x] of this.entries)
      if (!room || (x.room === room && (!mid || x.mid === mid))) this.drop(id)
    for (const [id, v] of this.videos)
      if (!room || (v.room === room && (!mid || v.mid === mid))) this.videos.delete(id)
  }
  offer(m) {
    const c = this.db.config
    if (m.video && c.video && m.seq) {
      this.prune()
      this.videos.set(m.seq, {
        seq: m.seq,
        uid: m.uid,
        room: m.room,
        mid: m.mid,
        at: Date.now(),
        video: m.video,
        base: m.text,
      })
      const meta = {}
      for (const k of ['file', 'file_id', 'fileId', 'url', 'path']) {
        if (typeof m.video[k] === 'string' && m.video[k] && !m.video[k].startsWith('base64://'))
          meta[k] = clean(m.video[k], 500)
      }
      if (Object.keys(meta).length) this.db.explain(m.seq, { videoMeta: meta })
    }
    if (!m.image || !c.images || !m.seq) return
    this.prune()
    const e = {
      seq: m.seq,
      uid: m.uid,
      room: m.room,
      mid: m.mid,
      at: Date.now(),
      ctrl: new AbortController(),
      base: m.text,
      // Reuse QQ descriptors for recent albums. No original files on disk.
      pictures: m.pictures || [m.image],
    }
    e.inlineBytes = e.pictures.reduce((n, p) => n + (p?.file?.startsWith?.('base64://') ? p.file.length : 0), 0)
    e.ready = m.reading = new Promise((ok) => {
      e.done = ok
    })
    this.entries.set(m.seq, e)
    const job = { seq: m.seq, m, e }
    if (needsSight(m) && (m.at || !m.group || m.ref?.mine)) this.queue.unshift(job)
    else this.queue.push(job)
    this.pump()
  }
  pump() {
    while (this.queue.length && this.running.size < 3) {
      const { m, e } = this.queue.shift()
      if (e.ctrl.signal.aborted) continue
      const task = this.read(m, e)
        .catch(error => {
          if (!this.fish.alive) return
          if (e.preview && this.db.config.chatVision)
            reportFallback(this.db, '图片', '视觉转述未完成，保留可读图像', error, e.ctrl.signal)
          else if (!e.preview)
            reportFallback(this.db, '图片', '预读失败，本轮保留消息和图片标记', error, e.ctrl.signal)
        })
        .finally(() => {
          this.running.delete(task)
          e.done()
          this.prune()
          this.pump()
        })
      this.running.add(task)
    }
  }
  live(e) {
    return (
      !e.ctrl.signal.aborted &&
      this.fish.alive &&
      this.db.db.isOpen &&
      e.seq>this.db.contextStart(e.room) && !this.db.detail(e.seq).memoryHidden &&
      !!this.db.one('SELECT 1 FROM chat WHERE id=? AND room=?', e.seq, e.room)
    )
  }
  caption(seq, desc) {
    const e = this.entries.get(seq)
    if (!e || !this.live(e) || e.annotation || typeof desc !== 'string' || secret.test(desc)) return
    const s = clean(desc, 220)
    if (!s || /无法看|看不到|无法读|看不清|没有可读/.test(s)) return
    e.annotation = ' [图片描述 · ' + s + ']'
    this.db.run('UPDATE chat SET text=? WHERE id=?', clean(e.base + e.annotation, 1800), e.seq)
    this.db.explain(e.seq, { caption: s })
    return e.annotation
  }
  async read(m, e) {
    const c = this.db.config
    const signal = AbortSignal.any([e.ctrl.signal, AbortSignal.timeout(c.chatVision ? 12000 : 6500)])
    const bytes = await qqBytes(m.image, signal)
    if (!this.live(e)) return
    if (bytes.length < 1536 * 1024) m.cached = bytes
    m.annotation = e.annotation = this.fish.understand(m, bytes)
    if (m.annotation) return
    e.geometry = m.geometry = geometry(bytes)
    this.db.explain(e.seq, { geometry: e.geometry })
    // During unrelated group chatter do not launch a browser just to decode an unknown animation.
    if (
      !c.chatVision &&
      m.group &&
      !m.at &&
      !m.ref?.mine &&
      !m.rule &&
      ['image/gif', 'image/webp'].includes(mediaType(bytes))
    ) {
      if (bytes.length <= 2 * 1024 ** 2) e.animated = bytes
      return
    }
    const sheet = await this.fish.still(bytes, signal)
    if (!this.live(e)) return
    if (sheet.bytes.length <= 2 * 1024 ** 2) m.preview = e.preview = sheet.bytes
    m.frames = sheet.frames
    if (!c.chatVision) return
    const desc = await this.fish.semantic.describe(sheet.bytes, signal, m.rawText || m.text)
    if (!signal.aborted && this.live(e)) m.annotation = this.caption(e.seq, desc) || e.annotation
  }
  source(m) {
    if (m.image || !this.db.config.images || !m.uid || !m.seq) return
    const text = m.rawText ?? m.text ?? ''
    const implicit = !m.reply && !explicit.test(text)
    if (implicit && !followsImage(text, this.db.config)) return
    this.prune()
    const e = [...this.entries.values()]
      .reverse()
      .find(
        (e) =>
          e.room === m.room &&
          e.seq < m.seq &&
          !this.db.config.blocked.includes(e.uid) &&
          (m.reply ? e.mid === m.reply : e.uid === m.uid && e.at > Date.now() - 3 * 60000),
      )
    if (!e || !this.live(e)) return
    if (!m.reply && !this.db.history(m.room,m.seq-1).some(row=>row.id===e.seq))return
    if (
      implicit &&
      ((m.arrivedAt || Date.now()) - e.at > 60000 ||
        this.db.one('SELECT id FROM chat WHERE room=? AND id<? ORDER BY id DESC LIMIT 1', m.room, m.seq)
          ?.id !== e.seq)
    )
      return
    return e
  }
  // Read chat media only on a same-room quote or a relevant follow-up inside
  // the configured history window. Never fetch old QQ messages on a model turn.
  async cachedPrevious(m, signal, seq) {
    const db=this.db
    if (!db.config.images || !m.seq || !m.uid || m.image || !db.db?.isOpen) return
    const text=m.rawText ?? m.text ?? ''
    const implicit=!m.reply && !explicit.test(text)
    if (implicit && !followsImage(text,db.config)) return
    const row=m.reply
      ? db.one("SELECT id,uid,ts FROM chat WHERE room=? AND mid=? AND id>? AND id<? AND mine=0 AND reason NOT IN ('工作','管理')",m.room,m.reply,db.contextStart(m.room),m.seq)
      : db.history(m.room,m.seq-1).filter(x=>x.uid===m.uid && !x.mine && x.ts>Date.now()-(implicit?1:5)*60000)
          .reverse().find(x=>x.photoCount || x.geometry || /\[(?:图片|动画表情)\]/.test(x.text))
    if(!row || (seq && row.id!==seq) || db.config.blocked.includes(row.uid))return
    if(implicit && ((m.arrivedAt||Date.now())-row.ts>60000 ||
      db.one('SELECT id FROM chat WHERE room=? AND id<? ORDER BY id DESC LIMIT 1',m.room,m.seq)?.id!==row.id))return
    const ok=()=>this.fish.alive && db.db.isOpen && row.id>db.contextStart(m.room) &&
      !db.config.blocked.includes(row.uid) && !db.detail(row.id).memoryHidden &&
      db.one('SELECT 1 FROM chat WHERE id=? AND room=?',row.id,m.room)
    if(!ok())return
    const pic=readPicture(db,m.room,row.id)
    if(!pic)return
    try {
      signal.throwIfAborted()
      const sheet=await this.fish.still(pic.bytes,signal)
      signal.throwIfAborted()
      if(ok())return {seq:row.id,bytes:sheet.bytes,geometry:geometry(pic.bytes)}
    } catch (error) {
      signal.throwIfAborted()
      reportFallback(db, '图片', '历史图片解码失败，沿用对话中的描述', error, signal)
    }
  }
  async previous(m, signal) {
    const e = this.source(m)
    if (!e) return this.cachedPrevious(m,signal)
    await Promise.race([e.ready, delay(1450, undefined, { signal })])
    signal.throwIfAborted()
    if (!this.live(e)) return
    if (e.annotation && this.fish.drawing?.selfId && identityQuestion.test(m.rawText || m.text || '')) {
      if (e.preview) return {seq:e.seq, bytes:e.preview, geometry:e.geometry}
      const original = await this.cachedPrevious(m,signal,e.seq)
      if (original) return original
    }
    if (!e.annotation && e.animated && !e.preview) {
      try {
        const r = await this.fish.still(e.animated, signal)
        if (!this.live(e)) return
        e.preview = r.bytes
        e.animated = null
      } catch (error) {
        signal.throwIfAborted()
        reportFallback(this.db, '图片', '动画预览失败，尝试使用聊天缩略图', error, signal)
      }
    }
    if(!e.annotation && !e.preview) {
      const stored=await this.cachedPrevious(m,signal,e.seq)
      if(stored)return stored
    }
    return {
      seq: e.seq,
      annotation: e.annotation,
      bytes: e.annotation ? undefined : e.preview,
      geometry: e.geometry,
    }
  }
  findVideo(m) {
    const c = this.db.config
    if (!c.video || !m?.room || !m?.seq) return null
    this.prune()
    const now = Date.now()
    const text = String(m.rawText ?? m.text ?? '')
    const boundary=this.db.contextStart(m.room)
    const isExplicit = videoExplicit.test(text)
    const isFollow = followsImage(text, c)
    if(!m.reply && !isExplicit && !this.videos.size)return null

    // An explicit reply never falls back to an unrelated picture or video.
    if (m.reply) {
      const row=this.db.one("SELECT id,mid,uid,text FROM chat WHERE room=? AND mid=? AND id>? AND id<? AND reason NOT IN ('工作','管理')",m.room,m.reply,boundary,m.seq)
      if(!row || c.blocked.includes(row.uid)||this.db.detail(row.id).memoryHidden)return null
      const hit = this.videos.get(row.id)
      if(hit && hit.room===m.room && hit.mid===m.reply)return hit
      if(row.text.includes('[视频]'))return {seq:row.id,mid:row.mid,room:m.room,uid:row.uid,video:this.db.detail(row.id).videoMeta||null}
      return null
    }
    const rows=this.db.history(m.room,m.seq-1,{now}).filter(x=>!x.mine)
    const list=rows.map(x=>this.videos.get(x.id)).filter(v=>v && v.room===m.room).reverse()
    // 2. Explicit video reference (e.g. "评价一下视频内容") — prefer same sender, else any member in room within 10 min
    if (isExplicit) {
      const sameSender = list.find((v) => v.uid === m.uid && now - v.at <= 5 * 60000)
      if (sameSender) return sameSender
      const anyRecent = list.find((v) => now - v.at <= 10 * 60000)
      if (anyRecent) return anyRecent
      const row = rows.findLast(x=>x.text.includes('[视频]') && x.ts>=now-10*60000)
      if (row && !c.blocked.includes(row.uid) && !this.db.detail(row.id).memoryHidden) {
        const saved = this.db.detail?.(row.id)?.videoMeta || null
        return { seq: row.id, mid: row.mid, room: m.room, uid: row.uid, video: saved }
      }
    }

    // 3. Implicit adjacent follow-up from the same sender right after sending [视频]
    const recentSame = list.find((v) => v.uid === m.uid && now - v.at <= 2 * 60000)
    if (recentSame) {
      const between = this.db.one(
        'SELECT count(*) n FROM chat WHERE room=? AND id>? AND id<? AND mine=0',
        m.room,
        recentSame.seq,
        m.seq,
      )?.n
      if ((isFollow || m.at || !m.group) && (between ?? 99) <= 2) return recentSame
    }
    return null
  }
  async readVideo(m, items, signal) {
    const direct = items.findLast((x) => x.video)
    const target = direct ? { seq: direct.seq, mid: direct.mid, room: direct.room, uid: direct.uid, video: direct.video } : this.findVideo(m)
    if (!target) return null
    const fromPrevious = !direct
    const tracked = target.seq ? this.videos.get(target.seq) : null
    const config = this.db.config
    const model = config.nativeVideo ? this.fish.model : null
    const mode = model ? JSON.stringify(model.selection()) : 'frames'
    if (tracked?.analyzed && tracked.analysisMode === mode) return { ...tracked.analyzed, fromPrevious, seq: target.seq, mid: target.mid }

    const run = async () => {
      const bytes = await fetchQqVideo(this.fish.bridge, target.video, target.mid, signal)
      signal?.throwIfAborted()
      const hash = mode + ':' + createHash('sha1').update(bytes).digest('hex')
      let analyzed = this.videoCache.get(hash)?.data
      if (!analyzed) {
        if (model && this.db.config !== config) throw Error('视频设置已变化')
        analyzed = await clip(this.db.home, bytes, signal, model, this.db)
        this.videoCache.set(hash, { at: Date.now(), data: analyzed })
        this.prune()
      }
      if (tracked) Object.assign(tracked,{analyzed,analysisMode:mode})
      return analyzed
    }

    let analyzed
    if (tracked && (!tracked.promise || tracked.promiseMode === mode)) {
      if (!tracked.promise) {
        tracked.promiseMode = mode
        tracked.promise = run().finally(() => {
          tracked.promise = null
        })
      }
      analyzed = await tracked.promise
    } else {
      analyzed = await run()
    }
    return { ...analyzed, fromPrevious, seq: target.seq, mid: target.mid }
  }
  async close() {
    this.cancel()
    await Promise.allSettled([...this.running])
  }
}
