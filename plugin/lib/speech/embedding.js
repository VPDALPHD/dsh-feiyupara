import { reportFallback } from '../errors.js'
import { recordVector } from '../usage.js'
/** Embedding service integrated into dsh-feiyupara for speech cards and human guide recall.
 *
 * Directly inherits dsh-feiyupara's configured vector service (`fish.semantic`), supporting both
 * remote OpenAI-compatible embeddings APIs (with automatic 5-item chunking) and local offline BGE.
 * All failures degrade cleanly to null so callers fall back to literal/cue matching.
 */

import { createHash } from 'node:crypto'

export const DEFAULT_DIM = 1024
const LOCAL_MODEL = 'bge-small-zh-v1.5'
const CACHE_MAX = 512
const TIMEOUT_MS = 20000
const CHUNK_SIZE = 5

export function cosine(a, b) {
  if (!a || !b || !a.length || a.length !== b.length) return 0.0
  let dot = 0.0
  let na = 0.0
  let nb = 0.0
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    const y = b[i]
    dot += x * y
    na += x * x
    nb += y * y
  }
  if (na <= 0 || nb <= 0) return 0.0
  return dot / Math.sqrt(na * nb)
}

function normVec(raw) {
  if (!raw || typeof raw.length !== 'number') return []
  const out = new Array(raw.length)
  for (let i = 0; i < raw.length; i++) {
    const n = Number(raw[i])
    if (!Number.isFinite(n)) return []
    out[i] = n
  }
  return out
}

export class EmbeddingService {
  constructor(engine, fish) {
    this.engine = engine
    this.fish = fish
    this._cache = new Map()
    this._lastError = ''
    this._observedDims = new Map()
    this._life = new AbortController()
  }

  get cardsEnabled() {
    return Boolean(this.engine.cfg('cards_emb_enabled', this.engine.cfg('emb_enabled', true)))
  }

  get guideEnabled() {
    return Boolean(this.engine.cfg('guide_emb_enabled', this.engine.cfg('emb_enabled', true)))
  }

  get enabled() {
    return this.cardsEnabled || this.guideEnabled
  }

  _backendKey(target = this.resolveBackend()) {
    if (target.kind === 'api') return `fish:api:${target.model}`
    if (target.kind === 'local') return `local:${LOCAL_MODEL}`
    return 'fish:off'
  }

  _dimFor(target = this.resolveBackend()) {
    const key = this._backendKey(target)
    const known = this._observedDims.get(key)
    if (known > 0) return known
    if (target.kind === 'local') return 512
    if (target.kind === 'api') {
      const stored = Number(this.engine?.store?.storedDimForModelPrefix?.(key) || 0)
      if (stored > 0) {
        this._observedDims.set(key, stored)
        return stored
      }
    }
    return DEFAULT_DIM
  }

  get dim() {
    return this._dimFor(this.resolveBackend())
  }

  get lastError() {
    return this._lastError
  }

  threshold() {
    const raw = Number(this.engine.cfg('emb_similar_threshold', 0.88) || 0.88)
    const value = Number.isFinite(raw) ? raw : 0.88
    return Math.min(0.999, Math.max(0.5, value))
  }

  pickBoost() {
    const raw = Number(this.engine.cfg('emb_pick_boost', 0.6) || 0.6)
    const value = Number.isFinite(raw) ? raw : 0.6
    return Math.max(0.0, Math.min(2.0, value))
  }

  /** Directly inspect QQ Fish's active semantic configuration. */
  readFishSemantic() {
    const cfg = this.fish?.semantic?.config
    return cfg && typeof cfg === 'object' ? { ...cfg } : null
  }

  /** Resolve effective backend target inherited from dsh-feiyupara. */
  resolveBackend() {
    const sem = this.readFishSemantic()
    if (!sem || sem.provider === 'off') {
      return { kind: 'off', model: '', label: '未启用（请在 大肥鱼小窝「表情」中配置向量）' }
    }
    if (sem.provider === 'api' && sem.base && sem.model) {
      return {
        kind: 'api',
        base: sem.base,
        key: sem.key || '',
        model: sem.model,
        label: `大肥鱼小窝 API · ${sem.model}`,
      }
    }
    if (sem.provider === 'local') {
      return { kind: 'local', model: LOCAL_MODEL, label: `大肥鱼小窝本地 BGE · ${LOCAL_MODEL}` }
    }
    return { kind: 'off', model: '', label: '大肥鱼小窝向量未就绪' }
  }

  defaultProviderLabel() {
    return this.resolveBackend().label
  }

  modelLabel(target = this.resolveBackend()) {
    if (target.kind === 'api') {
      return `fish:api:${target.model}@${this._dimFor(target)}`
    }
    if (target.kind === 'local') {
      return `local:${LOCAL_MODEL}@${this._dimFor(target)}`
    }
    return `fish:off@${DEFAULT_DIM}`
  }

  mode() {
    return this.resolveBackend().kind
  }

  status(scope = 'all') {
    const target = this.resolveBackend()
    const scopeEnabled =
      scope === 'cards' ? this.cardsEnabled : scope === 'guide' ? this.guideEnabled : this.enabled
    return {
      enabled: scopeEnabled,
      cards_enabled: this.cardsEnabled,
      guide_enabled: this.guideEnabled,
      mode: target.kind,
      model: target.label || '未配置',
      dim: this.dim,
      threshold: this.threshold(),
      pick_boost: this.pickBoost(),
      cached: this._cache.size,
      last_error: this._lastError,
    }
  }

  _cacheKey(text, target = this.resolveBackend()) {
    return createHash('sha1')
      .update(`${this.modelLabel(target)}\0${text}`)
      .digest('hex')
  }

  cached(text) {
    return this._cache.get(this._cacheKey(text)) || null
  }

  async embed(text, signal, options) {
    const vectors = await this.embedMany([text], signal, options)
    return vectors[0] || null
  }

  async embedMany(texts, signal, { scope = 'all', report = true } = {}) {
    const active =
      scope === 'cards' ? this.cardsEnabled : scope === 'guide' ? this.guideEnabled : this.enabled
    if (!active || !Array.isArray(texts) || !texts.length) {
      return (texts || []).map(() => null)
    }
    const target = this.resolveBackend()
    const bKey = this._backendKey(target)
    const results = new Array(texts.length).fill(null)
    const pending = []
    for (let idx = 0; idx < texts.length; idx++) {
      const raw = String(texts[idx] || '').trim()
      if (!raw) continue
      const key = this._cacheKey(raw, target)
      if (this._cache.has(key)) {
        results[idx] = this._cache.get(key)
      } else {
        pending.push({ idx, raw })
      }
    }
    if (!pending.length) return results

    const vectors = await this._embedRemote(
      pending.map((p) => p.raw),
      signal,
      target,scope,
    )
    // A disabled backend is normal. Report only an attempted batch with missing vectors.
    if (report && target.kind !== 'off' && !this._life.signal.aborted &&
        pending.some((_, i) => !vectors?.[i]?.length)) {
      const source = scope === 'cards' ? '说话卡' : scope === 'guide' ? '笔记' : '说话卡与笔记'
      const status = this._lastError.match(/^embedding (HTTP \d{3})/)?.[1]
      const reason = status || (target.kind === 'local' ? '本地向量不可用' : '向量请求失败或返回不完整')
      reportFallback(this.fish?.db, '课堂向量', source + ' · ' + reason + '，继续使用可用资料', undefined, signal)
    }
    if (!vectors) return results

    for (let i = 0; i < pending.length; i++) {
      const vec = vectors[i]
      if (!vec || !vec.length) continue
      if (vec.length !== this._observedDims.get(bKey)) {
        this._observedDims.set(bKey, vec.length)
      }
      results[pending[i].idx] = vec
      this._cache.set(this._cacheKey(pending[i].raw, target), vec)
      if (this._cache.size > CACHE_MAX) {
        const drop = Math.max(1, Math.floor(CACHE_MAX / 4))
        let count = 0
        for (const k of this._cache.keys()) {
          this._cache.delete(k)
          if (++count >= drop) break
        }
      }
    }
    return results
  }

  async _embedRemote(texts, signal, target = this.resolveBackend(),scope='all') {
    if (target.kind === 'off') {
      this._lastError = '大肥鱼小窝未启用向量服务（可在「表情」中配置）'
      return null
    }
    if (target.kind === 'api') {
      return this._embedViaHttp(target.base, target.key, target.model, texts, signal,scope)
    }
    return this._embedViaLocal(texts, signal)
  }

  async _embedViaHttp(base, key, model, texts, signal,scope='all') {
    let url = String(base || '').replace(/\/+$/, '')
    if (!url.endsWith('/embeddings')) url += '/embeddings'
    const headers = { 'Content-Type': 'application/json' }
    if (key) headers.Authorization = `Bearer ${key}`

    const ordered = new Array(texts.length).fill(null)
    for (let offset = 0; offset < texts.length; offset += CHUNK_SIZE) {
      const slice = texts.slice(offset, offset + CHUNK_SIZE)
      const stop = AbortSignal.any([signal, this._life.signal, AbortSignal.timeout(TIMEOUT_MS)].filter(Boolean))
      let data
      const start=Date.now()
      try {
        const resp = await fetch(url, {
          method: 'POST',
          redirect: 'error',
          headers,
          body: JSON.stringify({ model, input: slice, encoding_format: 'float' }),
          signal: stop,
        })
        if (!resp.ok) {
          const detail = (await resp.text().catch(() => '')).slice(0, 200)
          this._lastError = `embedding HTTP ${resp.status}: ${detail}`
          return null
        }
        data = await resp.json()
      } catch (err) {
        this._lastError = `embedding 请求失败: ${err?.message || err}`
        return null
      }finally{
        recordVector(this.fish?.db,scope==='guide'?'笔记':scope==='cards'?'课堂':'课堂与笔记',model,slice.length,start,data)
      }

      const items = Array.isArray(data?.data) ? data.data : null
      if (!items || !items.length) {
        this._lastError = 'embedding 返回结构异常'
        return null
      }
      for (let pos = 0; pos < items.length; pos++) {
        const item = items[pos]
        if (!item || typeof item !== 'object') continue
        const targetIdx = typeof item.index === 'number' ? item.index : pos
        if (targetIdx < 0 || targetIdx >= slice.length) continue
        const vec = normVec(item.embedding)
        if (vec.length) ordered[offset + targetIdx] = vec
      }
    }
    this._lastError = ''
    return ordered
  }

  async _embedViaLocal(texts, signal) {
    const vectors = this.fish?.semantic?.vectors
    if (!vectors || typeof vectors.embed !== 'function') {
      this._lastError = '大肥鱼小窝本地向量服务不可用'
      return null
    }
    const stop = AbortSignal.any([signal, this._life.signal].filter(Boolean))
    try {
      const ordered = new Array(texts.length).fill(null)
      for (let offset = 0; offset < texts.length; offset += CHUNK_SIZE) {
        const slice = texts.slice(offset, offset + CHUNK_SIZE)
        const out = await vectors.embed({ provider: 'local' }, slice, stop)
        for (let i = 0; i < out.length; i++) {
          const vec = normVec(out[i])
          if (vec.length) ordered[offset + i] = vec
        }
      }
      this._lastError = ''
      return ordered
    } catch (err) {
      this._lastError = `本地 BGE 调用失败: ${err?.message || err}`
      return null
    }
  }

  close() {
    this._life.abort()
  }
}
