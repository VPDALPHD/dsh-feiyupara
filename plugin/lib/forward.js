import { reportFailure, reportFallback } from './errors.js'
import { forwardSlices } from './forward-slices.js'
import { conversationAsleep } from './sleep.js'
import { clean, allowed } from './config.js'
import { period } from './frequency.js'
import { segments } from './onebot.js'
import { forwardPart } from './forward-format.js'
import { qqBytes, forwardVideo, clip } from './media.js'
import { formatDateTime } from './protocol.js'
const limits = {
  nodes: 200,
  depth: 4,
  packages: 12,
  chars: 72000,
}
const listOf = (r) =>
  [r, r?.messages, r?.message, r?.nodes, r?.content, r?.data?.messages].find(
    (a) => Array.isArray(a) && a.length,
  )
const string = (x) => (typeof x === 'string' ? x : '')
function nodeParts(row, issue) {
  const n = row?.type === 'node' ? row.data : row
  const raw = n?.content ?? n?.message ?? n?.raw_message ?? n?.data?.content ?? n?.data?.message ?? n?.text ?? n
  const items = Array.isArray(raw) ? raw.slice(0, 100) : [raw]
  if (Array.isArray(raw) && raw.length > 100) issue('单条记录包含过多消息段')
  const chain = []
  for (const item of items) {
    const parts = item?.type ? segments([item]) : segments(string(item) || string(item?.text))
    if (chain.length + parts.length > 100) {
      issue('单条记录包含过多消息段')
      chain.push(...parts.slice(0, 100 - chain.length))
      break
    }
    chain.push(...parts)
  }
  return chain
}
function stamp(value) {
  const time = Number(value)
  if (time > 0 && time < 1e14) return formatDateTime(time < 1e11 ? time * 1000 : time)
}
function source(row, index) {
  const n = row?.type === 'node' ? row.data : row
  const who = n?.sender || n?.data?.sender
  const name = clean(who?.card || who?.nickname || n?.nickname || n?.name || n?.data?.name, 50)
  const rawUid = String(who?.user_id ?? n?.user_id ?? n?.uin ?? '').trim()
  const qq = /^[1-9]\d{4,14}$/.test(rawUid) ? rawUid : ''
  return { 序号: index, 发言人: name || '未署名', ...(qq ? { QQ: qq } : {}), 时间: stamp(n?.time || row?.time) }
}
export function canRead(db, m, c, requester = m.uid) {
  return (
    c === db.config &&
    c.enabled &&
    c.reply &&
    allowed(c, m.target) &&
    !c.blocked.includes(m.uid) &&
    !conversationAsleep(db, m.room) &&
    (requester === c.owner || period(db, m.room) !== 'silent') &&
    m.seq > db.contextStart(m.room) &&
    !!db.one('SELECT 1 FROM chat WHERE room=? AND id=?', m.room, m.seq) &&
    !db.detail(m.seq).memoryHidden
  )
}
export class ForwardReader {
  constructor(fish, m, signal, validateRequest) {
    this.validateRequest = validateRequest
    this.fish = fish
    this.db = fish.db
    this.c = this.db.config
    this.m = m
    this.parentSignal = signal
    this.signal = AbortSignal.any([signal, AbortSignal.timeout(150000)])
    this.stat = { count: 0, pictures: 0, videos: 0 }
    this.problems = new Set()
    this.faults = new Set()
    this.visited = new Set()
    this.packages = 0
    this.units = []
    this.length = 0
    this.readable = false
  }
  guard() {
    this.signal.throwIfAborted()
    if (this.validateRequest) return this.validateRequest()
    if (!canRead(this.db, this.m, this.c)) throw Error('已取消')
  }
  issue(text) {
    this.problems.add(text)
  }
  // Paging, configured limits and disabled media are display hints, not faults.
  fault(text, error) {
    this.issue(text)
    this.faults.add(text)
    this.firstError ??= error
  }
  reportFaults(partial) {
    if (!this.faults.size) return
    const report = partial ? reportFallback : reportFailure
    const label = partial ? '转发仅能部分读取' : '转发读取失败'
    report(this.db, '合并转发', label + ' · ' + [...this.faults].join('、'), this.firstError, this.parentSignal)
    this.faults.clear()
    this.firstError = undefined
  }
  add(src, body, extra = {}) {
    const remaining = limits.chars - this.length
    if (body.length > remaining) this.issue('文字超出单次阅读范围')
    body = body.slice(0, remaining)
    this.length += body.length
    if (body) this.units.push({ src, body, ...extra })
  }
  async expand(part, path = '', depth = 0, quoteDepth = 0) {
    this.guard()
    if (quoteDepth > 4) return this.issue('引用层数超出阅读范围')
    if (depth > limits.depth || (!quoteDepth && ++this.packages > limits.packages)) return this.issue('嵌套转发超出阅读范围')
    if (part.id && this.visited.has(part.id)) return this.issue('重复或循环的转发已跳过')
    if (part.id) this.visited.add(part.id)
    let list = listOf(part.content)
    if (!list && part.id) {
      try {
        const res = await this.fish.bridge.action('get_forward_msg', { id: part.id })
        list = listOf(res)
      } catch (error) {
        this.fault('转发已过期或读取失败', error)
      }
    }
    this.guard()
    if (!list && part.preview) {
      this.add({ 序号: path + '预览', 发言人: 'QQ 转发卡片' }, '[仅有卡片预览，原文与附件未取回]\n' + part.preview)
      this.readable = true
      return this.fault('部分转发仅有卡片预览')
    }
    if (!list) return this.fault('未取得转发节点')
    for (const [i, row] of list.entries()) {
      if (this.stat.count >= limits.nodes || this.length >= limits.chars)
        return this.issue('长记录仅阅读了前一部分')
      this.stat.count++
      const src = source(row, path + (i + 1))
      const chain = nodeParts(row, (message) => this.issue(message))
      if (!chain.length) this.fault('个别节点无法识别')
      for (const { type, data: d } of chain) {
        if (this.length >= limits.chars) return this.issue('长记录仅阅读了前一部分')
        const part = forwardPart(type, d)
        if (type === 'reply' && d.message) {
          // SnowLuma supplies the original reply material in the node itself.
          // Its message ID is local to the package; never resolve it against a live chat.
          this.add(src, '[引用以下内容]')
          await this.expand(
            { content: [{ message: d.message, time: d.time, sender: { nickname: '引用中的发言者' } }] },
            src.序号 + '.引用',
            depth,
            quoteDepth + 1,
          )
          continue
        }
        if (part) {
          this.add(src, '[嵌套转发]')
          await this.expand(part, src.序号 + '.', depth + 1)
          continue
        }
        if (type === 'text') {
          const body = clean(d.text, limits.chars + 1)
          if (body && this.length < limits.chars) this.readable = true
          this.add(src, body, { plainText: true })
        } else if (
          type === 'image' ||
          type === 'video' ||
          (type === 'file' && /\.(mp4|mov|webm|mkv|avi|flv)$/i.test(d.name || d.file))
        ) {
          const video = type !== 'image'
          const label = video ? '视频 ' + ++this.stat.videos : '图片 ' + ++this.stat.pictures
          if (video && !this.c.video) {
            this.add(src, label + '（未开启视频）')
            this.issue('未开启视频')
          } else if (!video && !this.c.images) {
            this.add(src, label + '（未开启图片）')
            this.issue('未开启图片')
          } else this.add(src, label, { media: d, video })
        } else if (type === 'face' || type === 'at') {
          this.readable = true
          this.add(
            src,
            type === 'face' ? '[表情 ' + clean(d.id, 8) + ']' : '[提及 ' + clean(d.name || d.qq, 32) + ']',
          )
        } else {
          let title = clean(d.title || d.name || d.summary, 180)
          if (type === 'json')
            try {
              const card = typeof d.data === 'string' ? JSON.parse(d.data) : d.data
              title = clean(card.prompt || card.meta?.detail_1?.title, 220)
            } catch {}
          if (title) this.readable = true
          this.add(src, '[' + clean(type, 24) + ' ' + (title || '未展开') + ']')
          if (!title && type !== 'reply') this.issue('存在未展开的附件')
        }
      }
    }
  }
  async media(unit) {
    const { signal, fish, c } = this
    this.guard()
    if (unit.video) {
      if (!c.video) throw Error('未开启视频')
      const bytes = await forwardVideo(fish.bridge, unit.media, signal)
      this.guard()
      const v = await clip(this.db.home, bytes, signal, c.nativeVideo ? fish.model : null, this.db)
      if (v.native) unit.nativeVideo = true
      if (v.transcript || v.subtitles) this.readable = true
      unit.body += ' ' + clean(v.info, 3600)
      if (v.images?.length) unit.body += '（按时间顺序抽帧，第二张若有为字幕裁切）'
      return v.images
    }
    if (!c.images) throw Error('未开启图片')
    let bytes
    try {
      bytes = await qqBytes(unit.media, signal)
    } catch (e) {
      this.guard()
      const file = String(unit.media.file_id || unit.media.file || '')
      if (!/^[\w+=.-]{1,512}$/.test(file) || file.includes('..')) throw e
      const info = await fish.bridge.action('get_image', { file })
      this.guard()
      bytes = await qqBytes(
        { url: info?.url, file: info?.base64 ? 'base64://' + info.base64 : undefined },
        signal,
      )
    }
    try {
      const slices = await forwardSlices(this.db.home, bytes, signal)
      if (slices) {
        unit.body += '（长图' + slices.direction + '，相邻段有重叠）'
        return slices.frames
      }
    } catch (error) {
      this.guard()
      this.fault('部分长图分段失败，改用整图', error)
    }
    const sheet = await fish.still(bytes, signal)
    if (!sheet?.bytes?.length) throw Error('无画面')
    if (sheet.frames > 1) unit.body += '（动图按时间从左到右）'
    return [sheet.bytes]
  }
  // Preserve the exact order of nested nodes and media. No model runs in this reader.
  async run() {
    const start = Date.now()
    const rows = [], pending = []
    try {
      for (const [i, p] of this.m.forwards.entries())
        await this.expand(p, this.m.forwards.length > 1 ? i + 1 + '.' : '')
      // Defer downloads until the page has room, including across multiple packages.
      for (const unit of this.units) {
        const row = { ...unit.src, 内容: unit.body }
        rows.push(row)
        if (unit.media) {
          row.内容 += '（待续读）'
          pending.push({ unit, row })
        }
      }
    } catch (error) {
      if (this.validateRequest) this.validateRequest()
      this.fault(this.signal.aborted ? '转发读取超时' : '转发内容读取中断', error)
    }
    const ok = (this.readable || pending.length) && rows.length > 0
    if (!ok && !this.problems.size) this.fault('没有可读内容')
    this.reportFaults(ok)
    const reason = [...this.problems].join('、')
    return {
      rows: ok ? rows : undefined,
      // Only actual text segments can supply local sticker hints, never sender metadata.
      textParts: ok ? this.units.filter(x => x.plainText).map(x => x.body) : [],
      pending, reader: this,
      meta: { ...this.stat, reason: reason || null, ms: Date.now() - start,
        status: !ok ? '未读到内容' : reason || pending.length ? '部分已读' : '已阅读' },
    }
  }
}
