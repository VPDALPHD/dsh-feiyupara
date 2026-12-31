import { reportFailure } from './errors.js'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync, readdirSync } from 'node:fs'
import { mkdir, rm, rename, writeFile, mkdtemp } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'

const run = promisify(execFile)
const windows = process.platform === 'win32' && process.arch === 'x64'
const systemTool = (name) => join(process.env.SystemRoot || 'C:\\Windows', 'System32', name + '.exe')
const dir = (home) => join(home, 'video-tools')
const activeFile = (home) => join(dir(home), 'model.txt')
const folder = (home, id) => join(dir(home), id)
const models = ['tiny', 'base', 'small']
const ffName = 'ffmpeg-9.1-essentials_build'
const cli = 'https://github.com/ggml-org/whisper.cpp/releases/download/v1.8.2/whisper-bin-x64.zip'
function model(name, bytes, sha) {
  const path = '/ggerganov/whisper.cpp/resolve/main/ggml-' + name + '-q5_1.bin'
  return {
    bytes,
    sha,
    files: { 'model.bin': bytes },
    sources: [
      ['Hugging Face', 'https://huggingface.co' + path],
      ['HF 镜像', 'https://hf-mirror.com' + path],
    ],
  }
}
const catalog = {
  ffmpeg: {
    bytes: 36671021,
    sha: '835b9a733445ba7a56a37a26cf7bde84e2f3ce7da2a8ec984276bb2abb1b922c',
    prefix: ffName + '/bin/',
    files: { 'ffmpeg.exe': 110590976, 'ffprobe.exe': 110374912 },
    sources: [
      ['GitHub', 'https://github.com/GyanD/codexffmpeg/releases/download/9.1/' + ffName + '.7z'],
      ['Gyan', 'https://www.gyan.dev/ffmpeg/builds/packages/' + ffName + '.7z'],
    ],
  },
  whisper: {
    bytes: 3832432,
    sha: 'b1514ebc099765e39fa37eb780b92a140a94c86bb0b3b3d98226b38825979732',
    prefix: 'Release/',
    files: {
      'whisper-cli.exe': 481280,
      'whisper.dll': 483840,
      'ggml.dll': 67584,
      'ggml-cpu.dll': 603648,
      'ggml-base.dll': 528384,
      'SDL2.dll': 2500096,
    },
    sources: [
      ['GitHub', cli],
      ['GitHub 镜像', 'https://gh-proxy.com/' + cli],
    ],
  },
  tiny: model('tiny', 32152673, '818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7'),
  base: model('base', 59707625, '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898'),
  small: model('small', 190085487, 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb'),
}
const ids = Object.keys(catalog)
function size(file) {
  return statSync(file, { throwIfNoEntry: false })?.size || 0
}
function intact(path, id) {
  return Object.entries(catalog[id].files).every(([name, bytes]) => size(join(path, name)) === bytes)
}
function managed(home, id) {
  return !!home && intact(folder(home, id), id)
}
function selected(home) {
  let id
  try {
    id = readFileSync(activeFile(home), 'utf8').trim()
  } catch {}
  return models.includes(id) && managed(home, id) ? id : models.find((m) => managed(home, m))
}
export function whisperPaths(home) {
  if (!home || !managed(home, 'whisper')) return
  const id = selected(home)
  if (id)
    return {
      id,
      cli: join(folder(home, 'whisper'), 'whisper-cli.exe'),
      model: join(folder(home, id), 'model.bin'),
    }
}

export function findOnPath(cmd) {
  const isWin = process.platform === 'win32'
  const pathext = isWin ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : ['']
  const dirs = (process.env.PATH || '').split(isWin ? ';' : ':').filter(Boolean)
  for (const dir of dirs) {
    for (const ext of pathext) {
      const candidate = join(dir, isWin && !cmd.toLowerCase().endsWith(ext.toLowerCase()) ? cmd + ext : cmd)
      if (existsSync(candidate)) return candidate
    }
  }
  return ''
}

function readVwConfigFfmpeg() {
  const candidates = [
    process.env.VW_CONFIG,
    join(homedir(), '.config', 'video-watch', 'vw.config.json'),
  ].filter(Boolean)
  for (const p of candidates) {
    try {
      if (!existsSync(p)) continue
      const data = JSON.parse(readFileSync(p, 'utf8'))
      if (data?.ffmpeg && existsSync(data.ffmpeg)) return data.ffmpeg
    } catch {}
  }
  return ''
}

export function resolveVideoTools(home) {
  if (managed(home, 'ffmpeg'))
    return {
      ffmpeg: join(folder(home, 'ffmpeg'), 'ffmpeg.exe'),
      ffprobe: join(folder(home, 'ffmpeg'), 'ffprobe.exe'),
    }
  const envFf = process.env.VW_FFMPEG && existsSync(process.env.VW_FFMPEG) ? process.env.VW_FFMPEG : ''
  const ffmpeg = envFf || readVwConfigFfmpeg() || findOnPath('ffmpeg')
  let ffprobe = ''
  if (ffmpeg) {
    const sibling = join(dirname(ffmpeg), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe')
    if (existsSync(sibling)) ffprobe = sibling
  }
  if (!ffprobe) ffprobe = findOnPath('ffprobe')
  return { ffmpeg, ffprobe }
}
const curlFlags = [
  '-q',
  '-fsSL',
  '--proto',
  '=https',
  '--proto-redir',
  '=https',
  '--max-redirs',
  '6',
  '--connect-timeout',
  '6',
]
async function probe([name, url], signal) {
  const start = Date.now()
  try {
    const { stdout } = await run(
      systemTool('curl'),
      [
        ...curlFlags,
        '--max-time',
        '6',
        '--range',
        '0-1023',
        '--max-filesize',
        '4096',
        '-o',
        'NUL',
        '-w',
        '%{http_code} %{size_download}',
        url,
      ],
      { signal, windowsHide: true, timeout: 7500 },
    )
    if (stdout.trim() === '206 1024') return { name, url, ms: Date.now() - start }
  } catch {}
  // A server may ignore Range. Leave it as a last resort, never trust its payload without a digest.
  return { name, url, ms: null }
}
async function transfer(url, file, limit, signal, update, resume = false) {
  const timer = setInterval(() => update(size(file)), 250)
  try {
    await run(
      systemTool('curl'),
      [
        ...curlFlags,
        '--max-time',
        resume ? '14400' : '1200',
        ...(resume && size(file) ? ['-C', '-'] : []),
        '--speed-limit',
        '1024',
        '--speed-time',
        '12',
        '--max-filesize',
        String(limit),
        '-o',
        file,
        url,
      ],
      { windowsHide: true, signal, timeout: resume ? 14410000 : 1210000 },
    )
  } finally {
    clearInterval(timer)
  }
}
export async function valid(file, item, signal) {
  if (size(file) !== item.bytes) return false
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file, { signal })) hash.update(chunk)
  return hash.digest('hex') === item.sha
}
export async function fetchVerified(item, file, signal, report, io = { probe, transfer }) {
  if (item.resume && size(file) >= item.bytes) {
    if (await valid(file,item,signal)) return
    await rm(file,{force:true})
  }
  report({ phase: 'probe', loaded: item.resume ? size(file) : 0 })
  const choices = (await Promise.all(item.sources.map((source) => io.probe(source, signal)))).sort(
    (a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity),
  )
  for (const [i, source] of choices.entries()) {
    signal.throwIfAborted()
    const details = { source: source.name, latency: source.ms, attempt: i + 1 }
    report({ ...details, phase: 'download', loaded: item.resume ? size(file) : 0 })
    try {
      await io.transfer(source.url, file, item.bytes, signal, (loaded) =>
        report({ loaded: Math.min(loaded, item.bytes) }), item.resume,
      )
      signal.throwIfAborted()
      report({ phase: 'check', loaded: size(file) })
      if (await valid(file, item, signal)) return
    } catch (e) {
      signal.throwIfAborted()
      if (item.resume && size(file) < item.bytes && e.code !== 33) continue
    }
    await rm(file, { force: true })
  }
  throw Error('下载失败，所有源均不可用或文件校验未通过。请检查网络后重试。')
}
async function unpack(id, file, dest, signal) {
  const c = catalog[id]
  await mkdir(dest)
  if (!c.prefix) await rename(file, join(dest, 'model.bin'))
  else {
    const files = Object.keys(c.files).map((name) => c.prefix + name)
    await run(
      systemTool('tar'),
      ['-xf', file, '-C', dest, '--strip-components', id === 'ffmpeg' ? '2' : '1', ...files],
      { signal, windowsHide: true, timeout: 90000 },
    )
  }
  if (!intact(dest, id)) throw Error('文件不完整')
  const exec = (name, flag) =>
    run(join(dest, name), [flag], { cwd: dest, windowsHide: true, timeout: 12000, signal })
  if (id === 'ffmpeg') await Promise.all([exec('ffmpeg.exe', '-version'), exec('ffprobe.exe', '-version')])
  if (id === 'whisper') await exec('whisper-cli.exe', '--help')
}
const users = new Map()
export async function usingKit(home, fn) {
  users.set(home, (users.get(home) || 0) + 1)
  try {
    return await fn()
  } finally {
    if (users.get(home) === 1) users.delete(home)
    else users.set(home, users.get(home) - 1)
  }
}
function diskBytes(path) {
  try {
    return readdirSync(path, { withFileTypes: true })
      .filter((f) => f.isFile())
      .reduce((n, f) => n + size(join(path, f.name)), 0)
  } catch {
    return 0
  }
}
export class VideoKit {
  constructor(home, db) {
    this.db = db
    this.home = home
    this.root = dir(home)
    this.task = null
    this.failure = null
    this.cleaning = this.cleanStale().catch(() => {})
  }
  async cleanStale() {
    if (!existsSync(this.root)) return
    for (const name of readdirSync(this.root))
      if (/^\.temp-[\da-zA-Z]{6}$/.test(name))
        await rm(join(this.root, name), { recursive: true, force: true, maxRetries: 3 })
  }
  status() {
    const home = this.home,
      ff = resolveVideoTools(home),
      modelId = selected(home)
    const rows = ids.map((id) => {
      const owned = existsSync(folder(home, id))
      const valid = managed(home, id)
      const external = id === 'ffmpeg' && !owned && !!ff.ffmpeg && !!ff.ffprobe
      return {
        id,
        owned,
        installed: valid || external,
        external,
        bytes: catalog[id].bytes,
        disk: owned ? diskBytes(folder(home, id)) : 0,
        active: modelId === id,
      }
    })
    for (const row of rows) {
      const deps = models.includes(row.id) ? ['ffmpeg', 'whisper'] : row.id === 'whisper' ? ['ffmpeg'] : []
      row.plan = row.installed
        ? []
        : [...deps, row.id].filter((id) => !rows.find((r) => r.id === id).installed)
    }
    return {
      rows,
      task: this.task,
      failure: this.failure,
      available: windows && existsSync(systemTool('curl')) && existsSync(systemTool('tar')),
      using: !!users.get(home),
    }
  }
  async choose(id) {
    await mkdir(this.root, { recursive: true })
    const tmp = join(this.root, '.choice-' + randomUUID())
    try {
      await writeFile(tmp, id, { flag: 'wx' })
      await rename(tmp, activeFile(this.home))
    } finally {
      await rm(tmp, { force: true }).catch(() => {})
    }
  }
  async install(id, signal) {
    const tmp = await mkdtemp(join(this.root, '.temp-'))
    const file = join(tmp, 'package'),
      dest = join(tmp, 'files')
    try {
      const report = (data) => Object.assign(this.task, data)
      await fetchVerified(catalog[id], file, signal, report)
      report({ phase: 'install' })
      try {
        await unpack(id, file, dest, signal)
        signal.throwIfAborted()
        const path = folder(this.home, id)
        if (existsSync(path)) throw Error('目录已存在')
        await rename(dest, path)
      } catch {
        throw Error('安装失败，请检查可用空间、文件占用和系统运行库。')
      }
    } finally {
      await rm(tmp, { recursive: true, force: true, maxRetries: 4 }).catch(() => {})
    }
  }
  async batch(target, plan, signal) {
    try {
      await this.cleaning
      await mkdir(this.root, { recursive: true })
      for (const id of plan) {
        signal.throwIfAborted()
        this.task = { target, id, plan, phase: 'probe', loaded: 0 }
        await this.install(id, signal)
      }
      if (models.includes(target)) await this.choose(target)
    } catch (e) {
      if (!signal.aborted) {
        this.failure = {
          id: this.task?.id ?? target,
          target,
          message: /^(安装失败|下载失败)/.test(e.message)
            ? e.message
            : '视频工具写入失败，请检查磁盘空间及目录权限。',
        }
        reportFailure(this.db, '视频工具', this.failure.id + ' · ' + this.failure.message, e, signal)
      }
    } finally {
      this.task = null
      this.controller = null
    }
  }
  async action({ action, id, plan }) {
    if (action === 'status') return this.status()
    if (!ids.includes(id)) throw Error('未知组件')
    if (action === 'cancel') {
      if (this.controller && this.task?.target === id) {
        this.controller.abort()
        await this.pending
      }
      return this.status()
    }
    if (this.task || this.editing) throw Error('请等待当前操作结束')
    const state = this.status(),
      row = state.rows.find((r) => r.id === id)
    if (action === 'install') {
      if (!state.available) throw Error('自动安装需要 Windows x64、系统 curl 和 tar')
      if (!row.plan.length || JSON.stringify(plan) !== JSON.stringify(row.plan))
        throw Error('组件状态已变更，请重新确认下载量')
      if (row.plan.some((key) => state.rows.find((r) => r.id === key).owned))
        throw Error('请先清理损坏的组件')
      this.failure = null
      this.controller = new AbortController()
      this.task = { target: id, id: row.plan[0], plan: row.plan, phase: 'probe', loaded: 0 }
      this.pending = this.batch(id, row.plan, this.controller.signal)
      return this.status()
    }
    this.editing = true
    try {
      if (action === 'use' && models.includes(id) && row.installed) await this.choose(id)
      else if (action === 'remove' && row.owned) {
        if (users.get(this.home)) throw Error('视频正在分析，请稍后清理')
        const path = folder(this.home, id)
        const allowed = Object.keys(catalog[id].files)
        if (readdirSync(path, { withFileTypes: true }).some((x) => !x.isFile() || !allowed.includes(x.name)))
          throw Error('目录内含其他文件，已停止清理')
        const trash = await mkdtemp(join(this.root, '.temp-'))
        try {
          await rename(path, join(trash, 'removed'))
        } catch {
          throw Error('组件正在使用，请稍后再试')
        } finally {
          await rm(trash, { recursive: true, force: true, maxRetries: 4 }).catch(() => {})
        }
        if (row.active) await this.choose(selected(this.home) || '')
      } else throw Error('操作不可用')
      this.failure = null
      return this.status()
    } finally {
      this.editing = false
    }
  }
  async close() {
    this.controller?.abort()
    await this.pending
    await this.cleaning
  }
}

export { systemTool, size }
