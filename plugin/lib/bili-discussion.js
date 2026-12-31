import { check, clean } from './config.js'
import { setTimeout as wait } from 'node:timers/promises'

// BiliBot's candidate tree uses six top-level replies, three children each,
// and at most two extra requests. Website IDs stay strings, including 64-bit rpids.
const noise = /欢迎关注|点赞关注|抽奖|加群|加我(?:QQ|微信)|扫码|vx[:：]|领福利|加[微群]信|进群|私信领取/i
export const biliNumber = (value) => {
  if (typeof value !== 'string' && !Number.isSafeInteger(value)) return ''
  return /^(?!0)\d{1,20}$/.test(String(value)) ? String(value) : ''
}
export function stripPrefix(text) {
  return String(text || '')
    .trim()
    .replace(/^(?:(?:回复|回覆)\s*[@＠][^:\n：]{1,80}\s*[:：]\s*)+/u, '')
    .trim()
}
const inline = (text, n) =>
  clean(text, n * 3)
    .replace(/\s+/g, ' ')
    .slice(0, n)
function targetOf(raw, mid, root = '') {
  if (!raw || typeof raw !== 'object' || !mid) return
  const id = biliNumber(raw.rpid_str || raw.rpid)
  const author = biliNumber(raw.mid || raw.member?.mid)
  const owner = biliNumber(raw.root_str || raw.root)
  if (!id || id === root || !author || author === mid || (owner && owner !== root)) return
  if (typeof raw.content?.message !== 'string' || Number(raw.state) < 0) return
  const full = inline(stripPrefix(raw.content.message), 1000)
  const text = full.slice(0, root ? 80 : 120)
  if (!/[\p{L}\p{N}]/u.test(text.replace(/\[[^\[\]\n]{1,30}\]/gu, '')) || noise.test(full)) return
  return {
    id,
    root: root || id,
    author,
    name: inline(raw.member?.uname, 40) || '观众',
    text,
    full,
    likes: Math.max(0, Number(raw.like) || 0),
    level: root ? 2 : 1,
  }
}
export function candidates(rows, mid, extra = new Map()) {
  const targets = new Map(),
    seen = new Set()
  let n = 0
  for (const item of rows) {
    const top = targetOf(item, String(mid || ''))
    if (!top || seen.has(top.id)) continue
    const label = 'C' + ++n
    seen.add(top.id)
    targets.set(label, top)
    let j = 0
    for (const sub of [...(Array.isArray(item.replies) ? item.replies : []), ...(extra.get(top.id) || [])]) {
      const child = targetOf(sub, String(mid), top.id)
      if (!child || seen.has(child.id)) continue
      seen.add(child.id)
      targets.set(label + '-' + ++j, child)
      if (j === 3) break
    }
    if (n === 6) break
  }
  return targets
}
export function formatCandidates(targets) {
  if (!targets || !targets.size) return '（暂无可选热评。想评论时选 video。）'
  const lines = []
  for (const [id, item] of targets) {
    const indent = item.level === 2 ? '  └─ ' : ''
    lines.push(`${indent}[${id}] ${item.name || '观众'}（赞${item.likes}） ${item.text}`)
  }
  return lines.join('\n')
}
export function commentError(code) {
  if ([-101, -111].includes(code)) return 'B 站登录已失效，请重新扫码'
  if ([-352, -403, -412, 12015].includes(code)) return 'B 站限制了本次互动，请稍后在浏览器中检查'
  if (code === 12002) return '视频评论区已关闭'
  if ([12009, 12022].includes(code)) return '原评论已失效'
  if (code === 12025) return 'B 站未通过这条评论'
  return 'B 站未接受评论' + (Number.isInteger(code) ? '（' + code + '）' : '')
}

// Runs via Reader.eval in the isolated world of 大肥鱼小窝's own Bilibili tab.
// No login material is returned to the model, panel, sqlite or the host logs.
export async function biliPage(action, args) {
  const page = () =>
    location.origin === 'https://www.bilibili.com' &&
    location.pathname.split('/')[1] === 'video' &&
    location.pathname.split('/')[2] === args.bvid &&
    Number(new URL(location.href).searchParams.get('p') || '1') === args.part
  const digits = (x) => (typeof x === 'string' || Number.isSafeInteger(x)) && /^[1-9]\d{0,19}$/.test(String(x))
  const cookie = (key) =>
    document.cookie
      .split(/;\s*/)
      .find((part) => part.startsWith(key + '='))
      ?.slice(key.length + 1) || ''
  const error = (reason) => ({ error: reason })
  if (!page() || !/^BV[a-zA-Z0-9]{10}$/.test(args.bvid)) return error('播放页已切换，已取消评论')
  const origin = 'https://api.bilibili.com/x/'
  const request = async (url, init = {}, max = 1600000) => {
    const res = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(5200),
      ...init,
    })
    if (!res.ok || Number(res.headers.get('content-length')) > max) throw Error('获取 B 站信息失败')
    const raw = await res.text()
    if (raw.length > max) throw Error('B 站返回内容过长')
    // Keep decimal strings intact even on Chrome versions without JSON.parse context.
    return JSON.parse(
      raw.replace(/(?<!\\)("(?:mid|oid|aid|cid|rpid|root|parent|id)"\s*:\s*)(\d{16,})(?=\s*[,}])/g, '$1"$2"'),
    )
  }
  const get = (path, params = {}) => request(origin + path + '?' + new URLSearchParams(params))
  const list = (data) => (Array.isArray(data) ? data : [])
  const trim = (raw, children = false) => ({
    rpid: raw?.rpid_str || raw?.rpid,
    root: raw?.root_str || raw?.root,
    state: raw?.state,
    mid: raw?.mid || raw?.member?.mid,
    member: { uname: String(raw?.member?.uname || '').slice(0, 80) },
    like: raw?.like,
    rcount: raw?.rcount,
    content: { message: typeof raw?.content?.message === 'string' ? raw.content.message.slice(0, 1100) : '' },
    replies: children
      ? list(raw?.replies)
          .slice(0, 10)
          .map((c) => trim(c))
      : [],
  })
  const nav = async () => {
    const r = await get('web-interface/nav')
    return r.code === 0 && r.data?.isLogin === true && digits(r.data.mid) ? String(r.data.mid) : ''
  }
  const hot = (oid) => get('v2/reply/main', { oid, type: 1, mode: 3, ps: 8 })
  if (action === 'open') {
    const mid = await nav()
    if (!mid || !cookie('bili_jct') || cookie('DedeUserID') !== mid) return error('请在「看视频」里扫码登录 B 站')
    const v = await get('web-interface/view', { bvid: args.bvid })
    const data = v.data
    if (v.code !== 0 || data?.bvid !== args.bvid || !digits(data.aid)) return error('未能核对视频，已取消评论')
    if (String(data.owner?.mid) === mid) return error('跳过自己的投稿')
    const aid = String(data.aid)
    const cid = String(data.pages?.[args.part - 1]?.cid || (args.part === 1 ? data.cid : '') || '')
    if (!digits(cid)) return error('未能核对视频分 P')
    const comments = await hot(aid)
    if (comments.code !== 0) return { code: comments.code, error: '评论区暂时不可用' }
    if (comments.data?.control?.is_forbid_reply) return error('视频评论区已关闭或限制评论')
    const roots = list(comments.data?.replies)
      .slice(0, 12)
      .map((x) => trim(x, true))
    const danmaku = async () => {
      const res = await fetch(origin + 'v1/dm/list.so?oid=' + cid, {
        credentials: 'include',
        redirect: 'error',
        signal: AbortSignal.timeout(3200),
      })
      if (!res.ok || Number(res.headers.get('content-length')) > 1500000) return []
      const text = await res.text()
      if (text.length > 2000000 || /<!DOCTYPE|<!ENTITY/i.test(text)) return []
      const xml = new DOMParser().parseFromString(text, 'application/xml')
      if (xml.querySelector('chatid')?.textContent && xml.querySelector('chatid').textContent !== cid) return []
      const all = [...xml.querySelectorAll('d[p]')].filter((d) => d.textContent?.trim()).slice(0, 3500)
      const selected = new Map()
      for (let i = 0; i < Math.min(all.length, 18); i++) {
        const node = all[Math.floor((i * all.length) / Math.min(18, all.length))]
        const time = Math.trunc(Number(node.getAttribute('p').split(',')[0]))
        const body = node.textContent.trim().slice(0, 60)
        if (Number.isFinite(time) && time >= 0 && !selected.has(body)) selected.set(body, time)
      }
      return [...selected].map(([v, k]) => [k, v]).sort((a, b) => a[0] - b[0])
    }
    const [tags, dm] = await Promise.all([
      get('tag/archive/tags', { bvid: args.bvid })
        .then((r) =>
          list(r.data)
            .slice(0, 10)
            .map((t) => String(t.tag_name || '').slice(0, 32)),
        )
        .catch(() => []),
      danmaku().catch(() => []),
    ])
    if (!page()) return error('播放页已切换，已取消评论')
    return {
      bvid: data.bvid,
      part: args.part,
      aid,
      cid,
      mid,
      roots,
      tags,
      dm,
      category: String(data.tname || '').slice(0, 50),
    }
  }
  if (!digits(args.aid) || !digits(args.mid) || cookie('DedeUserID') !== args.mid)
    return error('B 站账号已变化，已取消评论')
  if (action === 'post') {
    if (
      typeof args.text !== 'string' ||
      !args.text.trim() ||
      (!digits(args.root) && args.root !== '0') ||
      (!digits(args.parent) && args.parent !== '0') ||
      (args.root === '0') !== (args.parent === '0')
    )
      return error('评论目标无效')
    const csrf = cookie('bili_jct')
    if (!csrf) return error('请重新登录 B 站')
    const body = new URLSearchParams({
      oid: args.aid,
      type: '1',
      root: args.root,
      parent: args.parent,
      message: args.text,
      csrf,
    })
    const r = await request(origin + 'v2/reply/add', { method: 'POST', body })
    const id = r.data?.rpid_str || r.data?.rpid || r.data?.reply?.rpid_str || r.data?.reply?.rpid
    return { code: r.code, rpid: digits(id) ? String(id) : '' }
  }
  if (action === 'verify' && (await nav()) !== args.mid) return error('B 站账号已变化，已取消评论')
  if (action === 'verify' && args.root === '0') return { ready: page() }
  if (!['verify', 'more'].includes(action) || !digits(args.root)) return error('评论目标无效')
  const r = await get('v2/reply/reply', { oid: args.aid, type: 1, root: args.root, pn: 1, ps: 20 })
  if (r.code !== 0) return { code: r.code, error: '原评论已失效或暂时无法核对' }
  const children = list(r.data?.replies)
    .slice(0, 20)
    .map((x) => trim(x))
  if (action === 'more') return { children: children.slice(0, 8) }
  const root = r.data?.root
  const rootAlive = String(root?.rpid_str || root?.rpid) === args.root && Number(root?.state ?? 0) >= 0
  const selected = rootAlive ? [trim(root, true), ...children] : []
  if (
    !selected.length ||
    (args.parent !== args.root && !selected.slice(1).some((x) => String(x.rpid) === args.parent))
  ) {
    const latest = await hot(args.aid)
    if (latest.code === 0)
      selected.push(
        ...list(latest.data?.replies)
          .map((x) => trim(x, true))
          .filter((x) => String(x.rpid) === args.root),
      )
  }
  const match = selected.flatMap((x) => [x, ...x.replies]).find((x) => String(x.rpid) === args.parent)
  return { ready: page(), rootAlive, match }
}
const idsOf = (info) => ({ bvid: info.bvid, part: info.part, mid: info.mid, aid: info.aid })
async function read(reader, op, args, signal) {
  signal.throwIfAborted()
  const r = await reader.eval(biliPage, [op, args], op === 'open' ? 24500 : 18500)
  signal.throwIfAborted()
  check(r && !r.error, r?.code ? commentError(r.code) : r?.error || 'B 站暂时不可用')
  return r
}
export async function discussion(reader, entry, signal) {
  const url = new URL(entry.url)
  const bvid = url.pathname.split('/')[2]
  const part = Number(url.searchParams.get('p') || '1')
  check(url.origin === 'https://www.bilibili.com' && /^BV[a-zA-Z0-9]{10}$/.test(bvid), '仅支持 B 站视频')
  const info = await read(reader, 'open', { bvid, part }, signal)
  check(
    info.bvid === bvid && info.part === part && biliNumber(info.aid) && biliNumber(info.mid),
    '未能核对 B 站视频与账号',
  )
  const extra = new Map()
  for (const [key, root] of candidates(info.roots, info.mid)) {
    if (root.level !== 1) continue
    const raw = info.roots.find((x) => biliNumber(x.rpid_str || x.rpid) === root.id)
    const wanted = Math.min(3, Number(raw?.rcount) || 0)
    if (!wanted || candidates([raw], info.mid).size > wanted) continue
    await wait(500, undefined, { signal })
    try {
      const r = await read(reader, 'more', { ...idsOf(info), root: root.id }, signal)
      extra.set(root.id, r.children || [])
    } catch {
      // Expanding the hot list is optional. The chosen target is checked again before sending.
      signal.throwIfAborted()
      break
    }
    if (extra.size === 2) break
  }
  info.targets = candidates(info.roots, info.mid, extra)
  return info
}
export function destination(info, target) {
  return { ...idsOf(info), root: target?.root || '0', parent: target?.id || '0' }
}
export async function verifyTarget(reader, info, target, signal) {
  const r = await read(reader, 'verify', destination(info, target), signal)
  check(r.ready, '视频页面已变化，取消发布')
  if (!target) return
  if (r.match) {
    const now = targetOf(r.match, info.mid, target.level === 2 ? target.root : '')
    check(now && now.id === target.id && now.author === target.author, '原评论已删除或发生变化，已取消回复')
    return
  }
  // 热门楼中楼子评论可能不在按时间排序的前 20 条内；主楼仍在时放行给 B 站发评接口权威校验，
  // 若目标已删 B 站会返回 12009/12022，不会降级成一级评论。
  check(target.level === 2 && r.rootAlive, '原评论已删除或发生变化，已取消回复')
}
