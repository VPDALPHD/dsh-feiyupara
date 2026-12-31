import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { dimensions } from './sight.js'
import { mediaType } from './store.js'
import { resolveVideoTools } from './video_tools.js'

const run = promisify(execFile)

// Decode once, then slide the crop along the long axis. Adjacent views overlap
// so a text line or a comic panel on the boundary can be read in context.
export async function forwardSlices(home, data, signal) {
  const type = mediaType(data)
  if (type === 'image/gif' ||
      (type === 'image/webp' && data.toString('ascii', 12, 16) === 'VP8X' && (data[20] & 2)) ||
      (type === 'image/png' && data.includes('acTL', 8) && data.indexOf('acTL') < data.indexOf('IDAT'))) return
  const [w, h] = dimensions(data, type)
  const long = Math.max(w, h), short = Math.min(w, h)
  if (!short || long < 2000 || long < 2.4 * short) return
  if (w * h > 64000000) throw Error('长图像素过多')
  const { ffmpeg } = resolveVideoTools(home)
  if (!ffmpeg) throw Error('缺少长图解码器')
  const count = Math.min(32, Math.ceil((long - 96) / (Math.min(1800, Math.max(1100, short * 1.6)) - 96)))
  const span = Math.ceil((long - 96) / count) + 96
  const pos = 'round(n*' + (long - span) + '/' + (count - 1) + ')'
  const crop = h > w ? 'iw:' + span + ':0:' + pos : span + ':ih:' + pos + ':0'
  const filter = [
    'loop=loop=' + (count - 1) + ':size=1:start=0',
    'crop=' + crop + ':exact=1',
    "scale='min(iw,1800)':'min(ih,1800)':force_original_aspect_ratio=decrease",
  ].join(',')
  const dir = await mkdtemp(join(tmpdir(), 'fish-forward-'))
  try {
    await writeFile(join(dir, 'image'), data, { signal })
    await run(ffmpeg, [
      '-nostdin', '-v', 'error', '-noautorotate', '-f', 'image2pipe', '-c:v',
      type === 'image/jpeg' ? 'mjpeg' : type.slice(6), '-i', 'image',
      '-vf', filter, '-frames:v', String(count), '-fps_mode', 'passthrough', '-q:v', '2', '%d.jpg',
    ], { cwd: dir, windowsHide: true, timeout: 20000, signal })
    const frames = await Promise.all(Array.from({ length: count }, (_, i) =>
      readFile(join(dir, (i + 1) + '.jpg'), { signal })))
    return { frames, direction: h > w ? '从上到下' : '从左到右' }
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  }
}
