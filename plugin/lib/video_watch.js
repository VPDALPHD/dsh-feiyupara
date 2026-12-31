import { reportFallback } from './errors.js'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolveVideoTools, whisperPaths, usingKit, findOnPath } from './video_tools.js'
export { resolveVideoTools }
import { existsSync } from 'node:fs'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { clean } from './config.js'
import { framePlan } from './frame-plan.js'

const execFileAsync = promisify(execFile)

let cachedAsr = null

function resolveFontFile() {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:/Windows/Fonts/consola.ttf',
          'C:/Windows/Fonts/arial.ttf',
          'C:/Windows/Fonts/segoeui.ttf',
          'C:/Windows/Fonts/msyh.ttc',
        ]
      : [
          '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
          '/System/Library/Fonts/Menlo.ttc',
        ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return ''
}

function escapeDrawtextPath(p) {
  return p.replaceAll('\\', '/').replaceAll(':', '\\:').replaceAll("'", "\\'")
}

function escapeDrawtextText(s) {
  return String(s).replaceAll('\\', '\\\\').replaceAll(':', '\\:').replaceAll("'", "\\'")
}

function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0')
}

async function runBin(bin, args, { signal, timeout = 15000, maxBuffer = 16 * 1024 * 1024, encoding = 'utf8' } = {}) {
  const stop = AbortSignal.any([signal, AbortSignal.timeout(timeout)].filter(Boolean))
  return execFileAsync(bin, args, {
    signal: stop,
    maxBuffer,
    encoding,
    windowsHide: true,
  })
}

export async function probeMedia(ffprobe, filePath, signal) {
  const { stdout } = await runBin(
    ffprobe,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    { signal, timeout: 10000 },
  )
  const data = JSON.parse(stdout || '{}')
  const streams = Array.isArray(data.streams) ? data.streams : []
  const vs = streams.find((s) => s.codec_type === 'video')
  const as = streams.find((s) => s.codec_type === 'audio')
  const ss = streams.find((s) => s.codec_type === 'subtitle')
  const duration = Number(data.format?.duration || vs?.duration || 0)
  const width = Number(vs?.width || 0)
  const height = Number(vs?.height || 0)
  let fps = 0
  if (vs?.avg_frame_rate && vs.avg_frame_rate.includes('/')) {
    const [a, b] = vs.avg_frame_rate.split('/').map(Number)
    if (a > 0 && b > 0) fps = +(a / b).toFixed(2)
  }
  return {
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    width,
    height,
    fps,
    vcodec: vs?.codec_name || '',
    hasAudio: !!as,
    hasSubs: !!ss,
  }
}

// Decode a low-resolution timeline once. On long files use keyframes across
// the entire video instead of scanning only the first four minutes.
async function probeFrames(ffmpeg, path, duration, signal, db) {
  if (duration < 0.5) return []
  const interval = Math.max(0.35, duration / 96)
  const minGap = Math.max(0.05, duration / 360)
  const select = "isnan(prev_selected_t)+gte(t-prev_selected_t," + interval +
    ")+gt(scene,0.28)*gte(t-prev_selected_t," + minGap + ")"
  try {
    const { stdout, stderr } = await runBin(ffmpeg, [
      '-hide_banner', '-nostats', ...(duration > 240 ? ['-skip_frame', 'nokey'] : []),
      '-i', path, '-an', '-sn', '-vf',
      "scale=160:-2,select='" + select + "',metadata=mode=print:key=lavfi.scene_score,scale=64:36,format=gray",
      '-fps_mode', 'passthrough', '-frames:v', '365', '-f', 'rawvideo', 'pipe:1',
    ], { signal, timeout: 16000, encoding: 'buffer', maxBuffer: 4 * 1024 * 1024 })
    const entries = [...stderr.toString().matchAll(/pts_time:\s*([-\d.e+]+)[^\n]*\n[^\n]*lavfi\.scene_score=([\d.]+)/g)]
    const size = 64 * 36
    if (entries.length * size !== stdout.length) return []
    return entries.map(([_, stamp, score], i) => ({
      time: Number(stamp), cut: +score > 0.28, gray: stdout.subarray(i * size, (i + 1) * size),
    })).filter(x => x.time >= 0 && x.time < duration)
  } catch (e) {
    if (signal?.aborted) throw e
    reportFallback(db, '视频', '镜头变化检测失败，改按时间抽帧', e, signal)
    return []
  }
}

export function planTimestamps(duration, probes = [], fps = 0) {
  // Seek just before the last decodable frame, even at low frame rates.
  const end = Math.max(0, duration - Math.max(0.15, fps ? 1 / fps + 0.02 : 0))
  const start = Math.min(end, 0.12, duration * 0.04)
  const grid = count => Array.from({ length: count }, (_, i) => start + (end - start) * i / Math.max(1, count - 1))
  const round = t => +(Math.max(start, Math.min(end, t))).toFixed(2)
  const data = probes.map(x => ({ ...x, time: round(x.time) }))
  // Missing or sparse keyframes must not leave an entire segment unseen.
  const anchors = grid(duration > 60 ? 9 : 5)
  const sparse = probes.length < 2 || anchors.some(t => !data.some(p => Math.abs(p.time - t) <= duration / 8))
  if (sparse) {
    for (const t of grid(duration > 60 ? 12 : 6)) data.push({ time: round(t) })
  } else {
    data.push({ time: round(start) }, { time: round(end) })
  }
  data.sort((a, b) => a.time - b.time)
  const { times, cropTimes } = framePlan(duration, data)
  const cols = times.length <= 4 ? 2 : times.length <= 9 ? 3 : 4
  return { times, cols, rows: Math.ceil(times.length / cols), cropTimes }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return out
}

async function renderSheets(ffmpeg, filePath, plan, meta, dir, signal, db) {
  const font = resolveFontFile()
  const fontArg = font ? `fontfile='${escapeDrawtextPath(font)}':` : ''
  const tileW = plan.cols >= 4 ? 360 : 400
  const aspect = meta.width > 0 && meta.height > 0 ? meta.height / meta.width : 9 / 16
  const tileH = Math.max(160, Math.min(540, Math.round((tileW * aspect) / 2) * 2))

  // Extract individual timestamped tiles in parallel (fast input seek -ss before -i)
  const tilePaths = await mapLimit(plan.times, 4, async (t, idx) => {
    signal?.throwIfAborted()
    const outPath = join(dir, `t_${String(idx).padStart(2, '0')}.jpg`)
    const label = escapeDrawtextText(fmtTime(t))
    const draw = `drawtext=${fontArg}text='${label}':x=8:y=h-th-8:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=4`
    const vf = `scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease,pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2:color=0x101820,${draw}`
    await runBin(
      ffmpeg,
      ['-y', '-v', 'error', '-ss', String(t), '-i', filePath, '-frames:v', '1', '-vf', vf, '-q:v', '3', outPath],
      { signal, timeout: 10000 },
    )
    return outPath
  })

  // Stitch into contact sheet grid
  const sheetPath = join(dir, 'sheet.jpg')
  const validTiles = tilePaths.filter((p) => existsSync(p))
  if (!validTiles.length) throw Error('ffmpeg 未能抽取视频帧')

  const inputs = validTiles.flatMap((p) => ['-i', p])
  const concatInputs = validTiles.map((_, i) => `[${i}:v]`).join('')
  const filter = `${concatInputs}concat=n=${validTiles.length}:v=1:a=0,tile=${plan.cols}x${plan.rows}:padding=6:margin=6:color=0x141e2b[out]`
  await runBin(
    ffmpeg,
    ['-y', '-v', 'error', ...inputs, '-filter_complex', filter, '-map', '[out]', '-frames:v', '1', '-q:v', '3', sheetPath],
    { signal, timeout: 12000 },
  )
  const images = [await readFile(sheetPath)]

  // Enlarged bottom-30% subtitle/caption crop strip (Iron Law #1 of video-watch-plus)
  try {
    const cropPaths = await mapLimit(plan.cropTimes, 4, async (t, idx) => {
      signal?.throwIfAborted()
      const outPath = join(dir, `c_${String(idx).padStart(2, '0')}.jpg`)
      const label = escapeDrawtextText(fmtTime(t))
      const draw = `drawtext=${fontArg}text='${label}':x=10:y=10:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=4`
      const vf = `crop=iw:max(ih*0.30\\,64):0:ih-max(ih*0.30\\,64),scale=840:-2:force_original_aspect_ratio=decrease,pad=840:ceil(ih/2)*2:(ow-iw)/2:0:color=0x101820,${draw}`
      await runBin(
        ffmpeg,
        ['-y', '-v', 'error', '-ss', String(t), '-i', filePath, '-frames:v', '1', '-vf', vf, '-q:v', '3', outPath],
        { signal, timeout: 10000 },
      )
      return outPath
    })
    const validCrops = cropPaths.filter((p) => existsSync(p))
    if (validCrops.length >= 2) {
      const cropSheetPath = join(dir, 'crops.jpg')
      const cInputs = validCrops.flatMap((p) => ['-i', p])
      const cRefs = validCrops.map((_, i) => `[${i}:v]`).join('')
      await runBin(
        ffmpeg,
        [
          '-y',
          '-v',
          'error',
          ...cInputs,
          '-filter_complex',
          `${cRefs}vstack=inputs=${validCrops.length}[out]`,
          '-map',
          '[out]',
          '-frames:v',
          '1',
          '-q:v',
          '3',
          cropSheetPath,
        ],
        { signal, timeout: 12000 },
      )
      images.push(await readFile(cropSheetPath))
    } else if (validCrops.length === 1) {
      images.push(await readFile(validCrops[0]))
    }
  } catch (e) {
    if (signal?.aborted) throw e
    reportFallback(db, '视频', '字幕裁切失败，保留关键帧', e, signal)
  }

  return images
}

async function extractEmbeddedSubtitles(ffmpeg, filePath, hasSubs, signal, db) {
  if (!hasSubs) return ''
  try {
    const { stdout } = await runBin(
      ffmpeg,
      ['-v', 'error', '-i', filePath, '-map', '0:s:0', '-f', 'srt', '-'],
      { signal, timeout: 8000, maxBuffer: 2 * 1024 * 1024 },
    )
    const lines = []
    for (const block of String(stdout || '').split(/\r?\n\r?\n/)) {
      const parts = block.trim().split(/\r?\n/)
      if (parts.length < 3) continue
      const time = parts[1].match(/(\d{2}:\d{2}:\d{2})/)?.[1] || ''
      const text = clean(parts.slice(2).join(' ').replace(/<[^>]+>/g, ''), 120)
      if (text && lines.at(-1) !== `${time} ${text}`) lines.push((time ? time.slice(3) + ' ' : '') + text)
      if (lines.length >= 25) break
    }
    return clean(lines.join(' | '), 600)
  } catch (error) {
    signal?.throwIfAborted()
    reportFallback(db, '视频', '内嵌字幕读取失败，继续分析画面和音轨', error, signal)
    return ''
  }
}

// Fast radix-2 FFT for pure-JS acoustic probe (ported from video-watch-plus/scripts/audio_probe.py)
function fftMag(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      let tmp = re[i]
      re[i] = re[j]
      re[j] = tmp
      tmp = im[i]
      im[i] = im[j]
      im[j] = tmp
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    const wlenR = Math.cos(ang)
    const wlenI = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let wR = 1
      let wI = 0
      const half = len >> 1
      for (let j = 0; j < half; j++) {
        const uR = re[i + j]
        const uI = im[i + j]
        const vR = re[i + j + half] * wR - im[i + j + half] * wI
        const vI = re[i + j + half] * wI + im[i + j + half] * wR
        re[i + j] = uR + vR
        im[i + j] = uI + vI
        re[i + j + half] = uR - vR
        im[i + j + half] = uI - vI
        const nwR = wR * wlenR - wI * wlenI
        wI = wR * wlenI + wI * wlenR
        wR = nwR
      }
    }
  }
  const bins = (n >> 1) + 1
  const out = new Float32Array(bins)
  for (let i = 0; i < bins; i++) out[i] = Math.hypot(re[i], im[i])
  return out
}

export async function probeAudio(ffmpeg, filePath, hasAudio, signal, db) {
  if (!hasAudio) return { kind: '无音轨', hasPotentialSpeech: false, summary: '无音轨' }
  try {
    const SR = 16000
    const N = 1024
    const HOP = 512
    const { stdout } = await runBin(
      ffmpeg,
      ['-v', 'error', '-t', '180', '-i', filePath, '-vn', '-ac', '1', '-ar', String(SR), '-f', 's16le', '-'],
      { signal, timeout: 12000, maxBuffer: 12 * 1024 * 1024, encoding: 'buffer' },
    )
    const pcm = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || '')
    const samples = pcm.length >> 1
    if (samples < N * 4) return { kind: '音轨过短', hasPotentialSpeech: false, summary: '音轨过短' }

    const x = new Float32Array(samples)
    for (let i = 0; i < samples; i++) x[i] = pcm.readInt16LE(i * 2) / 32768

    const nfr = Math.floor((samples - N) / HOP)
    const win = new Float32Array(N)
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1))

    const bins = (N >> 1) + 1
    const db = new Float32Array(nfr)
    const flux = new Float32Array(Math.max(1, nfr - 1))
    const re = new Float32Array(N)
    const im = new Float32Array(N)
    let prevMag = null

    let activeCount = 0
    let sumFlat = 0
    let sumRolloff = 0
    let sumSpeech = 0
    let sumTonal = 0
    let silentCount = 0

    for (let f = 0; f < nfr; f++) {
      const off = f * HOP
      let sq = 0
      for (let i = 0; i < N; i++) {
        const s = x[off + i]
        sq += s * s
        re[i] = s * win[i]
        im[i] = 0
      }
      const rms = Math.sqrt(sq / N + 1e-12)
      const frameDb = 20 * Math.log10(rms + 1e-12)
      db[f] = frameDb
      if (frameDb < -50) silentCount++

      const mag = fftMag(re, im)
      if (prevMag) {
        let fl = 0
        for (let b = 0; b < bins; b++) {
          const diff = mag[b] - prevMag[b]
          if (diff > 0) fl += diff
        }
        flux[f - 1] = fl
      }
      prevMag = mag

      if (frameDb > -50) {
        activeCount++
        let totalP = 0
        let logSum = 0
        let maxP = 0
        let speechP = 0
        for (let b = 0; b < bins; b++) {
          const p = mag[b] * mag[b] + 1e-12
          totalP += p
          logSum += Math.log(p)
          if (p > maxP) maxP = p
          const freq = (b * SR) / N
          if (freq >= 300 && freq <= 3400) speechP += p
        }
        const geom = Math.exp(logSum / bins)
        const arith = totalP / bins
        sumFlat += geom / arith
        sumSpeech += speechP / totalP
        sumTonal += maxP / totalP
        let cum = 0
        let rollHz = SR / 2
        const target85 = totalP * 0.85
        for (let b = 0; b < bins; b++) {
          cum += mag[b] * mag[b] + 1e-12
          if (cum >= target85) {
            rollHz = (b * SR) / N
            break
          }
        }
        sumRolloff += rollHz
      }
    }

    const silenceRatio = silentCount / nfr
    if (silenceRatio > 0.9) {
      return { kind: '静音/近乎无声', hasPotentialSpeech: false, summary: '静音或近乎无声' }
    }
    const denom = Math.max(1, activeCount)
    const flatness = sumFlat / denom
    const rolloff85 = sumRolloff / denom
    const speechBand = sumSpeech / denom
    const tonal = sumTonal / denom

    // Beat autocorrelation peak in 60-200 BPM
    const fps = SR / HOP
    let fluxMean = 0
    for (let i = 0; i < flux.length; i++) fluxMean += flux[i]
    fluxMean /= flux.length
    let energy0 = 1e-12
    for (let i = 0; i < flux.length; i++) {
      flux[i] -= fluxMean
      energy0 += flux[i] * flux[i]
    }
    const lo = Math.max(1, Math.round((fps * 60) / 200))
    const hi = Math.min(flux.length - 1, Math.max(lo + 1, Math.round((fps * 60) / 60)))
    let beatPeak = 0
    let bestLag = 0
    for (let lag = lo; lag < hi; lag++) {
      let acc = 0
      for (let i = 0; i < flux.length - lag; i++) acc += flux[i] * flux[i + lag]
      const corr = acc / energy0
      if (corr > beatPeak) {
        beatPeak = corr
        bestLag = lag
      }
    }
    const bpm = bestLag ? Math.round((60 * fps) / bestLag) : 0

    // Per-second loudness swing (p95 - p5)
    const perSec = Math.max(1, Math.round(fps))
    const secDb = []
    for (let i = 0; i < nfr; i += perSec) {
      let s = 0
      const end = Math.min(nfr, i + perSec)
      for (let j = i; j < end; j++) s += db[j]
      secDb.push(s / (end - i))
    }
    secDb.sort((a, b) => a - b)
    const p5 = secDb[Math.floor(secDb.length * 0.05)] ?? 0
    const p95 = secDb[Math.min(secDb.length - 1, Math.floor(secDb.length * 0.95))] ?? 0
    const swing = p95 - p5

    if (tonal >= 0.25 && beatPeak < 0.3) {
      return { kind: '纯音/提示音', hasPotentialSpeech: false, summary: '纯音或提示音，非语音' }
    }
    let musicVotes = 0
    if (beatPeak >= 0.48) musicVotes++
    if (flatness <= 0.022) musicVotes++
    if (swing <= 10.5) musicVotes++
    if (rolloff85 <= 1300) musicVotes++

    if (musicVotes >= 3) {
      return {
        kind: '音乐/BGM 为主',
        hasPotentialSpeech: false,
        summary: `以音乐/BGM 为主${bpm ? `（约 ${bpm} BPM）` : ''}，未见明显人声起伏`,
      }
    }
    return {
      kind: '含人声或音效起伏',
      hasPotentialSpeech: true,
      summary: `有声音轨（语音带占比 ${Math.round(speechBand * 100)}%，动态起伏 ${swing.toFixed(1)} dB${bpm && beatPeak >= 0.35 ? `，含约 ${bpm} BPM 节奏/配乐` : ''}）`,
    }
  } catch (e) {
    if (signal?.aborted) throw e
    reportFallback(db, '视频', '音轨解析失败，继续分析画面', e, signal)
    return { kind: '音轨未解析', hasPotentialSpeech: false, summary: '音轨未能解析' }
  }
}

async function hasLocalWhisper() {
  if (cachedAsr !== null) return cachedAsr
  const py = findOnPath('python') || findOnPath('python3')
  if (!py) return (cachedAsr = '')
  try {
    const { stdout } = await runBin(
      py,
      ['-c', 'import importlib.util as u; print("OK" if u.find_spec("faster_whisper") else "")'],
      { timeout: 5000 },
    )
    cachedAsr = stdout.trim() === 'OK' ? py : ''
  } catch {
    cachedAsr = ''
  }
  return cachedAsr
}

// Optional VAD-gated Whisper ASR with video-watch-plus hallucination filtering
export async function nativeAsr(kit, ffmpeg, file, signal, chat = false) {
  const base = join(dirname(file), 'speech')
  const wav = base + '.wav'
  await runBin(ffmpeg, ['-v', 'error', '-nostdin', ...(chat ? ['-protocol_whitelist','file','-format_whitelist','mp3,wav,ogg,flac,aac,mov,matroska,webm'] : []), '-i', file, '-t', '900', '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], { signal, timeout: 12000 })
  await runBin(kit.cli, ['-ng', '-np', ...(chat ? ['-bs','1','-bo','1'] : []), '-t', '4', '-l', 'auto', '-m', kit.model, '-f', wav, '-oj', '-of', base], { signal, timeout: 38000 })
  const json = JSON.parse(await readFile(base + '.json', 'utf8'))
  const rows = (json.transcription || []).map(item => ({
    s: Number(item.offsets?.from) / 1000, t: item.text?.trim() || '',
  })).filter(item => Number.isFinite(item.s) && item.t && !/^\s*[\[(（【].{0,20}[\])）】]\s*$/.test(item.t))
  return transcriptText(rows, chat)
}
async function tryLocalAsr(home, ffmpeg, filePath, audio, signal, db) {
  if (!audio?.hasPotentialSpeech) return ''
  const kit = whisperPaths(home)
  if (kit) {
    try { return await nativeAsr(kit, ffmpeg, filePath, signal) }
    catch (error) {
      signal?.throwIfAborted()
      reportFallback(db, '视频', '语音转写失败，继续分析画面和字幕', error, signal)
      return ''
    }
  }
  const py = await hasLocalWhisper()
  if (!py) return ''
  const script = `
import json, os, sys
os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
from faster_whisper import WhisperModel
model = WhisperModel(os.environ.get("QQ_FISH_ASR_MODEL", "small"), device="cpu", compute_type="int8", local_files_only=True)
segs, _ = model.transcribe(sys.argv[1], vad_filter=True, beam_size=3)
out = []
for s in segs:
    t = s.text.strip()
    if t and float(s.no_speech_prob) < 0.55:
        out.append({"s": round(s.start, 1), "e": round(s.end, 1), "t": t})
print(json.dumps(out, ensure_ascii=False))
`
  try {
    const { stdout } = await runBin(py, ['-c', script, filePath], { signal, timeout: 22000 })
    const rows = JSON.parse(stdout.trim() || '[]')
    return transcriptText(rows)
  } catch (error) {
    signal?.throwIfAborted()
    reportFallback(db, '视频', '语音转写失败，继续分析画面和字幕', error, signal)
    return ''
  }
}

function transcriptText(rows, chat = false) {
  if (!Array.isArray(rows) || !rows.length) return ''
  // Hallucination check (Iron Law #2): reject if non-overlapping windows repeat identical template text
  const norm = (s) => s.replace(/[\s，。、！？,.!?'"()（）【】]/g, '')
  const keys = rows.map((r) => norm(r.t)).filter(Boolean)
  const uniq = new Set(keys)
  if (rows.length >= 2 && uniq.size === 1) return ''
  if (rows.length >= 4 && uniq.size / keys.length <= 0.5) return ''
  if (chat) return clean(rows.map(r => r.t).join(' '), 1750)
  return clean(rows.slice(0, 16).map((r) => `${fmtTime(r.s)} ${r.t}`).join(' | '), 520)
}

export async function nativeMp4(home, bytes, signal, audio) {
  if (!audio && bytes.subarray(4,8).toString() === 'ftyp') return bytes
  return usingKit(home, async () => {
    const { ffmpeg } = resolveVideoTools(home)
    if (!ffmpeg) throw Error('合并音视频或转换封装需要在视频工具中安装 FFmpeg')
    const dir = await mkdtemp(join(tmpdir(),'fish-mux-'))
    try {
      const input = join(dir,'video')
      const sound = join(dir,'audio')
      const output = join(dir,'out.mp4')
      await writeFile(input,bytes)
      if (audio) await writeFile(sound,audio)
      await runBin(ffmpeg,['-nostdin','-loglevel','error','-protocol_whitelist','file','-i',input,
        ...(audio ? ['-protocol_whitelist','file','-i',sound] : []),
        '-map','0:v:0','-map',audio?'1:a:0':'0:a:0?','-c','copy','-movflags','+faststart',output],{signal})
      return await readFile(output)
    } finally { await rm(dir,{recursive:true,force:true}) }
  })
}

export function analyzeVideoFile(home, bytes, signal, separateAudio, db) {
  return usingKit(home, () => analyzeFile(home, bytes, signal, separateAudio, db))
}

async function analyzeFile(home, bytes, signal, separateAudio, db) {
  const { ffmpeg, ffprobe } = resolveVideoTools(home)
  if (!ffmpeg || !ffprobe) return null

  const dir = await mkdtemp(join(tmpdir(), 'qq-fish-vid-'))
  const filePath = join(dir, 'input.mp4')
  try {
    await writeFile(filePath, bytes)
    const audioPath = separateAudio ? join(dir, 'audio.m4a') : filePath
    if (separateAudio) await writeFile(audioPath, separateAudio)
    signal?.throwIfAborted()

    const meta = await probeMedia(ffprobe, filePath, signal)
    if (!meta.duration && !meta.width) throw Error('未能解析视频元数据')

    const [probes, audio, subtitles] = await Promise.all([
      probeFrames(ffmpeg, filePath, meta.duration, signal, db),
      probeAudio(ffmpeg, audioPath, !!separateAudio || meta.hasAudio, signal, db),
      extractEmbeddedSubtitles(ffmpeg, filePath, meta.hasSubs, signal, db),
    ])
    signal?.throwIfAborted()

    const cuts = probes.filter(x => x.cut).map(x => +x.time.toFixed(2))
    const plan = planTimestamps(meta.duration || 1, probes, meta.fps)
    const [images, transcript] = await Promise.all([
      renderSheets(ffmpeg, filePath, plan, meta, dir, signal, db),
      tryLocalAsr(home, ffmpeg, audioPath, audio, signal, db),
    ])
    signal?.throwIfAborted()

    const parts = [
      `时长 ${meta.duration ? meta.duration.toFixed(1) : '?'} 秒`,
      meta.width && meta.height ? `分辨率 ${meta.width}×${meta.height}` : '',
      `关键帧图版 ${plan.times.length} 帧（${plan.cols}×${plan.rows}，从左到右、从上到下，时间：${plan.times.map(fmtTime).join(' / ')}）`,
      cuts.length ? `检测到 ${cuts.length} 处场景切换（${cuts.slice(0, 10).map(fmtTime).join(' / ')}）` : '',
      images.length > 1 ? `附第 2 张图为底部字幕/文字放大裁切（${plan.cropTimes.map(fmtTime).join(' / ')}）` : '',
      `音轨侦察：${audio.summary}`,
      subtitles ? `内嵌字幕：${subtitles}` : '',
      transcript ? `语音转写（可能有误，结合画面核对）：${transcript}` : audio.hasPotentialSpeech ? '未取得可靠的语音转写，请结合画面与字幕理解，勿编造未听到的台词' : '',
    ].filter(Boolean)

    return {
      images,
      info: parts.join('\n'),
      duration: meta.duration,
      times: plan.times,
      cuts,
      audio,
      subtitles,
      transcript,
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
