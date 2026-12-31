import { check } from './config.js'
import { mediaType } from './store.js'
import { Reader } from './browser.js'
import { join } from 'node:path'
import { existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { readVideoFrames, describePage } from './video.js'
import { analyzeVideoFile, resolveVideoTools, nativeMp4 } from './video_watch.js'
import { readNativeVideo } from './native-video.js'
import { segments } from './onebot.js'
import { setTimeout as wait } from 'node:timers/promises'

const MAX_IMAGE_BYTES = 12 * 1024 * 1024
const MAX_VIDEO_BYTES = 40 * 1024 * 1024

const SAFE_QQ_MEDIA_HOST =
  /^(?:[a-z\d-]+\.)*(?:qpic\.cn|qlogo\.cn|multimedia\.nt\.qq\.com(?:\.cn)?|gchat\.qpic\.cn|grouptalk\.qq\.com|video\.qq\.com|qzonestyle\.gtimg\.cn|gtimg\.cn|c2c\.qq\.com|vweixinf\.tc\.qq\.com|qq\.com|tencent\.com)$/i

export function isVideoBytes(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return false
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') return true
  if (buf.subarray(0, 12).includes(Buffer.from('ftyp'))) return true
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return true // WebM / MKV
  if (buf.subarray(0, 3).toString('ascii') === 'FLV') return true
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'AVI ')
    return true
  if (buf[0] === 0x47 && buf.length >= 376 && buf[188] === 0x47) return true // MPEG-TS
  return false
}

function isAllowedMediaUrl(u, video = false) {
  if (!u || !['http:', 'https:'].includes(u.protocol) || u.username || u.password) return false
  const host = u.hostname.toLowerCase()
  if (video && ['127.0.0.1', 'localhost', '[::1]'].includes(host)) return true
  if (!video && u.port) return false
  return SAFE_QQ_MEDIA_HOST.test(host)
}

async function fetchBoundedUrl(rawUrl, cap, signal, video = false, qqOnly = false) {
  let current = new URL(rawUrl)
  for (let hop = 0; hop <= 4; hop++) {
    check(isAllowedMediaUrl(current, video && !qqOnly), '媒体地址不可用')
    if (!video) current.protocol = 'https:'
    const controller = new AbortController()
    const res = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.any([signal, AbortSignal.timeout(video ? 22000 : 9000), controller.signal].filter(Boolean)),
    })
    if (video && res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location'), current)
      continue
    }
    check(res.ok, 'QQ 媒体已失效')
    let size = 0
    const chunks = []
    for await (const b of res.body) {
      size += b.length
      if (size > cap) {
        controller.abort()
        throw Error('媒体过大')
      }
      chunks.push(b)
    }
    return Buffer.concat(chunks)
  }
  throw Error('媒体重定向过多')
}

async function tryReadLocalVideo(rawPath) {
  let p = String(rawPath ?? '').trim()
  if (!p || p.startsWith('base64://') || /^https?:\/\//i.test(p)) return null
  if (/^file:\/\//i.test(p)) {
    try {
      p = fileURLToPath(p)
    } catch {
      return null
    }
  }
  try {
    if (!existsSync(p)) return null
    const st = statSync(p)
    if (!st.isFile() || st.size < 16 || st.size > MAX_VIDEO_BYTES) return null
    const buf = await readFile(p)
    return isVideoBytes(buf) ? buf : null
  } catch {
    return null
  }
}

function decodeBase64Field(val) {
  const s = String(val ?? '').trim()
  if (!s) return null
  const raw = s.startsWith('base64://') ? s.slice(9) : s
  if (raw.length < 24 || (raw.length * 3) / 4 > MAX_VIDEO_BYTES) return null
  try {
    const buf = Buffer.from(raw, 'base64')
    return isVideoBytes(buf) ? buf : null
  } catch {
    return null
  }
}

async function resolveVideoObj(obj, signal) {
  if (!obj || typeof obj !== 'object') return null
  const b64 = decodeBase64Field(obj.base64) || decodeBase64Field(obj.data) || (String(obj.file || '').startsWith('base64://') ? decodeBase64Field(obj.file) : null)
  if (b64) return b64

  for (const cand of [obj.path, obj.file, obj.url]) {
    const local = await tryReadLocalVideo(cand)
    if (local) return local
  }

  const urls = [...new Set([obj.url, obj.file].map((x) => String(x || '').trim()).filter((x) => /^https?:\/\//i.test(x)))]
  for (const u of urls) {
    try {
      const buf = await fetchBoundedUrl(u, MAX_VIDEO_BYTES, signal, true)
      if (isVideoBytes(buf)) return buf
    } catch (e) {
      if (signal?.aborted) throw e
    }
  }
  return null
}

// Forwarded strings are untrusted. Never open a path or local service named in a node.
export async function forwardVideo(bridge, d, signal) {
  async function read(x) {
    const b = decodeBase64Field(x?.base64) || decodeBase64Field(x?.data) ||
      (String(x?.file).startsWith('base64://') && decodeBase64Field(x.file))
    if (b) return b
    for(const raw of [x?.url,x?.file]) {
      if(!/^https?:\/\//i.test(raw))continue
      try{
        const bytes=await fetchBoundedUrl(raw,MAX_VIDEO_BYTES,signal,true,true)
        if(isVideoBytes(bytes))return bytes
      } catch {signal.throwIfAborted()}
    }
  }
  const file=String(d.file_id||d.fileId||d.file||'')
  const direct=await read(d)
  if(direct)return direct
  if(/^[\w+=.-]{1,512}$/.test(file) && !file.includes('..')){
    signal.throwIfAborted()
    const r=await bridge.action('get_file',{file,file_id:file})
    const bytes=await read(r)
    if(bytes)return bytes
  }
  throw Error('转发视频不可读')
}

// Multi-fallback QQ video fetcher (local path -> HTTP(S) -> OneBot get_file -> OneBot get_msg)
export async function fetchQqVideo(bridge, videoSeg, mid, signal) {
  if (videoSeg) {
    const direct = await resolveVideoObj(videoSeg, signal)
    if (direct) return direct
  }

  const tryRpcGetFile = async (seg) => {
    if (!bridge || !seg) return null
    const file = String(seg.file ?? '').trim()
    const fileId = String(seg.file_id ?? seg.fileId ?? '').trim()
    const candidates = [...new Set([file, fileId].filter((x) => x && !/^https?:\/\//i.test(x) && !x.startsWith('base64://')))]
    for (const cand of candidates) {
      signal?.throwIfAborted()
      try {
        const res = await bridge.action('get_file', {
          file: cand,
          ...(fileId ? { file_id: fileId } : {}),
        })
        const buf = await resolveVideoObj(res, signal)
        if (buf) return buf
      } catch (e) {
        if (signal?.aborted) throw e
      }
    }
    return null
  }

  const viaFile = await tryRpcGetFile(videoSeg)
  if (viaFile) return viaFile

  const numMid = Number(mid)
  if (bridge && mid != null && String(mid).trim() !== '') {
    try {
      signal?.throwIfAborted()
      const raw = await bridge.action('get_msg', {
        message_id: Number.isSafeInteger(numMid) ? numMid : String(mid),
      })
      const chain = segments(raw?.message ?? raw?.raw_message)
      const videoSegs = chain
        .filter(
          (s) =>
            s.type === 'video' ||
            (s.type === 'file' && /\.(?:mp4|mov|webm|mkv|avi|flv)$/i.test(String(s.data?.file || s.data?.name || ''))),
        )
        .map((s) => s.data)
      for (const seg of videoSegs) {
        const direct = await resolveVideoObj(seg, signal)
        if (direct) return direct
        const rpc = await tryRpcGetFile(seg)
        if (rpc) return rpc
      }
    } catch (e) {
      if (signal?.aborted) throw e
    }
  }

  throw Error('未能从 OneBot 获取可读的视频文件（支持本地路径、直链、get_file 与 get_msg）')
}

// Concurrent sight, classroom and browsing consumers share a QQ transfer.
// A caller's deadline only cancels its own wait.
const inFlight = new WeakMap()
export async function qqBytes(d, signal, video = false) {
  if (video || !d || typeof d !== 'object') return readQqBytes(d, signal, video)
  signal?.throwIfAborted()
  let pending = inFlight.get(d)
  if (!pending) {
    pending = readQqBytes(d, AbortSignal.timeout(10000), false).finally(() => inFlight.delete(d))
    inFlight.set(d, pending)
  }
  if (!signal) return pending
  let abort
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try { return await Promise.race([pending, cancelled]) }
  finally { signal.removeEventListener('abort', abort) }
}
async function readQqBytes(d, signal, video) {
  const cap = video ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
  let bytes
  if (/^base64:\/\//.test(d.file)) bytes = Buffer.from(d.file.slice(9), 'base64')
  else {
    const raw = d.url || d.file
    if (video) {
      const local = await tryReadLocalVideo(d.path) || (await tryReadLocalVideo(d.file)) || (await tryReadLocalVideo(d.url))
      if (local) return local
    }
    let url
    try {
      url = new URL(raw)
    } catch {}
    check(url, '媒体地址不可用')
    bytes = await fetchBoundedUrl(url.href, cap, signal, video)
  }
  check(
    bytes.length <= cap && (video ? isVideoBytes(bytes) : mediaType(bytes)),
    video ? '仅支持 40 MB 以内的常见视频格式' : '仅支持常见图片和 12 MB 以内的 MP4',
  )
  return bytes
}

export async function clip(home, bytes, signal, videoModel, db) {
  check(bytes?.length <= MAX_VIDEO_BYTES && isVideoBytes(bytes), '请选择 40 MB 内的常见视频文件')
  if (videoModel) return readNativeVideo(videoModel, await nativeMp4(home,bytes,signal), signal)

  // Primary engine: FFmpeg + video-watch-plus (scene cuts + skeleton contact sheet + subtitle crop + acoustic probe)
  const tools = resolveVideoTools(home)
  if (tools.ffmpeg && tools.ffprobe) {
    const analyzed = await analyzeVideoFile(home, bytes, signal, undefined, db)
    if (analyzed?.images?.length) return analyzed
  }

  // Fallback engine: headless Chromium (only when ffmpeg is unavailable)
  check(
    bytes.length <= MAX_IMAGE_BYTES && bytes.subarray(4, 8).toString() === 'ftyp',
    '本机未找到 ffmpeg，兜底模式仅支持 12 MB 内的 MP4',
  )
  const r = new Reader(join(home, 'browser', 'local-clip'))
  const close = () => r.close().catch(() => {})
  signal?.throwIfAborted()
  signal?.addEventListener('abort', close, { once: true })
  try {
    await r.open()
    await r.eval(
      (encoded) => {
        const data = Uint8Array.from(atob(encoded), (s) => s.charCodeAt(0))
        const v = document.createElement('video')
        v.src = URL.createObjectURL(new Blob([data], { type: 'video/mp4' }))
        v.muted = true
        v.autoplay = true
        v.width = 640
        document.body.append(v)
      },
      [bytes.toString('base64')],
    )
    let info
    for (let i = 0; i < 20; i++) {
      await wait(200)
      info = await r.eval(describePage)
      if (info?.duration) break
    }
    check(info?.duration, '浏览器未能解码此 MP4')
    const data = await readVideoFrames(r, info.index)
    check(data?.sheet, '未能提取画面')
    return {
      images: [data.sheet, data.crop].filter(Boolean).map((x) => Buffer.from(x, 'base64')),
      info:
        '时长 ' +
        info.duration.toFixed(1) +
        ' 秒，抽帧时间（秒）' +
        data.times.join(' / ') +
        '，仅有画面、无音轨。字幕裁切时间 ' +
        data.cropTimes.join(' / '),
    }
  } finally {
    signal?.removeEventListener('abort', close)
    await r.close()
  }
}
