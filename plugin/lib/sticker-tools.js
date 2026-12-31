import { reportFailure, reportFallback } from './errors.js'
import { cachedDHash, hamming } from './vhash.js'
import { thumbnail } from './chat-images.js'
import { splitStickerTags } from './catalog.js'
import { roleOf } from './self-reference.js'

const fields = 'id,name,caption,tags,visible_text,category,last'
export function inventoryMatch(db, hash) {
  return db.one('SELECT ' + fields + ' FROM art WHERE enabled=1 AND hash=?', hash)
}
export function receivedLabel(row, refs, photo) {
  const who = roleOf(splitStickerTags(row.tags), refs)
  if (photo) photo.identified = who.includes('你本人')
  const name = row.name && row.name !== '未命名' ? '「' + row.name.slice(0, 42) + '」' : ''
  return (
    ' [收到表情 · ' +
    [
      name,
      row.caption?.slice(0, 100),
      row.visible_text?.slice(0, 40),
      !row.caption && !name ? splitStickerTags(row.tags).join('、') : '',
      who,
    ]
      .filter(Boolean)
      .join(' · ') +
    ']'
  )
}

const ready = (row) => row && (row.last || 0) < Date.now() - 120000
export class StickerTurn {
  constructor(db, top) {
    this.db = db
    this.limit = Math.min(3, Math.max(1, Number(top) || 3))
    this.photos = new Map()
    this.known = new Set()
    this.views = []
    this.note = ''
    this.matches = []
  }
  add(photo) {
    const id = this.photos.size + 1
    if (!photo.row && photo.hash && photo.auxiliary) photo.row = inventoryMatch(this.db, photo.hash)
    this.photos.set(id, photo)
    return id
  }
  resetPage() {
    this.drawer = null
    this.searched = false
    this.photos.clear()
    this.known.clear()
    this.matches = []
    this.note = ''
    this.views = []
  }
  needsBoard(images) {
    // A peer tag alone cannot exclude the bot from a group portrait.
    return images.some((bytes) => ![...this.photos.values()].some((p) => p.preview === bytes && p.identified))
  }
  async match(exclude, signal, enabled) {
    this.matches = []
    const entries = [...this.photos].reverse()
    for (const [id, p] of entries) {
      if (!p.row || p.collected || exclude.includes(p.row.id)) continue
      const available = enabled && ready(p.row)
      this.matches.push({ id, row: p.row, available, exact: true })
    }
    if (!enabled || this.matches.length) return
    // At most one visual suggestion. dHash cannot distinguish a changed caption reliably.
    if (!entries.length) return
    const rows = this.db.all(
      'SELECT ' + fields + ',vhash FROM art WHERE enabled=1 AND last<? AND length(vhash)=16',
      Date.now() - 120000,
    )
    if (!rows.length) return
    for (const [id, p] of entries.filter(([, p]) => p.bytes && !p.collected).slice(0, 3)) {
      const hash = p.vhash || (await cachedDHash(p.bytes, p.hash, signal))
      signal.throwIfAborted()
      if (!hash || /^(0+|f+)$/.test(hash)) continue
      let best,
        distance = 7
      for (const row of rows) {
        if (exclude.includes(row.id)) continue
        const d = hamming(row.vhash, hash)
        if (d < distance) {
          best = row
          distance = d
        }
      }
      if (best) {
        this.matches.push({ id, row: best, available: true, exact: false })
        break
      }
    }
  }
  matchForward(packs, exclude) {
    this.forwardHit = undefined
    this.openingSticker = undefined
    // Compare against local tags only. No raw forward text is sent to the embedding provider.
    const body = packs.flatMap(p => p.result.textParts || []).join('\n').slice(0, 4096).normalize('NFKC').toLowerCase()
    if (!body) return
    const unique = new Map()
    for (const row of this.db.all('SELECT ' + fields + ' FROM art WHERE enabled=1')) {
      for (const label of splitStickerTags(row.tags)) {
        const key = label.normalize('NFKC').toLowerCase()
        if (key.length < 2 || !/\p{L}/u.test(key)) continue
        if (!unique.has(key)) unique.set(key, { row, label })
        else if (unique.get(key)?.row.id !== row.id) unique.set(key, null)
      }
    }
    // Prefer the opening comment. Resolve overlapping tags by keeping the longer match.
    let best = Infinity
    const matched = new Set()
    for (const [key, hit] of unique) {
      if (!hit || !ready(hit.row) || exclude.includes(hit.row.id)) continue
      const pos = body.indexOf(key)
      if (pos < 0) continue
      if (/^[a-z0-9]/.test(key) && /[a-z0-9]/.test(body[pos - 1] || '')) continue
      if (/[a-z0-9]$/.test(key) && /[a-z0-9]/.test(body[pos + key.length] || '')) continue
      matched.add(hit.row.id)
      if (pos > best || (pos === best && key.length <= this.forwardHit.label.length)) continue
      best = pos
      this.forwardHit = hit
    }
    if (packs.length === 1 && matched.size === 1 && best === 0)
      this.openingSticker = this.forwardHit.row.id
  }
  recommend(normal, reunion) {
    const pinned = this.matches.find((x) => x.available)?.row
    const rows = [normal.find((r) => r.id === reunion?.art), pinned, this.forwardHit?.row, ...normal].filter(Boolean)
    return [...new Map(rows.map((x) => [x.id, x])).values()].slice(0, this.limit)
  }
  offer(offer, choices) {
    for (const r of choices) this.known.add(r.id)
    if (offer.stickers) {
      this.total ??= this.db.one('SELECT count(*) n FROM art WHERE enabled=1').n
      offer.librarySize = this.total
    }
    offer.receivedIds = new Set(
      this.matches.filter((x) => x.exact && !this.photos.get(x.id)?.auxiliary).map((x) => x.row.id),
    )
    offer.photoIds = [...this.photos.keys()]
    offer.photoMap = [...this.photos].map(([id, p]) => ({ id, pos: p.pos }))
    offer.stickerNote = [
      this.review && '给所引观后感里的原事配图，优先看具体梗和态度，别照搬结尾口头禅或后续插话。',
      ...this.matches.flatMap(({ id, row, exact, available }) => {
        const shown = choices.some((x) => x.id === row.id)
        if (!exact) return shown ? ['图' + id + '与#' + row.id + '相似，注意配字和神态差异'] : []
        return ['图' + id + '你已收藏' + (shown && available ? ' #' + row.id : '')]
      }),
      this.forwardHit && choices.some(x => x.id === this.forwardHit.row.id) &&
        '转发原文「' + this.forwardHit.label + '」对应 #' + this.forwardHit.row.id + '，结合配字和语气判断是否合适。',
      offer.canBrowse && offer.stickers && !this.searched && !this.forwardHit && this.drawer,
      this.note,
    ]
      .filter(Boolean)
      .join('\n')
    if (offer.canBrowse && offer.stickers) offer.available.push('searchSticker', 'viewSticker')
    if (offer.canBrowse && this.photos.size) offer.available.push('viewImage')
  }
  async search(semantic, q, exclude, signal) {
    const local = this.db
      .all('SELECT ' + fields + ' FROM art WHERE enabled=1 AND last<?', Date.now() - 120000)
      .filter((x) => !exclude.includes(x.id))
    const key = q.toLowerCase()
    const terms = [...new Set(key.split(/[\s，、,；;|/]+/).filter(Boolean))]
    const freq = new Map()
    const matches = local.map(row => {
      const text = [row.name, row.tags, row.category, row.visible_text, row.caption].join(' ').toLowerCase()
      const hits = terms.filter(t => text.includes(t))
      for (const t of hits) freq.set(t, (freq.get(t) || 0) + 1)
      return { row, hits, exact: row.name.toLowerCase() === key }
    })
    // A distinctive caption or tag should outrank a common mood. Let semantic matches
    // compete even if a broad term alone filled all three slots.
    const ranked = matches.filter(x => x.hits.length || x.exact)
    for (const x of ranked)
      x.score = x.hits.reduce((v, t) => v + Math.log1p(local.length / freq.get(t)), 0)
    ranked.sort((a, b) => Number(b.exact) - Number(a.exact) || b.score - a.score)
    const rows = ranked.map(x => x.row)
    const mixed = terms.length > 1 && (ranked[this.limit - 1]?.hits.length || 0) < terms.length
    if ((rows.length < this.limit || mixed) &&
        semantic.config.provider !== 'off' && semantic.config.searchMode !== 'keyword') {
      try {
        const hits = await semantic.search(q, AbortSignal.any([signal, AbortSignal.timeout(4000)]), true, {
          mode: 'hybrid',
          topK: this.limit + exclude.length,
        })
        const permitted = new Set(local.map(x => x.id))
        let pos = Math.min(rows.length, Math.max(1, this.limit - 1))
        for (const h of hits) {
          if (!permitted.has(h.id) || rows.slice(0, pos).some(x => x.id === h.id)) continue
          if (pos >= this.limit) break
          rows.splice(pos++, 0, h)
        }
      } catch (error) {
        signal.throwIfAborted()
        reportFallback(this.db, '表情', '语义检索失败，保留关键词结果', error, signal)
      }
    }
    return rows.slice(0, this.limit)
  }
  async query(calls, choices, semantic, exclude, signal) {
    this.views = []
    const notes = []
    let failed = 0, first
    for (const { name, arg } of calls) {
      signal.throwIfAborted()
      if (name === 'searchSticker') {
        const found = await this.search(semantic, arg, exclude, signal)
        // A broad first search can miss the original wording. A deliberate second search replaces it.
        const hint = this.forwardHit?.row
        if (!this.searched && hint && !exclude.includes(hint.id) && !found.some(x => x.id === hint.id) &&
            (this.limit > 1 || !found.length)) {
          const live = this.db.one('SELECT ' + fields + ' FROM art WHERE enabled=1 AND id=?', hint.id)
          if (ready(live) && splitStickerTags(live.tags).includes(this.forwardHit.label))
            found.splice(Math.min(found.length, this.limit - 1), 0, live)
        }
        this.searched = true
        choices.splice(0, choices.length, ...found.slice(0, this.limit))
        notes.push('搜索「' + arg + '」' + (found.length ? '见候选' : '未找到'))
        continue
      }
      const stock = name === 'viewSticker'
      const label = stock ? '库存表情#' + arg : '聊天图' + arg
      if (stock ? exclude.includes(arg) : !this.photos.has(arg)) {
        notes.push(label + '不可用')
        continue
      }
      try {
        let data, preview
        if (stock) {
          const row = this.db.art(arg)
          if (!row.enabled || !ready(row)) {
            notes.push(label + '不可用')
            continue
          }
          data = row.bytes
          if (!data?.length) throw Error()
        } else {
          const photo = this.photos.get(arg)
          data = photo?.bytes || photo?.preview
          preview = photo?.preview
        }
        if (!data) throw Error()
        const type = data.subarray(0, 4).toString()
        const picture = /GIF|RIFF/.test(type)
          ? preview ||
            (
              await semantic.renderChatImage(
                { bytes: data, type: type === 'RIFF' ? 'image/webp' : 'image/gif' },
                signal,
              )
            ).bytes
          : data.length < 512 * 1024
            ? data
            : (await thumbnail(data, signal, 1280)) || preview || data
        if (stock) this.known.add(arg)
        this.views.push({ label, bytes: picture, source: stock ? undefined : preview })
      } catch (error) {
        signal.throwIfAborted()
        if (error.message !== '表情不存在') {
          failed++
          first ??= error
        }
        notes.push(label + '不可用')
      }
    }
    if (failed) {
      const report = this.views.length ? reportFallback : reportFailure
      report(this.db, '表情', failed + ' 张候选图加载失败', first, signal)
    }
    this.note = notes.join('，')
    return this.note || '已查看'
  }
}
