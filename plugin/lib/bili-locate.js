import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { Reader } from './browser.js'
import { check } from './config.js'

// Bilibili stores reply IDs on its web components in the page's own JS world.
function focusReply(bvid, root, own, expand, highlight) {
  if (location.origin !== 'https://www.bilibili.com' || location.pathname.split('/')[2] !== bvid) return
  const list = document.querySelector('bili-comments')?.shadowRoot
  const id = node => String(node?.data?.rpid_str || node?.data?.rpid || '')
  const thread = [...list?.querySelectorAll('bili-comment-thread-renderer') || []].find(n => id(n) === root)
  if (!thread?.shadowRoot) return
  const replies = thread.shadowRoot.querySelector('bili-comment-replies-renderer')?.shadowRoot
  const child = [...replies?.querySelectorAll('bili-comment-reply-renderer') || []].find(n => id(n) === own)
  const parent = thread.shadowRoot.querySelector('bili-comment-renderer')
  const node = child || parent
  if (!node || !node.getBoundingClientRect().height) return
  const exact = id(node) === own
  const more = !exact && expand && replies?.querySelector('#view-more bili-text-button')
  if (more) more.click()
  if (highlight || more) {
    node.scrollIntoView({ block: 'center', behavior: 'instant' })
    if (highlight) node.animate([{backgroundColor:'#ffe39b'},{backgroundColor:'transparent'}], 4500)
  }
  return exact ? 'exact' : more ? 'expanded' : 'parent'
}

export async function locateReply(reader, row, signal) {
  const { bvid, own, root, part } = row
  check(/^BV[a-zA-Z0-9]{10}$/.test(bvid) && /^[1-9]\d*$/.test(own), '这条记录没有可定位的评论编号')
  const url = 'https://www.bilibili.com/video/' + bvid + '/' +
    (Number.isSafeInteger(part) && part > 1 ? '?p=' + part : '') + '#reply' + own
  await reader.go(url)
  let expanded = false, last, stable = 0
  for (let i = 0; i < 24; i++) {
    await wait(400, undefined, { signal })
    const highlight = (last === 'exact' && stable >= 1) || i === 23
    const args = [bvid, root && root !== '0' ? root : own, own, !expanded, highlight]
    const { result } = await reader.call('Runtime.evaluate', {
      expression: '(' + focusReply.toString() + ')(...' + JSON.stringify(args) + ')',
      returnByValue: true, timeout: 2000,
    })
    const state = result?.value
    if (state === 'expanded') expanded = true
    if (highlight && state === 'exact') return { found: true }
    stable = state === last ? stable + 1 : 0
    last = state
  }
  return { found: false, message: last === 'parent' || last === 'expanded'
    ? '已定位主楼，B 站未显示这条回复'
    : 'B 站未显示这条评论，请检查登录账号或评论可见性' }
}

export async function openBiliReply(roam, db, id, signal) {
  const row = db.one("SELECT bvid,part,own,root FROM bili_comments WHERE id=? AND state='sent' AND own<>''", id)
  check(row, '未找到已发表的 B 站评论')
  check(!roam.busy && !roam.biliQr && !roam.association, '请等本次漫游或扫码结束再打开评论')
  roam.busy = 'bili'
  let reader = roam.opened.get('bili')
  try {
    if (reader?.proc) {
      check(reader.visible, 'B 站浏览器正在使用中')
      const { targetId } = await reader.call('Target.createTarget', { url: 'about:blank' }, 0)
      const { sessionId } = await reader.call('Target.attachToTarget', { targetId, flatten: true }, 0)
      await reader.call('Target.detachFromTarget', { sessionId: reader.session }, 0).catch(() => {})
      reader.session = sessionId
      await reader.call('Target.activateTarget', { targetId }, 0)
      await reader.call('Page.bringToFront')
    } else {
      reader = new Reader(join(db.home, 'browser', 'bili'))
      reader.visible = true
      roam.opened.set('bili', reader)
      await reader.open(true)
    }
    return await locateReply(reader, row, signal)
  } finally {
    roam.busy = ''
    if (!reader?.proc && roam.opened.get('bili') === reader) roam.opened.delete('bili')
  }
}
