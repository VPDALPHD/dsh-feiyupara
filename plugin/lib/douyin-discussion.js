import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { check, clean } from './config.js'
import { secret } from './cues.js'
import { stripPrefix } from './bili-discussion.js'

const noise =
  /欢迎关注|点赞关注|抽奖|加群|加我|扫码|vx[:：]|领福利|加[微群]信|进群|私信领取|主页有|看我主页|引流|cookie|sessionid|sid_tt|抖音号|微信号/i
const inline = (s, n) =>
  clean(s, n * 3)
    .replace(/\s+/g, ' ')
    .slice(0, n)
export function douyinCandidates(rows = []) {
  const targets = new Map(),
    seen = new Set()
  function add(row, ref, root) {
    const full = inline(stripPrefix(row.text), 1000)
    const name = inline(row.name, 48)
    if (
      !row.id ||
      seen.has(row.id) ||
      row.self ||
      !name ||
      secret.test(name + ' ' + full) ||
      noise.test(name + ' ' + full) ||
      !/[\p{L}\p{N}]/u.test(full.replace(/\[[^\]]{1,30}\]/gu, ''))
    )
      return false
    seen.add(row.id)
    targets.set(ref, {
      id: row.id,
      root: root || row.id,
      name,
      full,
      text: full.slice(0, root ? 80 : 120),
      level: root ? 2 : 1,
      likes: Math.max(0, Math.round(Number(row.likes) || 0)),
    })
    return true
  }
  const hot = (list) => list.slice().sort((a, b) => (b.likes || 0) - (a.likes || 0))
  let i = 0
  for (const row of hot(rows)) {
    if (!add(row, 'C' + (i + 1))) continue
    i++
    let j = 0
    for (const sub of hot(row.replies || [])) {
      if (add(sub, 'C' + i + '-' + (j + 1), row.id) && ++j === 3) break
    }
    if (i === 6) break
  }
  return targets
}

export function videoId(link) {
  return /^https:\/\/www\.douyin\.com\/video\/([1-9]\d{11,21})\/?(?:[?#].*)?$/.exec(link)?.[1] || ''
}
export function douyinCover(value) {
  try {
    const u = new URL(value)
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      !/\.(douyin|douyinpic|douyincdn|byteimg|bytedance|bytecdn|pstatp|snssdk|bytegoofy|douyinstatic)\.com$/i.test(
        u.hostname,
      )
    )
      return ''
    u.hash = ''
    for (const k of [...u.searchParams.keys()])
      if (/cookie|session|token|api.?key|user.?id/i.test(k)) u.searchParams.delete(k)
    return u.href.length <= 4096 ? u.href : ''
  } catch {
    return ''
  }
}

// Runs in the Reader's isolated world. Keep identity and node references in
// the page. A new document, remounted row or changed account invalidates them.
export async function douyinPage(op, arg) {
  const all = (s, root = document) => [...root.querySelectorAll(s)]
  const shown = (el) => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'
  const find = (s, root) => all(s, root).find(shown)
  const text = (el) => (el?.innerText || el?.textContent || '').trim()
  if (location.origin !== 'https://www.douyin.com' || location.pathname.startsWith('/live'))
    return { invalid: true }
  if (
    find(
      '#captcha_container,[id*="captcha-verify"],[class*="captcha"],iframe[src*="captcha"],#login-pannel,[data-e2e="login-modal"],[class*="login-mask"],[class*="qrcode-login"],.comment-input-un-login-container',
    ) ||
    /请完成.{0,15}验证|拖动滑块|安全验证|旋转图片|扫码登录|登录后查看更多|登录后评论/.test(
      document.body?.innerText || '',
    )
  )
    return { gate: true }
  if (op === 'guard') return { canonical: location.href === 'https://www.douyin.com/video/' + arg.id }
  if (
    location.pathname.replace(/\/$/, '') !== '/video/' + arg.id ||
    (new URL(location.href).searchParams.get('modal_id') || arg.id) !== arg.id
  )
    return { invalid: true }
  const active = find('[data-e2e="feed-active-video"]')
  const playing = active?.getAttribute('data-e2e-vid') || active?.getAttribute('data-video-id')
  if (playing && playing !== arg.id) return { invalid: true }
  let me
  try {
    me = JSON.parse(localStorage.getItem('user_info'))
  } catch {}
  if (!me?.uid || !me.nickname) return { login: true }
  const key = '__fish_' + arg.token
  const list = find('[data-e2e="comment-list"],.comment-mainContent')
  const inputSelector = '[data-e2e="comment-input"],.comment-input-inner-container'
  const itemSelector = '[data-e2e="comment-item"]'
  const main = all(inputSelector).find((n) => shown(n) && !n.closest(itemSelector))
  if (op === 'open') {
    if (!list && !main) find('[data-e2e="feed-comment-icon"],[aria-label*="评论"]')?.click()
    else (list || main).scrollIntoView({ block: 'center' })
    return { ready: !!(list || main) }
  }
  if (op === 'poll') return { ready: !!(list && find(itemSelector, list)) }
  if (op === 'expand') {
    const btn =
      list &&
      all('.comment-reply-expand-btn,[data-e2e="comment-reply-expand"]', list).filter(
        (b) => shown(b) && /展开.*回复/.test(text(b)) && !b.dataset.fishRead,
      )[0]
    if (!btn) return { done: true }
    btn.dataset.fishRead = '1'
    btn.scrollIntoView({ block: 'center' })
    btn.click()
    return { done: false }
  }
  const infoSelector = '.comment-item-info-wrap,[data-e2e="comment-user-name"]'
  const describe = (info) => {
    const link = info.querySelector('a[href*="/user/"]') || info.closest('a')
    const name = text(link?.querySelector('[data-click-from=title]') || link || info)
      .split('\n')[0]
      .trim()
    const block = info.parentElement
    const content =
      block.querySelector('[data-e2e="comment-level-1"],[data-e2e="comment-level-2"],.comment-item-content') ||
      info.nextElementSibling
    const stats = block.querySelector('.comment-item-stats-container,[data-e2e="comment-actions"]')
    const likes = text(stats?.querySelector('p span,[data-e2e="comment-like"]'))
    const author = link?.pathname?.split('/')[2]
    const reply = stats && all('span,button,[role="button"]', stats).find((n) => shown(n) && text(n) === '回复')
    return {
      author,
      name,
      text: text(content),
      reply,
      likes: Math.round((parseFloat(likes) || 0) * (likes.includes('万') ? 10000 : 1)),
    }
  }
  if (op === 'read') {
    const nodes = new Map(),
      rows = []
    const state = (globalThis[key] = { uid: me.uid, nodes, list })
    const extract = (info, root) => {
      const d = describe(info)
      if (!d.reply || !d.author) return
      const id = String(nodes.size + 1)
      nodes.set(id, { info, root, ...d })
      return {
        id,
        name: d.name,
        text: d.text,
        likes: d.likes,
        self: d.author === me.uid || d.name === me.nickname,
      }
    }
    if (list) {
      for (const item of all(itemSelector, list)
        .filter((n) => !n.parentElement.closest(itemSelector))
        .slice(0, 32)) {
        const [info, ...subs] = all(infoSelector, item).filter(shown)
        if (!info) continue
        const row = extract(info, item)
        if (!row) continue
        row.replies = subs
          .slice(0, 20)
          .map((x) => extract(x, item))
          .filter(Boolean)
        rows.push(row)
      }
    }
    const dm = all(
      '[data-e2e="danmaku-container"] .danmu,[data-e2e="danmaku-container"] [class*="danmu-item"],xg-danmu',
    )
      .filter(shown)
      .slice(0, 24)
      .map((n) => text(n).slice(0, 90))
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('dy:' + state.uid))
    return {
      rows,
      dm,
      mid: Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join(''),
    }
  }
  const state = globalThis[key]
  if (!state || state.uid !== me.uid) return { invalid: true }
  if (op === 'after') return { ok: true }
  const target = arg.target && state.nodes.get(arg.target)
  if (arg.target) {
    if (!target || state.list !== list || !list?.contains(target.root) || !target.root.contains(target.info))
      return { invalid: true }
    const d = describe(target.info)
    if (
      target.author !== d.author ||
      target.text !== d.text ||
      target.name !== d.name ||
      (op === 'activate' && !d.reply)
    )
      return { invalid: true }
    if (op === 'activate') {
      d.reply.scrollIntoView({ block: 'center' })
      d.reply.click()
      return { ok: true }
    }
  } else if (op === 'activate') {
    if (!main) return { invalid: true }
    main.scrollIntoView({ block: 'center' })
    main.click()
    return { ok: true }
  }
  const editor = '[contenteditable="true"],textarea'
  if (op === 'focus') {
    const editors = target
      ? all(editor, target.root).filter(shown)
      : main
        ? all(editor, main).filter(shown)
        : []
    if (editors.length !== 1) return { invalid: true }
    const el = editors[0]
    const hint =
      el.placeholder ||
      el.getAttribute('data-placeholder') ||
      text(el.closest('.DraftEditor-root')?.querySelector('.public-DraftEditorPlaceholder-inner'))
    const normalize = (v) => v.replace(/[\s:：＠@]/g, '')
    if (target && !target.info.parentElement.contains(el)) return { invalid: true }
    if (target ? normalize(hint) !== '回复' + normalize(target.name) : /回复/.test(hint))
      return { invalid: true }
    if (text(el) || el.value) return { invalid: true }
    el.focus()
    state.el = el
  }
  const el = state.el
  if (
    !el ||
    !shown(el) ||
    document.activeElement !== el ||
    !(target ? target.info.parentElement : main)?.contains(el)
  )
    return { invalid: true }
  if (op === 'submit') {
    if ((el.value ?? text(el)).trim() !== arg.body) return { invalid: true }
    const box = el.closest(inputSelector) || el.closest('.DraftEditor-root')?.parentElement
    const button =
      box &&
      (find('[data-e2e="comment-submit"],.comment-submit-btn', box) ||
        all('button', box).find((b) => shown(b) && /^(发送|发布|评论)$/.test(text(b))))
    if (!button) return { enter: true }
    if (button.disabled || button.getAttribute('aria-disabled') === 'true') return { invalid: true }
    button.click()
  }
  return { ok: true }
}

const gate = '抖音需要登录或安全验证，请打开独立窗口核对'
const invalid = '视频、账号或回复对象已变化，已停止评论'
async function step(reader, op, arg) {
  const result = await reader.eval(douyinPage, [op, arg])
  if (result?.gate || (result?.login && !['poll', 'open'].includes(op))) throw Error(gate)
  check(result && !result.invalid, invalid)
  return result
}
export async function douyinDiscussion(reader, link, signal) {
  const id = videoId(link)
  if (!id) return null
  const arg = { id, token: randomUUID() }
  const guard = await step(reader, 'guard', arg)
  if (!guard.canonical) await reader.go('https://www.douyin.com/video/' + id)
  for (let i = 0; i < 12; i++) {
    await wait(450, undefined, { signal })
    const p = await step(reader, 'poll', arg)
    if (p.ready) break
    if (i === 3 && !p.login) await step(reader, 'open', arg)
  }
  for (let i = 0; i < 2; i++) {
    if ((await step(reader, 'expand', arg)).done) break
    await wait(1150, undefined, { signal })
  }
  const { rows, dm, mid } = await step(reader, 'read', arg)
  check(mid && rows, gate)
  return {
    site: 'douyin',
    mid,
    bvid: id,
    arg,
    targets: douyinCandidates(rows),
    dm: dm.filter((t) => !secret.test(t) && !noise.test(t)),
  }
}

// Observe only the site's own publish response. Neither a click nor a cleared
// text box is evidence of acceptance. No API request is replayed.
function observePublish(reader, id, body) {
  let request,
    confirmed = false
  reader.onNetwork = async (method, p) => {
    try {
      if (method === 'Network.responseReceived') {
        const url = new URL(p.response.url)
        if (
          url.origin === 'https://www.douyin.com' &&
          /^\/aweme\/v1\/web\/comment\/publish\/?$/.test(url.pathname) &&
          p.response.status === 200
        )
          request = p.requestId
      }
      if (method !== 'Network.loadingFinished' || !request || p.requestId !== request) return
      const r = await reader.call('Network.getResponseBody', { requestId: request })
      const raw = r.base64Encoded ? Buffer.from(r.body, 'base64').toString() : r.body
      // Preserve 64-bit identifiers even if the site sends them as JSON numbers.
      const result = JSON.parse(raw.replace(/("(?:aweme_id|cid)"\s*:\s*)(\d{12,22})(?=\s*[,}])/g, '$1"$2"'))
      const c = result.comment
      confirmed =
        result.status_code === 0 && /^[1-9]\d*$/.test(c?.cid) && c.text === body && String(c.aweme_id) === id
    } catch {
      /* No reliable receipt. */
    }
  }
  return () => confirmed
}
export async function postDouyin(reader, info, choice, ensureActive) {
  const arg = { ...info.arg, target: choice.target?.id }
  const body = choice.text
  try {
    ensureActive()
    await step(reader, 'activate', arg)
    await wait(650)
    await step(reader, 'focus', arg)
    const chars = Array.from(body)
    while (chars.length) {
      ensureActive()
      await step(reader, 'typing', arg)
      await reader.call('Input.insertText', { text: chars.splice(0, 4).join('') })
      await wait(65)
    }
    await reader.call('Network.enable', { maxResourceBufferSize: 256000, maxTotalBufferSize: 2000000 })
    const confirmed = observePublish(reader, arg.id, body)
    ensureActive()
    const result = await step(reader, 'submit', { ...arg, body })
    if (result.enter) {
      ensureActive()
      for (const type of ['keyDown', 'keyUp'])
        await reader.call('Input.dispatchKeyEvent', {
          type,
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
        })
    }
    for (let i = 1; i <= 10; i++) {
      await wait(350)
      await step(reader, 'after', arg)
      if (i >= 4 && confirmed()) return { code: 0 }
    }
  } catch (err) {
    return {
      uncertain: true,
      note: [gate, invalid].includes(err.message) ? err.message + '。已熔断，不自动重发' : '',
    }
  } finally {
    reader.onNetwork = undefined
  }
  return { uncertain: true }
}
