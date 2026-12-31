import { spawn } from 'node:child_process'
import { resolveVideoTools } from './video_watch.js'

// Cache only the 8-byte result by content, never the incoming image or inventory row.
const fingerprints = new Map()
export async function cachedDHash(bytes, hash, signal) {
  if (signal?.aborted) return ''
  if (hash && fingerprints.has(hash)) return fingerprints.get(hash)
  const value = await computeDHash(bytes, signal)
  if (hash && value) {
    if (fingerprints.size >= 128) fingerprints.delete(fingerprints.keys().next().value)
    fingerprints.set(hash, value)
  }
  return value
}

// 64-bit horizontal difference hash (dHash) over a 9x8 grayscale thumbnail.
// Fast (~25ms via local ffmpeg pipe, zero temp files), resilient to QQ recompression,
// format conversion (PNG/JPG/WebP/GIF), resizing, and minor borders.
export function computeDHash(bytes, signal) {
  return new Promise((resolve) => {
    if (!bytes?.length || signal?.aborted) return resolve('')
    const { ffmpeg } = resolveVideoTools()
    if (!ffmpeg) return resolve('')
    let done = false
    const finish = (val) => {
      if (done) return
      done = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve(val)
    }
    let child
    try {
      child = spawn(
        ffmpeg,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          'pipe:0',
          '-frames:v',
          '1',
          '-vf',
          'scale=9:8:flags=area,format=gray',
          '-f',
          'rawvideo',
          'pipe:1',
        ],
        { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true },
      )
    } catch {
      return finish('')
    }
    const onAbort = () => {
      try {
        child.kill('SIGKILL')
      } catch {}
      finish('')
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL')
      } catch {}
      finish('')
    }, 4000)
    timer.unref?.()

    const chunks = []
    child.stdout.on('data', (d) => chunks.push(d))
    child.on('error', () => finish(''))
    child.on('close', () => {
      const buf = Buffer.concat(chunks)
      if (buf.length < 72) return finish('')
      let bits = 0n
      for (let y = 0; y < 8; y++) {
        const off = y * 9
        for (let x = 0; x < 8; x++) {
          bits = (bits << 1n) | (buf[off + x] > buf[off + x + 1] ? 1n : 0n)
        }
      }
      finish(bits.toString(16).padStart(16, '0'))
    })
    child.stdin.on('error', () => {})
    try {
      child.stdin.end(Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes))
    } catch {
      finish('')
    }
  })
}

export function hamming(a, b) {
  if (!a || !b || a.length !== 16 || b.length !== 16) return 64
  try {
    let x = BigInt('0x' + a) ^ BigInt('0x' + b)
    let d = 0
    while (x) {
      x &= x - 1n
      d++
    }
    return d
  } catch {
    return 64
  }
}

export function findSimilarArt(db, vhash, maxDist = 6) {
  if (!vhash || vhash.length !== 16) return null
  let best = null
  const rows = db.all("SELECT id, name, vhash FROM art WHERE vhash <> ''")
  for (const row of rows) {
    const dist = hamming(vhash, row.vhash)
    if (dist <= maxDist && (!best || dist < best.dist)) {
      best = { id: row.id, name: row.name, dist }
      if (dist === 0) break
    }
  }
  return best
}

export async function backfillVHashes(db, limit = 60, signal) {
  const rows = db.all("SELECT id FROM art WHERE vhash = '' OR vhash IS NULL LIMIT ?", limit)
  if (!rows.length) return 0
  let updated = 0
  const queue = [...rows]
  const worker = async () => {
    while (queue.length && !signal?.aborted) {
      const { id } = queue.shift()
      try {
        const art = db.art(id)
        if (!art?.bytes?.length) continue
        const vh = await computeDHash(art.bytes, signal)
        if (vh && db.db.isOpen) {
          db.run('UPDATE art SET vhash=? WHERE id=?', vh, id)
          updated++
        }
      } catch {}
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, rows.length) }, worker))
  return updated
}
