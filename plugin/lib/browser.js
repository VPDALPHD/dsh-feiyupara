import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { check } from './config.js'
export function browserPath() {
  for (const root of [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA,
  ].filter(Boolean)) {
    for (const app of ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']) {
      const file = join(root, app)
      if (existsSync(file)) return file
    }
  }
  return ''
}
// A dedicated browser profile and private pipe per platform. Never attach to a personal browser.
export class Reader {
  constructor(dir) {
    this.dir = dir
    this.jobs = new Map()
    this.seq = 0
  }
  async open(visible = false, minimized = false) {
    const exe = browserPath()
    check(exe, '需要 Chrome 或 Edge')
    mkdirSync(this.dir, { recursive: true })
    const args = [
      '--remote-debugging-pipe',
      '--user-data-dir=' + this.dir,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-notifications',
      '--mute-audio',
      '--window-size=1040,820',
      '--autoplay-policy=no-user-gesture-required',
      ...(visible ? [] : [minimized ? '--start-minimized' : '--headless=new']),
      'about:blank',
    ]
    const p = (this.proc = spawn(exe, args, {
      windowsHide: !visible,
      stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
    }))
    const ended = () => {
      if (this.proc !== p) return
      this.proc = null
      for (const j of this.jobs.values()) j.fail(Error('浏览器已关闭'))
    }
    p.on('error', ended)
    p.on('exit', ended)
    p.stdio[3]?.on('error', ended)
    p.stdio[4]?.on('error', ended)
    let buf = ''
    p.stdio[4].setEncoding('utf8').on('data', (str) => {
      buf += str
      if (buf.length > 24000000) {
        p.kill()
        return
      }
      let n
      while ((n = buf.indexOf('\0')) >= 0) {
        const row = buf.slice(0, n)
        buf = buf.slice(n + 1)
        try {
          const { id, result, error, method, params, sessionId } = JSON.parse(row)
          if (sessionId === this.session && method) this.onNetwork?.(method, params)
          const job = this.jobs.get(id)
          if (job) error ? job.fail(Error('网页已切换或操作未完成')) : job.ok(result)
        } catch {}
      }
    })
    const { targetInfos } = await this.call('Target.getTargets')
    const page = targetInfos.find((t) => t.type === 'page' && t.url === 'about:blank')
    const targetId =
      page?.targetId || (await this.call('Target.createTarget', { url: 'about:blank' })).targetId
    this.session = (await this.call('Target.attachToTarget', { targetId, flatten: true })).sessionId
    await this.call('Browser.setDownloadBehavior', { behavior: 'deny' }, 0).catch(() => {})
    return this
  }
  call(method, params = {}, session = this.session, timeout = 13000) {
    return new Promise((resolve, reject) => {
      if (!this.proc) return reject(Error('浏览器未连接'))
      const id = ++this.seq
      const finish = (f) => (x) => {
        clearTimeout(timer)
        this.jobs.delete(id)
        f(x)
      }
      const timer = setTimeout(() => finish(reject)(Error('浏览器超时 · ' + method)), timeout)
      this.jobs.set(id, { ok: finish(resolve), fail: finish(reject) })
      this.proc.stdio[3].write(
        JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }) + '\0',
      )
    })
  }
  async restore() {
    const { windowId, bounds } = await this.call('Browser.getWindowForTarget')
    if (bounds.windowState === 'minimized')
      await this.call('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } }, 0)
    await this.call('Page.bringToFront')
  }
  async go(url) {
    await this.call('Page.navigate', { url })
    for (let i = 0; i < 35; i++) {
      await wait(260)
      if (
        await this.eval(() => location.href !== 'about:blank' && document.readyState !== 'loading').catch(
          () => false,
        )
      )
        return
    }
    throw Error('网页加载超时')
  }
  async eval(fn, args = [], timeout = 10000, helper) {
    const frame = (await this.call('Page.getFrameTree')).frameTree.frame
    const { executionContextId } = await this.call('Page.createIsolatedWorld', {
      frameId: frame.id,
      worldName: 'fishReader',
    })
    const r = await this.call(
      'Runtime.evaluate',
      {
        contextId: executionContextId,
        expression: '(' + fn.toString() + ')(...' + JSON.stringify(args) + (helper ? ', ' + helper.toString() : '') + ')',
        awaitPromise: true,
        returnByValue: true,
        timeout,
      },
      this.session,
      timeout + 1000,
    )
    check(!r.exceptionDetails, '网页内容暂时不可用')
    return r.result?.value
  }
  async active(accept) {
    const { targetInfos } = await this.call('Target.getTargets', {}, 0)
    const pages = targetInfos.filter((t) => t.type === 'page' && accept(t.url))
    check(pages.length, '请先在独立窗口中打开视频')
    const original = this.session
    for (const page of pages) {
      const { sessionId } = await this.call(
        'Target.attachToTarget',
        { targetId: page.targetId, flatten: true },
        0,
      )
      this.session = sessionId
      if (await this.eval(() => document.visibilityState === 'visible').catch(() => false)) {
        await this.call('Target.detachFromTarget', { sessionId: original }, 0).catch(() => {})
        return
      }
      this.session = original
      await this.call('Target.detachFromTarget', { sessionId }, 0).catch(() => {})
    }
    throw Error('请把要看的视频切到独立浏览器的前台标签')
  }
  async next() {
    const switched = await this.eval(() => {
      const el = [
        ...document.querySelectorAll('[data-e2e="video-switch-next-arrow"],.xgplayer-playswitch-next'),
      ].find((x) => {
        const r = x.getBoundingClientRect()
        return (
          !x.disabled &&
          r.width > 0 &&
          r.height > 0 &&
          r.top < innerHeight &&
          r.bottom > 0 &&
          getComputedStyle(x).visibility !== 'hidden'
        )
      })
      if (!el) return false
      el.click()
      return true
    }).catch(() => false)
    if (!switched)
      for (const type of ['keyDown', 'keyUp'])
        await this.call('Input.dispatchKeyEvent', {
          type,
          key: 'ArrowDown',
          code: 'ArrowDown',
          windowsVirtualKeyCode: 40,
        })
    await wait(1450)
  }
  async close() {
    const proc = this.proc
    if (!proc) return
    await this.call('Browser.close', {}, 0, 1600).catch(() => {})
    for (let i = 0; i < 12 && this.proc; i++) await wait(100)
    if (this.proc === proc) proc.kill()
  }
}
