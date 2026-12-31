import { reportFailure, reportFallback } from './errors.js'
import { mkdtemp, readFile, writeFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import timers from 'node:timers/promises'
import { join, isAbsolute } from 'node:path'
import { clean } from './config.js'
import { resolveVideoTools, usingKit, whisperPaths } from './video_tools.js'
import { nativeAsr } from './video_watch.js'

const limit = 12 * 1024 * 1024
const missing = '[语音，无法听取]'

// QQ SILK needs the gateway decoder. Never open a path supplied by the sender.
async function audioBytes(bridge, data) {
  const file = data.file || data.file_id
  if (!file) return
  const audio = String(file).startsWith('base64://') ? {base64:file} :
    await bridge.action('get_record', {file, out_format:'mp3'})
  if (audio?.base64) {
    const encoded = String(audio.base64).replace(/^base64:\/\//, '')
    if (encoded.length <= limit * 4 / 3) return Buffer.from(encoded, 'base64')
  } else if (typeof audio?.file === 'string' && isAbsolute(audio.file) && !/^[\\/]{2}/.test(audio.file)) {
    const info = await stat(audio.file)
    if (info.isFile() && info.size <= limit) return readFile(audio.file)
  }
}

async function recognizeLocal(home, bridge, data, signal) {
  const kit = whisperPaths(home)
  if (!kit) return ''
  const {ffmpeg} = resolveVideoTools(home)
  if (!ffmpeg) return ''
  const bytes = await audioBytes(bridge, data)
  signal.throwIfAborted()
  if (!bytes?.length || bytes.length > limit) return ''
  const dir = await mkdtemp(join(tmpdir(), 'fish-voice-'))
  try {
    const file = join(dir, 'input.audio')
    await writeFile(file, bytes)
    return await usingKit(home, () => nativeAsr(kit, ffmpeg, file, signal, true))
  } finally {
    await rm(dir, {recursive:true, force:true, maxRetries:2})
  }
}

export async function transcribeMessage(m, read) {
  const {parts, records} = m.voice
  delete m.voice
  let text = parts[0], heard = false
  for (const [i, data] of records.entries()) {
    let words
    try {
      const result = await read(data, i)
      if (typeof result === 'string') words = clean(result, 1750)
    } catch {}
    if (words) heard = true
    text += (words ? '【' + words + '（语音）】' : missing) + parts[i+1]
  }
  m.text = clean(text, 1800)
  if (heard) m.rawText = m.text
}

// QQ identifies a voice by the original OneBot message ID, including negative IDs.
// SnowLuma resolves only the first record in a message.
async function recognizeQQ(bridge, mid, pttRetry = false) {
  try {
    const result = await bridge.action('fetch_ptt_text', {message_id:Number(mid)}, {pttRetry})
    return {text:typeof result?.text === 'string' ? clean(result.text, 1750) : ''}
  } catch (error) {
    return {error}
  }
}

function qqFailure(error, retried) {
  if (retried && error?.pttCode === -1150) return 'QQ 语音转写重试仍失败（错误码 -1150）'
  const prefix = retried ? 'QQ 转写返回 -1150，重试' : 'QQ 转写'
  if (!error) return retried ? prefix + '未返回有效转写' : 'QQ 未返回有效转写'
  if (Number.isInteger(error.pttCode)) return prefix + '失败（错误码 ' + error.pttCode + '）'
  if (error.pttTimeout || error.message === 'fetch_ptt_text 超时') return prefix + '超时'
  return prefix + '接口调用失败'
}

export class ChatVoice {
  constructor(read = recognizeLocal) { this.read = read }
  rooms = new Map()
  tail = Promise.resolve()
  controller = new AbortController()
  reset() {
    this.controller.abort()
    this.controller = new AbortController()
    this.rooms.clear()
  }
  enqueue(m, home, bridge, valid, save) {
    const signal = this.controller.signal
    const active = () => !signal.aborted && valid()
    // Keep each conversation in order without blocking other rooms on QQ.
    const previous = this.rooms.get(m.room) || Promise.resolve()
    const task = previous.catch(() => {}).then(async () => {
      if (!active()) return
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(60000)])
      const sources = new Set()
      const total = m.voice.records.length
      let heard = 0, fallback = '', qqError, localError
      await transcribeMessage(m, async (data, index) => {
        if (deadline.aborted || !active()) return
        if (index === 0 && /^-?\d+$/.test(m.mid) && Number.isSafeInteger(Number(m.mid))) {
          let result = await recognizeQQ(bridge, m.mid)
          if (!active() || deadline.aborted) return
          // Newly arrived group recordings can return -1150 and transcribe on a later request.
          const retry = m.group && result.error?.pttCode === -1150
          if (retry) {
            await timers.setTimeout(1500, undefined, {signal:deadline})
            if (!active() || deadline.aborted) return
            result = await recognizeQQ(bridge, m.mid, true)
            if (!active() || deadline.aborted) return
          }
          if (result.text) {
            if (retry) bridge.db?.log?.('语音', 'QQ 群语音转写重试成功（首次返回 -1150）', false)
            heard++
            sources.add('qq')
            return result.text
          }
          qqError = result.error
          fallback = qqFailure(qqError, retry)
        }
        // Only the Whisper fallback needs exclusive access to the local model.
        const local = this.tail.then(() => {
          if (active() && !deadline.aborted) return this.read(home, bridge, data, deadline)
        })
        this.tail = local.then(() => {}, () => {})
        const text = await local.catch(error => { localError = error })
        if (typeof text === 'string' && clean(text)) {
          heard++
          sources.add('local')
        }
        return text
      })
      if (!active()) return
      if (heard < total) {
        const reason = deadline.aborted ? '转写超时' : '未能转写'
        const report = heard ? reportFallback : reportFailure
        const cause = fallback ? fallback + '，' : ''
        report(bridge.db, '语音', cause + (total - heard) + ' 段语音' + reason + '，保留其余内容',
          localError || qqError, deadline)
      } else if (fallback) {
        reportFallback(bridge.db, '语音', fallback + '，已由本机转写', qqError, deadline)
      }
      save?.([...sources].join('+') || 'unavailable')
    }).finally(() => {
      if (this.rooms.get(m.room) === task) this.rooms.delete(m.room)
    })
    this.rooms.set(m.room, task)
    return task
  }
}
