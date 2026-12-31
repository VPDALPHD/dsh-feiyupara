import { Reader } from './browser.js'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { check } from './config.js'

// A single local page decodes images in the browser sandbox. Nothing is uploaded by the decoder.
async function render(encoded, type, preview) {
  const bytes = Uint8Array.from(atob(encoded), (x) => x.charCodeAt(0))
  const sheet = document.createElement('canvas')
  const ctx = sheet.getContext('2d', { alpha: false })
  function paint(bitmap, w, h, i, n) {
    if (!i) {
      const side = preview ? 156 : n === 1 ? 960 : 380
      const scale = Math.min(side / w, side / h, preview ? 1 : 2)
      sheet.width = Math.max(1, Math.round(w * scale)) * n
      sheet.height = Math.max(1, Math.round(h * scale))
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, sheet.width, sheet.height)
    }
    const x = sheet.width / n
    ctx.drawImage(bitmap, i * x, 0, x, sheet.height)
    if (i) {
      ctx.fillStyle = '#a9c1d7'
      ctx.fillRect(i * x - 1, 0, 2, sheet.height)
    }
  }
  let n = 1
  if (!preview && (type === 'image/gif' || type === 'image/webp') && typeof ImageDecoder !== 'undefined') {
    const decoder = new ImageDecoder({ data: bytes, type })
    try {
      await decoder.tracks.ready
      const count = decoder.tracks.selectedTrack.frameCount
      n = Math.min(count, 5)
      for (let i = 0; i < n; i++) {
        const { image } = await decoder.decode({
          frameIndex: Math.round((i * (count - 1)) / Math.max(1, n - 1)),
        })
        try {
          paint(image, image.displayWidth, image.displayHeight, i, n)
        } finally {
          image.close()
        }
      }
    } finally {
      decoder.close()
    }
  } else {
    const bitmap = await createImageBitmap(new Blob([bytes], { type }))
    try {
      paint(bitmap, bitmap.width, bitmap.height, 0, 1)
    } finally {
      bitmap.close()
    }
  }
  return { n, data: sheet.toDataURL('image/jpeg', preview ? 0.78 : 0.91).split(',')[1] }
}
export class Poster {
  constructor(home, dir = 'sticker') {
    this.home = home
    this.dir = dir
  }
  async open() {
    const dir = join(this.home, 'browser', this.dir)
    const r = (this.reader = new Reader(dir))
    await r.open()
    const file = join(dir, 'blank.html')
    writeFileSync(file, '<!doctype html><meta charset=utf-8><title>表情预览</title>')
    await r.go(pathToFileURL(file).href)
    return this
  }
  async render(a, preview = false) {
    if (!this.reader?.proc) await this.open()
    const out = await this.reader.eval(
      render,
      [Buffer.from(a.bytes).toString('base64'), a.type, preview],
      20000,
    )
    check(out?.data && out.n, '无法读取这张表情')
    return { bytes: Buffer.from(out.data, 'base64'), frames: out.n }
  }
  async close() {
    await this.reader?.close()
  }
}
