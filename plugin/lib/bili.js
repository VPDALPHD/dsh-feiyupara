import { reportFallback } from './errors.js'
import { analyzeVideoFile, resolveVideoTools } from './video_watch.js'

// Never follow a URL supplied by card metadata outside the two supported short-link hosts.
export function biliLink(value) {
  if (!value) return
  let text = String(value).slice(0, 65536)
  for (let i = 0; i < 3; i++) {
    text = text
      .replace(/\\+[/]/g, '/')
      .replace(/\\u00(2f|26|3f|3d|3a)/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
      .replace(/&amp;|&#38;/g, '&')
      .replace(/&quot;|&#34;/g, '"')
    if (!/%[0-9a-f]{2}/i.test(text)) break
    try {
      text = decodeURIComponent(text)
    } catch {
      text = text.replace(/%(2f|3a|3f|26|3d)/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    }
  }
  const page = Number(text.match(/[?&]p=(\d{1,4})\b/i)?.[1])
  const part = page > 1 ? '?p=' + page : ''
  const id = text.match(/(?:^|[^a-z0-9])(BV[a-z0-9]{10}|av\d{1,16})(?![a-z0-9])/i)?.[1]
  if (id)
    return {
      site: 'bili',
      url:
        'https://www.bilibili.com/video/' +
        (id.slice(0, 2).toLowerCase() === 'bv' ? 'BV' : 'av') +
        id.slice(2) +
        part,
    }
  const short = text.match(/(?:^|[^a-z0-9.@_-])(b23\.tv|bili2233\.cn)\/([a-z0-9_-]{3,64})(?![a-z0-9_-])/i)
  if (short) return { site: 'bili', url: 'https://' + short[1].toLowerCase() + '/' + short[2] + part }
  if (/(?:^|[/.])bilibili\.com\//i.test(text)) {
    const aid = text.match(/[?&]aid=(\d{1,16})\b/i)?.[1]
    if (aid) return { site: 'bili', url: 'https://www.bilibili.com/video/av' + aid + part }
  }
}

// Accept public Bilibili cover images only. The URL goes to QQ's tuwen-ark share service.
export function biliCover(value) {
  if (typeof value !== 'string' || value.length > 1024) return ''
  const url = value.trim().replace(/^(?:http:)?\/\//i, 'https://')
  return /^https:\/\/[a-z0-9-]+\.hdslb\.com\/[^\s?#]+$/i.test(url) ? url : ''
}

export async function biliShareCard(_bridge, video) {
  if (video?.site !== 'bili' || !video.title || !video.url || biliLink(video.url)?.url !== video.url) return
  const preview = biliCover(video.cover)
  const desc = [video.author ? `UP主：${video.author}` : '', '哔哩哔哩'].filter(Boolean).join(' · ')
  const params = {
    title: video.title.slice(0, 120),
    desc: desc.slice(0, 120),
    summary: '[哔哩哔哩]',
    jump_url: video.url,
  }
  if (preview) params.preview_url = preview
  return { type: 'tuwen_ark', params }
}

export function biliCard(payload) {
  const queue = [payload],
    links = [],
    rest = []
  for (let i = 0; i < queue.length && i < 128; i++) {
    const obj = queue[i]
    if (typeof obj === 'string') {
      const s = obj.slice(0, 65536).trim()
      if (/^[{[]/.test(s)) {
        try {
          queue.push(JSON.parse(s))
          continue
        } catch {}
      }
      rest.push(s)
    } else if (obj && typeof obj === 'object') {
      for (const [key, val] of Object.entries(obj).slice(0, 80)) {
        if (
          typeof val === 'string' &&
          /^(?:jump_?url|qqdocurl|url|web_?url|sourceUrl|share_?url|pagepath|bvid)$/i.test(key)
        )
          links.push(val)
        else if (queue.length < 128) queue.push(val)
      }
    }
  }
  for (const value of [...links, ...rest]) {
    const link = biliLink(value)
    if (link) return link
  }
}

const negative =
  /(?:不要|别|不用|不必|无需|不许|先不|禁止)[^，。！？；,!?;\n]{0,8}?(?:看|点播|解析|分析|评价|总结|播放)/
const request =
  /(?:再看一遍|看看|看下|看一[下眼遍]|去看|点播|重看|重新看|播放|解析|总结|分析|评价|点评|讲了什么|讲的啥|说了什么|视频.{0,8}(?:怎么样|如何|讲|说|内容|什么|啥))/
export const wantsReplay = text => /重看|重新看|再看一遍|再看一次|再看下|仔细看|第.{1,6}秒|几分几秒|哪一帧|画面细节/.test(text)
export function biliRequest(db, m) {
  const raw = m.rawText ?? m.text
  if (negative.test(raw)) return { skip: true }
  const direct = biliLink(m.text)
  const force = wantsReplay(raw)
  if (direct) return { ...direct, force }
  if (m.video || m.image || (!force && !request.test(raw))) return
  const allowed = (x) => x && !db.config.blocked.includes(x.uid)
  if (m.reply) {
    const link = allowed(m.ref) && biliLink(m.ref.text)
    if (link) return { ...link, force, previous: true, sourceId: m.ref.id }
    return
  }
  if (
    !m.seq ||
    !m.room ||
    (!force && !/(?:视频|这个|那个|刚才|上面|上一|刚刚|点播|卡片|链接|B站|哔哩|重看|重新看|再看一遍)/i.test(raw) &&
      !/(?:看看|看下|看一[下眼]|去看|总结|分析|评价|点评|解析)(?:吧|下|一下|啊|嘛|呗)?[。！!？?~～ ]*$/.test(
        raw,
      ))
  )
    return
  // Direct quotes above are explicit. For an implicit "look at the previous
  // video", only resolve links within this room's ordinary context.
  const now=Date.now()
  const recent=db.history(m.room,m.seq-1,{now})
    .filter(x=>!x.mine && x.ts>=now-120000 && x.reason!=='观察').reverse()
  const links = new Map()
  for (const row of recent) {
    if (!allowed(row)) continue
    if (/\[视频\]|\[图片\]/.test(row.text)) break
    const link = biliLink(row.text)
    if (link && !links.has(link.url)) links.set(link.url, { ...link, sourceId: row.id })
  }
  if (links.size === 1) return { ...links.values().next().value, force, previous: true }
  if (links.size > 1) return { ambiguous: true }
}

// Runs in the dedicated Bilibili browser. Page credentials stay in that browser.
async function playStreams(expected) {
  if (location.href !== expected) return { changed: true }
  if (!['https://www.bilibili.com', 'https://m.bilibili.com'].includes(location.origin)) return
  const id = location.pathname.match(/^\/video\/(BV[a-zA-Z0-9]{10}|av\d{1,16})(?:\/|$)/i)?.[1]
  if (!id) return
  const page = Number(new URL(location.href).searchParams.get('p') || 1)
  const api = async (path) => {
    const res = await fetch('https://api.bilibili.com/x/' + path, {
      credentials: 'include',
      redirect: 'error',
      signal: AbortSignal.timeout(4500),
    })
    const json = await res.json()
    if (json.code === 0) return json.data
  }
  const view = await api('web-interface/view?' + (id.startsWith('BV') ? 'bvid=' + id : 'aid=' + id.slice(2)))
  if (!view) return
  const part = view.pages?.[page - 1]
  if (!part?.cid) return { invalidPart: true }
  if (!part.duration || part.duration > 900) return
  const data = await api('player/playurl?bvid=' + view.bvid + '&cid=' + part.cid + '&qn=64&fnval=16&fourk=0')
  if (!data || data.is_preview) return
  const tracks = (streams) =>
    (streams || []).map((x) => ({
      urls: [x.baseUrl || x.base_url || x.url, ...(x.backupUrl || x.backup_url || [])].slice(0, 6),
      rate: x.bandwidth,
      height: x.height,
      size: x.size,
    }))
  const video = data.dash?.video || (data.durl?.length === 1 ? data.durl : [])
  return { duration: part.duration, video: tracks(video), audio: tracks(data.dash?.audio) }
}

const MB = 1024 * 1024
export function mediaHost(raw) {
  try {
    const url = new URL(raw)
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      /^(?:[a-z0-9-]+\.)+bilivideo\.(?:com|cn)$/.test(url.hostname) &&
      !url.hostname.includes('.mcdn.')
    )
  } catch {
    return false
  }
}
async function download(track, limit, signal) {
  for (const url of track.urls.filter(mediaHost).slice(0, 3)) {
    signal.throwIfAborted()
    const ctrl = new AbortController()
    try {
      const res = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.any([signal, ctrl.signal, AbortSignal.timeout(12000)]),
        headers: {
          Referer: 'https://www.bilibili.com/',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/135.0.0.0 Safari/537.36',
        },
      })
      if (res.status !== 200 || Number(res.headers.get('content-length')) > limit) continue
      const chunks = []
      let total = 0
      for await (const chunk of res.body) {
        total += chunk.length
        if (total > limit) throw Error('视频超过本地分析大小')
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

export async function localBili(reader, home, signal, expected, native = false, db) {
  const tools = resolveVideoTools(home)
  if (!native && (!tools.ffmpeg || !tools.ffprobe)) return
  const spec = await reader.eval(playStreams, [expected], 10500)
  if (!spec) return
  if (spec.invalidPart || spec.changed) return spec
  const estimate = (x) => x.size || (x.rate * spec.duration) / 8
  const pick = spec.video
    .filter((x) => x.urls.some(mediaHost) && estimate(x) <= 40 * MB && (!x.height || x.height <= 1280))
    .sort(
      (a, b) =>
        Math.abs((a.height || 0) - 720) - Math.abs((b.height || 0) - 720) || estimate(a) - estimate(b),
    )[0]
  if (!pick) return
  const sound = spec.audio
    .filter((x) => x.urls.some(mediaHost) && estimate(x) <= 10 * MB)
    .sort((a, b) => a.rate - b.rate)[0]
  const timer = AbortSignal.any([signal, AbortSignal.timeout(23000)])
  const [video, audio] = await Promise.all([
    download(pick, 40 * MB, timer),
    sound && download(sound, 10 * MB, timer).catch(error => {
      reportFallback(db, '视频', 'B 站独立音轨下载失败，继续读取视频', error, signal)
      return null
    }),
  ])
  if (!video) return
  if (native) return {local:true, video, audio}
  const result = await analyzeVideoFile(home, video, signal, audio, db)
  if (!result?.images?.length) return
  return {
    sheet: result.images[0].toString('base64'),
    crop: result.images[1]?.toString('base64'),
    times: result.times,
    subtitle: result.subtitles,
    info: result.info,
    local: true,
  }
}
