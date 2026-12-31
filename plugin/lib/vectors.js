import { recordVector } from './usage.js'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { check, clean } from './config.js'
import { endpoint, requestJson } from './service.js'
import { classes, digest } from './catalog.js'

export const maxInputs = 5
export function unitVector(bytes, dim = 0) {
  if (!bytes?.length || bytes.length % 4 || bytes.length > 65536 || (dim && bytes.length !== dim * 4))
    return false
  const view =
    bytes.byteOffset % 4
      ? new Float32Array(Uint8Array.from(bytes).buffer)
      : new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
  let norm = 0
  for (const x of view) norm += x * x
  return Number.isFinite(norm) && Math.abs(norm - 1) < 0.001
}
const localModel = 'bge-small-zh-v1.5'
const files = (home) => [join(home, 'vector/lib/ollama/llama-server.exe'), join(home, 'vector/model.gguf')]
export const hasLocal = (home) => files(home).every((p) => existsSync(p))
export function defaultsFor(home) {
  const local = hasLocal(home)
  return {
    provider: local ? 'local' : 'off',
    base: '',
    key: '',
    model: '',
    vision: '',
    visionKind: 'dsh',
    imageModel: '',
    imageBase: '',
    imageKey: '',
    autoVision: false,
    topK: 3,
    threshold: 0.48,
    query: 'intent',
    searchMode: local ? 'vector' : 'keyword',
    useSearch: local,
    auto: true,
  }
}
export function configureSemantic(prev, input) {
  const provider = input.provider ?? prev.provider
  check(['off', 'local', 'api'].includes(provider), '请选择向量来源')
  const { base, key, model } = endpoint(prev, input)
  check(provider !== 'api' || (base && model), '请填写 API Base URL 和向量模型名')
  const visionKind = input.visionKind ?? prev.visionKind ?? 'dsh'
  check(visionKind === 'dsh' || visionKind === 'api', '请指定图像语义服务')
  const image = endpoint(
    { base: prev.imageBase, key: prev.imageKey, model: prev.imageModel },
    { base: input.imageBase, key: input.imageKey, model: input.imageModel, clear: input.clearImage },
    'image',
  )
  check(visionKind !== 'api' || (image.base && image.model), '请填写图像服务地址和模型名')
  const vision = clean(input.vision ?? prev.vision, 260)
  check(!vision || /^[^/]+\/.+$/.test(vision), '请选择 DSH 视觉模型')
  const topK = Number(input.topK ?? prev.topK),
    threshold = Number(input.threshold ?? prev.threshold)
  check(
    Number.isInteger(topK) && topK >= 1 && topK <= 20 && threshold >= 0 && threshold <= 1,
    '候选数需为 1 到 20，最低相似度需为 0 到 1',
  )
  const prevMode = ['hybrid', 'vector', 'keyword'].includes(prev.searchMode)
    ? prev.searchMode
    : prev.useSearch
      ? 'vector'
      : 'keyword'
  const rawMode = ['hybrid', 'vector', 'keyword'].includes(input.searchMode)
    ? input.searchMode
    : input.useSearch !== undefined
      ? input.useSearch
        ? prevMode === 'hybrid'
          ? 'hybrid'
          : 'vector'
        : 'keyword'
      : prevMode
  const searchMode = provider === 'off' ? 'keyword' : rawMode
  return {
    provider,
    model,
    base,
    key,
    vision,
    visionKind,
    imageBase: image.base,
    imageKey: image.key,
    imageModel: image.model,
    autoVision: false,
    topK,
    threshold,
    query: (input.query ?? prev.query) === 'reply' ? 'reply' : 'intent',
    searchMode,
    useSearch: provider !== 'off' && searchMode !== 'keyword',
    auto: provider !== 'off',
  }
}
export function signature(c) {
  return digest(
    JSON.stringify(['v3', c.provider, c.provider === 'local' ? localModel : [c.base, c.model], classes]),
  )
}
export function normalize(v) {
  check(
    Array.isArray(v) && v.length > 0 && v.length <= 16384 && v.every(Number.isFinite),
    '向量格式错误，请确认模型支持 embeddings',
  )
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0))
  check(norm > 0 && Number.isFinite(norm), '向量长度无效')
  return Float32Array.from(v, (x) => x / norm)
}
export function cosine(a, b) {
  check(a.length === b.length, '向量维数不一致，请重新分类')
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i]
  return Math.max(-1, Math.min(1, sum))
}
export const artSignature = c => 'art-name-v1:' + signature(c)
export function semanticText(x) {
  return [x.name === '未命名' ? '' : x.name?.slice(0, 42), x.tags?.slice(0, 84), x.caption?.slice(0, 160), x.visible_text?.slice(0, 80), x.category?.trim().slice(0, 40)]
    .filter(Boolean)
    .join('。')
}
export function predict(vector, prototypes) {
  return Object.keys(classes)
    .map((label, i) => {
      const score = cosine(vector, prototypes[i])
      return { label, score, rank: score }
    })
    .sort((a, b) => b.rank - a.rank)[0]
}
async function freePort() {
  const s = createServer()
  s.listen(0, '127.0.0.1')
  await once(s, 'listening')
  const p = s.address().port
  await new Promise((ok) => s.close(ok))
  return p
}
async function post(target, input, signal,db,kind) {
  const start=Date.now()
  let response
  try{
    response=await requestJson(target,'vector',{ model: target.model, input, encoding_format: 'float' },signal)
  }finally{
    if(db)recordVector(db,kind,target.model,input.length,start,response)
  }
  const {data}=response
  check(Array.isArray(data) && data.length === input.length, '向量返回数量不匹配')
  if (data.every((x) => x.index != null)) data.sort((a, b) => a.index - b.index)
  const out = data.map((x, i) => {
    check(x.index == null || x.index === i, '向量顺序无效')
    return normalize(x.embedding)
  })
  check(
    out.every((x) => x.length === out[0].length),
    '同一批的向量维数不同',
  )
  return out
}

export class Embeddings {
  constructor(home,db) {
    this.db=db
    this.home = home
    this.life = new AbortController()
    this.active = 0
  }
  async local() {
    if (this.endpoint && this.child?.exitCode === null) return this.endpoint
    if (this.opening) return this.opening
    this.opening = this.start().finally(() => (this.opening = null))
    return this.opening
  }
  async start() {
    const [exe, model] = files(this.home)
    check(hasLocal(this.home), '本机未安装 BGE，请改用向量 API 或安装本地组件')
    const port = await freePort(),
      key = randomBytes(24).toString('hex')
    const target = { model: localModel, base: 'http://127.0.0.1:' + port + '/v1', key }
    const signal = this.life.signal
    signal.throwIfAborted()
    const child = (this.child = spawn(
      exe,
      [
        '-m',
        model,
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--embedding',
        '--pooling',
        'cls',
        '--no-webui',
        '-c',
        '4096',
        '-b',
        '4096',
        '-ub',
        '4096',
        '-ngl',
        '0',
        '-np',
        '1',
        '-t',
        '3',
        '-tb',
        '3',
        '--threads-http',
        '2',
        '-a',
        localModel,
        '--api-key',
        key,
        '--no-warmup',
      ],
      { cwd: join(this.home, 'vector/lib/ollama'), windowsHide: true, stdio: 'ignore' },
    ))
    const end = () => {
      if (child.exitCode === null) child.kill()
    }
    process.once('exit', end)
    let failed = false
    const closed = () => {
      process.off('exit', end)
      failed = true
      if (this.child === child) {
        this.endpoint = null
        this.child = null
      }
    }
    child.once('error', closed)
    child.once('exit', closed)
    try {
      for (let i = 0; i < 120; i++) {
        check(!failed, '本地 BGE 启动失败，请检查模型及 CPU 运行库')
        await wait(100, undefined, { signal })
        const r = await fetch('http://127.0.0.1:' + port + '/health', {
          redirect: 'error',
          headers: { Authorization: 'Bearer ' + key },
          signal: AbortSignal.any([signal, AbortSignal.timeout(400)]),
        }).catch(() => null)
        await r?.body?.cancel()
        if (r?.ok) {
          this.endpoint = target
          return target
        }
      }
      throw Error('本地向量模型启动超时')
    } catch (e) {
      end()
      throw e
    }
  }
  async embed(c, input, signal,kind='表情') {
    check(c.provider !== 'off', '请先配置向量模型')
    check(input.length && input.every((s) => typeof s === 'string' && s.trim()), '缺少向量输入')
    clearTimeout(this.idle)
    this.active++
    const stop = AbortSignal.any([signal, this.life.signal].filter(Boolean))
    try {
      stop.throwIfAborted()
      const target = c.provider === 'local' ? await this.local() : c
      stop.throwIfAborted()
      const out = []
      for (let i = 0; i < input.length; i += maxInputs) {
        stop.throwIfAborted()
        out.push(...(await post(target, input.slice(i, i + maxInputs), stop,c.provider==='local'?null:this.db,kind)))
      }
      check(
        out.every((x) => x.length === out[0].length),
        '跨批次向量维度不一致',
      )
      return out
    } finally {
      this.active--
      if (!this.active && this.child) this.idle = setTimeout(() => this.stop(), 30000).unref()
    }
  }
  stop() {
    clearTimeout(this.idle)
    const child = this.child
    this.child = null
    this.endpoint = null
    child?.kill()
  }
  close() {
    this.life.abort()
    this.stop()
  }
}
