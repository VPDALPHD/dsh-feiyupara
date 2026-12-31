import { reportFailure, reportFallback } from './errors.js'
import { isIPv4, BlockList } from 'node:net'
import { extraText } from './method-tools.js'

const limit = 2 * 1024 * 1024,
  pageSize = 8000
export function txtName(data) {
  const name = [data?.name, data?.file_name, data?.filename, data?.file].find(
    (x) => typeof x === 'string' && /\.txt$/i.test(x.trim()),
  )
  if (!name) return ''
  return name
    .trim()
    .split(/[\\/]/)
    .pop()
    .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069【】]/g, ' ')
    .slice(-120)
}
export const txtLabel = (d) => '【QQ TXT：' + txtName(d) + '】'
const blocked = new BlockList()
for (const [ip, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
])
  blocked.addSubnet(ip, bits)
export function qqFileUrl(value) {
  try {
    const u = new URL(value)
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return
    // SnowLUma returns QQ download links with a numeric CDN address.
    if (
      isIPv4(u.hostname)
        ? !blocked.check(u.hostname) && u.pathname.startsWith('/asn.com/')
        : /(^|\.)(qq\.com|qq\.com\.cn|weiyun\.com)$/.test(u.hostname)
    )
      return u
  } catch {}
}
async function download(d, bot, key, signal) {
  if (Number(d.file_size || d.size) > limit) throw Error('文件超过 2 MiB')
  const fid = String(d.file_id || d.fileId || d.id || '')
  const sources = [() => d]
  if (/^\/?[\w.{}+=@-]{1,512}$/.test(fid) && !fid.includes('..')) {
    const group = key.startsWith('g:')
    sources.push(
      () =>
        bot.action(group ? 'get_group_file_url' : 'get_private_file_url', {
          file_id: fid,
          ...(group
            ? { group_id: Number(key.slice(2)), busid: Number(d.busid || d.bus_id) || 0 }
            : { user_id: Number(key.slice(2)) }),
        }),
      () => bot.action('get_file', { file: fid, file_id: fid }),
    )
  }
  const seen = new Set()
  for (const source of sources) {
    signal.throwIfAborted()
    let obj
    try {
      obj = await source()
    } catch {
      continue
    }
    if (obj !== d && typeof obj?.base64 === 'string' && obj.base64) {
      if (obj.base64.length > Math.ceil(limit / 3) * 4 + 10) throw Error('文件超过 2 MiB')
      return Buffer.from(obj.base64.replace(/^base64:\/\//, ''), 'base64')
    }
    const url = qqFileUrl(obj?.url || obj?.file_url)
    if (!url || seen.has(url.href)) continue
    seen.add(url.href)
    try {
      const res = await fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
        redirect: 'error',
        credentials: 'omit',
      })
      if (!res.ok || /text\/html/i.test(res.headers.get('content-type') || '')) {
        await res.body?.cancel()
        continue
      }
      const chunks = []
      let size = 0
      for await (const chunk of res.body) {
        size += chunk.length
        if (size > limit) throw Error('文件超过 2 MiB')
        chunks.push(chunk)
      }
      const bytes = Buffer.concat(chunks)
      if (!/^\s*<(?:!doctype html|html\b)/i.test(bytes.subarray(0, 128).toString())) return bytes
    } catch (err) {
      if (err.message === '文件超过 2 MiB') throw err
    }
  }
  throw Error('QQ 文件下载失败或已过期')
}
function decode(bytes) {
  if (bytes.length > limit) throw Error('文件超过 2 MiB')
  const bom = bytes.subarray(0, 2).toString('hex')
  for (const encoding of bom === 'fffe'
    ? ['utf-16le']
    : bom === 'feff'
      ? ['utf-16be']
      : ['utf-8', 'gb18030']) {
    try {
      const text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
      if (/[\x00-\x08\x0e-\x1f\x7f]/.test(text)) break
      return { text, encoding }
    } catch {}
  }
  throw Error('文件含二进制数据或编码无法识别')
}

export function txtMeta(files) {
  return files.map((d) => ({ name: txtName(d), bytes: Number(d.file_size || d.size) || undefined }))
}

// Bind local ordinals once per turn. Only verified OneBot segments supply download locations.
export function txtReader({ db, bridge, items, history, room, normalize, signal, methods }) {
  const bot = bridge.self,
    session = bridge.session,
    floor = db.contextStart(room)
  const files = [],
    seen = new Set()
  function add(row, source) {
    if (
      !row ||
      row.mine ||
      row.room !== room ||
      !row.mid ||
      seen.has(row.mid) ||
      db.config.blocked.includes(row.uid)
    )
      return
    const id = row.seq || row.id
    const meta = row.txtFiles ? txtMeta(row.txtFiles) : id && db.detail(id).txtAttachments
    if (!meta?.length) return
    seen.add(row.mid)
    for (const [slot, file] of meta.entries()) {
      if (files.length >= 10) break
      files.push({
        id,
        row,
        slot,
        data: row.txtFiles?.[slot],
        info: { file: files.length + 1, source, sender: row.nick, uid: row.uid, ...file },
      })
    }
  }
  for (const x of items) add(x.ref, '引用')
  for (const x of [...items].reverse()) add(x, '本轮')
  for (const x of [...history].reverse()) if (x.text?.includes('【QQ TXT：')) add(x, '近期')
  if (!files.length) return
  function valid({ row, id }) {
    signal.throwIfAborted()
    return (
      bridge.self === bot &&
      bridge.session === session &&
      db.contextStart(room) === floor &&
      !db.config.blocked.includes(row.uid) &&
      (row.remote ||
        (id > floor &&
          !db.detail(id).memoryHidden &&
          db.one(
            "SELECT 1 FROM chat WHERE id=? AND room=? AND mid=? AND uid=? AND mine=0 AND reason NOT IN ('管理','工作')",
            id,
            room,
            row.mid,
            row.uid,
          )))
    )
  }
  return {
    catalog: files.map((f) => f.info),
    async preview() {
      // History remains available by tool without resending its contents every turn.
      const timeout = AbortSignal.timeout(12000)
      return Promise.all(files.map(async ({ info }) => {
        if (info.source === '近期') return info
        try {
          const first = await this.read({ file: info.file }, timeout)
          if (first.error) return { ...info, error: first.error }
          const chars = Array.from(first.text)
          const full = first.pages === 1 && chars.length <= 4000
          return {
            ...info, pages: first.pages,
            ...(full ? { 全文: first.text } : { 开头预览: chars.slice(0, 600).join('') }),
          }
        } catch (error) {
          signal.throwIfAborted()
          reportFallback(db, '附件', 'TXT 预览未完成，可继续按需读取', error, timeout)
          return { ...info, error: '预览暂不可用，可用 read_qq_txt 重试' }
        }
      }))
    },
    ids: files.map((f) => f.id).filter(Boolean),
    async read({ file, page = 1, find }, toolSignal) {
      const entry = files[file - 1]
      if (!entry || !valid(entry)) return { error: '附件不可用' }
      const { row, info, slot } = entry
      const stop = AbortSignal.any([signal, toolSignal].filter(Boolean))
      if (!entry.data) {
        if (!/^-?\d+$/.test(row.mid) || !Number.isSafeInteger(+row.mid)) return { error: '原消息编号不可用' }
        const raw = await bridge.action('get_msg', { message_id: Number(row.mid) }).catch(error => {
          if (valid(entry)) reportFailure(db, '附件', 'TXT 原消息回查失败', error, stop)
          return null
        })
        if (
          !raw ||
          raw.recalled ||
          String(raw.message_id) !== row.mid ||
          (raw.self_id != null && String(raw.self_id) !== bot) ||
          !valid(entry)
        )
          return { error: '原消息已不可用' }
        const src = normalize(
          { ...raw, post_type: 'message', user_id: raw.user_id ?? raw.sender?.user_id },
          bot,
          { history: true },
        )
        const data = src?.txtFiles?.[slot]
        if (src?.room !== room || src.uid !== row.uid || !data || txtName(data) !== info.name)
          return { error: '找不到对应附件' }
        entry.data = data
      }
      try {
        entry.pending ??= download(entry.data, bridge, room.slice(bot.length + 1), stop).then(decode)
        const { text, encoding } = await entry.pending
        stop.throwIfAborted()
        if (!valid(entry)) return { error: '附件已不可用' }
        const pages = Math.max(1, Math.ceil(text.length / pageSize))
        const detail = { file, name: info.name, encoding, chars: text.length, pages }
        if (find) {
          const matches = []
          for (
            let i = text.indexOf(find);
            i >= 0 && matches.length < 20;
            i = text.indexOf(find, i + find.length)
          ) {
            matches.push({
              page: Math.floor(i / pageSize) + 1,
              excerpt: text.slice(Math.max(0, i - 90), i + find.length + 90),
            })
          }
          const alternative = !matches.length && extraText(db,methods,room,entry,find,text,pageSize)
          return { ...detail, matches, ...(alternative ? { alternative } : {}) }
        }
        if (page > pages) return { ...detail, error: '超出页数' }
        const edge = (n) => (/[\udc00-\udfff]/.test(text[n] || '') ? n - 1 : n)
        return {
          ...detail,
          page,
          nextPage: page < pages ? page + 1 : null,
          text: text.slice(edge((page - 1) * pageSize), edge(page * pageSize)),
        }
      } catch (err) {
        entry.pending = null
        stop.throwIfAborted()
        if (err.message !== '文件超过 2 MiB' && valid(entry))
          reportFailure(db, '附件', 'QQ TXT 下载或解码失败', err, stop)
        return { error: err.message }
      }
    },
  }
}
