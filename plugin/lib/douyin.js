import { analyzeVideoFile, resolveVideoTools } from './video_watch.js'

const IOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const TTWID_REGISTER_URL = 'https://ttwid.bytedance.com/ttwid/union/register/'
const PLAY_RATIOS = ['720p', '540p', '1080p', '360p']
const MB = 1024 * 1024
const MAX_VIDEO_BYTES = 40 * MB
const MAX_DURATION_SEC = 900

let cachedTtwid = ''
let ttwidAt = 0

function extractTtwid(headers) {
  const cookies = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : []
  for (const raw of cookies) {
    const m = String(raw || '').match(/(?:^|;\s*)ttwid=([^;\s]+)/i)
    if (m?.[1]) return m[1]
  }
  const single = headers.get('set-cookie') || ''
  const m = single.match(/(?:^|;\s*)ttwid=([^;\s]+)/i)
  return m?.[1] || ''
}

export function douyinLink(value) {
  if (!value) return
  let text = String(value).slice(0, 65536).replaceAll('\\/', '/')
  for (let i = 0; i < 2; i++) {
    text = text.replace(/&amp;|&#38;/g, '&')
    if (!/%[0-9a-f]{2}/i.test(text)) break
    try {
      text = decodeURIComponent(text)
    } catch {
      break
    }
  }
  let m = text.match(
    /(?:www\.|m\.|jingxuan\.)?(?:ies)?douyin\.com\/(?:(?:share|m)\/)?(video|note|slides)\/(\d{12,22})/i,
  )
  if (m) {
    const ty = m[1].toLowerCase() === 'note' ? 'note' : m[1].toLowerCase() === 'slides' ? 'slides' : 'video'
    return {
      site: 'douyin',
      type: ty,
      id: m[2],
      url: 'https://www.douyin.com/' + (ty === 'note' ? 'note/' : 'video/') + m[2],
    }
  }
  m = text.match(/(?:www\.|m\.)?douyin\.com\/[^\s]{0,160}?[?&]modal_id=(\d{12,22})/i)
  if (m) return { site: 'douyin', type: 'video', id: m[1], url: 'https://www.douyin.com/video/' + m[1] }
  m = text.match(/\b((?:v|jx)\.douyin\.com)\/([A-Za-z0-9_-]{4,48})/i)
  if (m) return { site: 'douyin', short: true, url: 'https://' + m[1].toLowerCase() + '/' + m[2] + '/' }
}

async function ensureTtwid(signal) {
  if (cachedTtwid && Date.now() - ttwidAt < 6 * 3600000) return cachedTtwid
  const headers = {
    'User-Agent': IOS_UA,
    'Content-Type': 'application/json',
    Referer: 'https://www.iesdouyin.com/',
  }
  const payload = {
    region: 'cn',
    aid: 1768,
    needFid: false,
    service: 'www.iesdouyin.com',
    union: true,
    fid: '',
  }
  const res = await fetch(TTWID_REGISTER_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  })
  if (res.status >= 400) throw Error('抖音 ttwid 注册失败')
  let ttwid = extractTtwid(res.headers)
  let body = null
  try {
    body = await res.json()
  } catch {}
  if (!ttwid && body?.redirect_url) {
    const cb = await fetch(body.redirect_url, {
      headers: { 'User-Agent': IOS_UA, Referer: 'https://www.iesdouyin.com/' },
      redirect: 'manual',
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    })
    ttwid = extractTtwid(cb.headers)
  }
  if (!ttwid) throw Error('抖音 ttwid 未返回')
  cachedTtwid = ttwid
  ttwidAt = Date.now()
  return ttwid
}

async function resolveShort(url, signal) {
  let current = url
  for (let i = 0; i < 4; i++) {
    const parsed = douyinLink(current)
    if (parsed?.id) return parsed
    const res = await fetch(current, {
      headers: { 'User-Agent': IOS_UA },
      redirect: 'manual',
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    })
    const ttwid = extractTtwid(res.headers)
    if (ttwid) {
      cachedTtwid = ttwid
      ttwidAt = Date.now()
    }
    if (![301, 302, 303, 307, 308].includes(res.status)) break
    const loc = res.headers.get('location')
    if (!loc) break
    current = new URL(loc, current).href
  }
  return douyinLink(current)
}

function extractSize(headers) {
  const cr = headers.get('content-range')
  if (cr) {
    const m = cr.match(/\/(\d+)\s*$/)
    if (m) return Number(m[1]) || 0
  }
  return Number(headers.get('content-length')) || 0
}

async function probePlayUrl(videoId, referer, signal) {
  let fallback = null
  for (const ratio of PLAY_RATIOS) {
    signal.throwIfAborted()
    const playUrl = `https://aweme.snssdk.com/aweme/v1/play/?video_id=${encodeURIComponent(videoId)}&ratio=${ratio}`
    try {
      const res = await fetch(playUrl, {
        headers: { 'User-Agent': IOS_UA, Referer: referer, Range: 'bytes=0-1' },
        redirect: 'follow',
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      })
      if (res.status >= 400) continue
      const size = extractSize(res.headers)
      if (size <= 0) continue
      const candidate = { url: res.url, size }
      if (size <= MAX_VIDEO_BYTES) return candidate
      if (!fallback || size < fallback.size) fallback = candidate
    } catch {
      signal.throwIfAborted()
    }
  }
  return fallback
}

async function downloadMp4(urls, referer, signal) {
  for (const url of urls.filter(Boolean).slice(0, 3)) {
    signal.throwIfAborted()
    const ctrl = new AbortController()
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.any([signal, ctrl.signal, AbortSignal.timeout(18000)]),
        headers: { 'User-Agent': IOS_UA, Referer: referer },
      })
      if (res.status !== 200 || Number(res.headers.get('content-length')) > MAX_VIDEO_BYTES) continue
      const chunks = []
      let total = 0
      for await (const chunk of res.body) {
        total += chunk.length
        if (total > MAX_VIDEO_BYTES) throw Error('抖音视频超过本地分析大小')
        chunks.push(chunk)
      }
      const buf = Buffer.concat(chunks, total)
      if (total > 512 && buf.toString('ascii', 4, 8) === 'ftyp') return buf
    } catch {
      signal.throwIfAborted()
    } finally {
      ctrl.abort()
    }
  }
}

export async function parseDouyinVideo(rawUrl, signal) {
  const link = await resolveShort(rawUrl, signal)
  if (!link?.id || link.type === 'slides') return null
  const ttwid = await ensureTtwid(signal)
  const shareUrl = `https://www.iesdouyin.com/share/${link.type || 'video'}/${link.id}/`
  const res = await fetch(shareUrl, {
    headers: { 'User-Agent': IOS_UA, Cookie: `ttwid=${ttwid}` },
    redirect: 'manual',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  })
  if (res.status !== 200) return null
  const nextTtwid = extractTtwid(res.headers)
  if (nextTtwid) {
    cachedTtwid = nextTtwid
    ttwidAt = Date.now()
  }
  const html = await res.text()
  const matched = html.match(/window\._ROUTER_DATA\s*=\s*([\s\S]*?)<\/script>/)
  if (!matched?.[1]) return null
  const router = JSON.parse(matched[1].trim())
  const page = router?.loaderData?.['video_(id)/page'] || router?.loaderData?.['note_(id)/page']
  const item = page?.videoInfoRes?.item_list?.[0]
  if (!item || !item.video || (Array.isArray(item.images) && item.images.length > 0)) return null
  const durationRaw = Number(item.video.duration) || 0
  const duration = durationRaw > 10000 ? Math.round(durationRaw / 1000) : durationRaw
  if (duration > MAX_DURATION_SEC) return null

  const playAddr = item.video.play_addr || {}
  const urlList = Array.isArray(playAddr.url_list) ? playAddr.url_list : []
  let playToken = playAddr.uri || ''
  if (!playToken) {
    for (const u of urlList) {
      try {
        const vid = new URL(u).searchParams.get('video_id')
        if (vid) {
          playToken = vid
          break
        }
      } catch {}
    }
  }

  const urls = []
  if (playToken) {
    const probed = await probePlayUrl(playToken, shareUrl, signal)
    if (probed?.url && probed.size <= MAX_VIDEO_BYTES) urls.push(probed.url)
  }
  for (const u of urlList) {
    const cleanUrl = String(u || '').replace('playwm', 'play')
    if (cleanUrl && !urls.includes(cleanUrl)) urls.push(cleanUrl)
  }
  if (!urls.length) return null

  return {
    id: link.id,
    url: `https://www.douyin.com/video/${link.id}`,
    shareUrl,
    title: String(item.desc || '').trim().slice(0, 220),
    author: String(item.author?.nickname || '').trim().slice(0, 80),
    cover: String(item.video?.cover?.url_list?.[0] || ''),
    duration,
    urls,
  }
}

export async function localDouyin(home, signal, rawUrl, native = false, db) {
  const tools = resolveVideoTools(home)
  if (!native && (!tools.ffmpeg || !tools.ffprobe)) return null
  const spec = await parseDouyinVideo(rawUrl, signal)
  if (!spec) return null
  const timer = AbortSignal.any([signal, AbortSignal.timeout(25000)])
  const video = await downloadMp4(spec.urls, spec.shareUrl, timer)
  if (!video) return null
  if (native) {
    const {url,title,author,cover,duration} = spec
    return {local:true, video, meta:{url,title,author,cover,duration}}
  }
  const result = await analyzeVideoFile(home, video, signal, undefined, db)
  if (!result?.images?.length) return null
  return {
    sheet: result.images[0].toString('base64'),
    crop: result.images[1]?.toString('base64'),
    times: result.times,
    subtitle: result.subtitles,
    info: result.info,
    local: true,
    meta: {
      url: spec.url,
      title: spec.title,
      author: spec.author,
      cover: spec.cover,
      duration: spec.duration,
    },
  }
}
