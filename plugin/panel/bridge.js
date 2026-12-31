/** DSH QQ Fish Embedded Bridge: implements window.AstrBotPluginView over /qq-fish/speech/api,
 * syncs theme & module mode (`guide` | `cards`), and reports content height to the host iframe.
 */
(() => {
  const params = new URLSearchParams(window.location.search || '')
  const rawModule = (params.get('module') || '').trim().toLowerCase()
  const activeModule = rawModule === 'guide' || rawModule === 'cards' ? rawModule : 'all'
  window.__QQ_FISH_SPEECH_MODULE__ = activeModule
  document.documentElement.dataset.module = activeModule

  async function callApi(method, path, query, body) {
    const resp = await fetch('/qq-fish/speech/api', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-QQ-Fish': '1',
      },
      body: JSON.stringify({
        method,
        path: String(path || '').replace(/^\/+/, ''),
        query: query || {},
        body: body || {},
      }),
    })
    let data = null
    try {
      data = await resp.json()
    } catch {
      data = null
    }
    if (!resp.ok) {
      const msg =
        (data && (data.message || data.error)) ||
        (resp.status === 401 || resp.status === 403 ? '请在本机 DeepSeek Harness 设置中打开' : `请求失败 (${resp.status})`)
      throw new Error(msg)
    }
    return data
  }

  function detectDarkTheme() {
    try {
      const parentEl = window.parent && window.parent !== window ? window.parent.document.documentElement : null
      if (parentEl) {
        const attr = (parentEl.getAttribute('data-theme') || '').toLowerCase()
        if (attr === 'dark' || attr === 'light') return attr === 'dark'
        if (parentEl.classList.contains('dark')) return true
        if (parentEl.classList.contains('light')) return false
        const bg = window.parent.getComputedStyle(window.parent.document.body).backgroundColor || ''
        const m = bg.match(/\d+/g)
        if (m && m.length >= 3) {
          const lum = 0.299 * Number(m[0]) + 0.587 * Number(m[1]) + 0.114 * Number(m[2])
          return lum < 128
        }
      }
    } catch {}
    return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', detectDarkTheme() ? 'dark' : 'light')
  }

  applyTheme()
  try {
    if (window.parent && window.parent !== window) {
      const mo = new MutationObserver(applyTheme)
      mo.observe(window.parent.document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme', 'class', 'style'],
      })
    }
  } catch {}
  if (window.matchMedia) {
    try {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme)
    } catch {}
  }

  // Report rendered content height so the host QQ Fish container avoids nested scrollbars.
  let lastReported = 0
  let heightTimer = null
  let lockedScroller = null
  let savedScrollerOverflowY = ''

  function findParentScroller() {
    try {
      const frame = window.frameElement
      if (!frame || !window.parent || window.parent === window) return null
      let node = frame.parentElement
      while (node && node !== window.parent.document.documentElement) {
        const st = window.parent.getComputedStyle(node)
        const oy = st.overflowY
        if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && node.scrollHeight > node.clientHeight + 2) {
          return node
        }
        node = node.parentElement
      }
      return window.parent.document.scrollingElement || null
    } catch {
      return null
    }
  }

  function syncModalViewport() {
    if (params.get('lesson')==='1') return
    const anyOpen = Boolean(document.querySelector('.mask:not(.hidden)'))
    document.documentElement.classList.toggle('modal-open', anyOpen)
    if (!anyOpen) {
      if (lockedScroller) {
        try {
          lockedScroller.style.overflowY = savedScrollerOverflowY
        } catch {}
        lockedScroller = null
        savedScrollerOverflowY = ''
      }
      document.documentElement.style.removeProperty('--modal-vis-top')
      document.documentElement.style.removeProperty('--modal-vis-bottom')
      document.documentElement.style.removeProperty('--modal-vis-h')
      return
    }
    try {
      const frame = window.frameElement
      if (frame && window.parent && window.parent !== window) {
        const scroller = lockedScroller || findParentScroller()
        const frameRect = frame.getBoundingClientRect()
        const hostRect =
          scroller && scroller !== window.parent.document.documentElement && scroller !== window.parent.document.body
            ? scroller.getBoundingClientRect()
            : { top: 0, bottom: window.parent.innerHeight, height: window.parent.innerHeight }
        const clipTop = Math.max(0, hostRect.top)
        const clipBottom = Math.min(window.parent.innerHeight, hostRect.bottom)
        const frameH = Math.round(window.innerHeight || frameRect.height)
        const visTop = Math.max(0, Math.min(frameH, Math.round(clipTop - frameRect.top)))
        const visBottom = Math.max(visTop, Math.min(frameH, Math.round(clipBottom - frameRect.top)))
        const visH = Math.max(240, visBottom - visTop)
        const visBottomGap = Math.max(0, frameH - visBottom)
        document.documentElement.style.setProperty('--modal-vis-top', `${visTop}px`)
        document.documentElement.style.setProperty('--modal-vis-bottom', `${visBottomGap}px`)
        document.documentElement.style.setProperty('--modal-vis-h', `${visH}px`)
        if (scroller && !lockedScroller) {
          lockedScroller = scroller
          savedScrollerOverflowY = scroller.style.overflowY || ''
          scroller.style.overflowY = 'hidden'
        }
      }
    } catch {}
  }

  function reportHeight() {
    if (!window.parent || window.parent === window || !document.body) return
    const modalOpen = Boolean(document.querySelector('.mask:not(.hidden)'))
    if (modalOpen) {
      syncModalViewport()
      return
    }
    const docHeight = Math.ceil(
      Math.max(
        document.body.scrollHeight || 0,
        document.body.offsetHeight || 0,
        activeModule === 'guide' ? 420 : 540,
      ),
    )
    if (Math.abs(docHeight - lastReported) < 4) return
    lastReported = docHeight
    try {
      window.parent.postMessage(
        { type: 'qq-fish-speech-height', module: activeModule, height: docHeight },
        window.location.origin,
      )
    } catch {}
  }

  function scheduleHeight() {
    syncModalViewport()
    clearTimeout(heightTimer)
    heightTimer = setTimeout(reportHeight, 40)
  }

  window.__QQ_FISH_SYNC_MODAL__ = syncModalViewport
  const onParentResize = () => {
    if (document.querySelector('.mask:not(.hidden)')) syncModalViewport()
  }
  try {
    if (window.parent && window.parent !== window) {
      window.parent.addEventListener('resize', onParentResize)
    }
  } catch {}
  window.addEventListener('pagehide', () => {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.removeEventListener('resize', onParentResize)
      }
    } catch {}
    if (lockedScroller) {
      try {
        lockedScroller.style.overflowY = savedScrollerOverflowY
      } catch {}
      lockedScroller = null
    }
  })

  // Fit the fixed 980px guide book into the available stage width (scale down only).
  const BOOK_W = 980
  const BOOK_MIN_SCALE = 0.5
  // Growing requires a margin larger than a scrollbar width, otherwise the host
  // scrollbar toggling (height change -> width change -> scale change) oscillates.
  const GROW_HYSTERESIS = 0.03
  let lastScale = 0
  let fitFrame = 0
  let unfreezeTimer = null
  function applyFit() {
    fitFrame = 0
    const stage = document.getElementById('book-stage')
    if (!stage || !stage.clientWidth) return
    const avail = stage.clientWidth - 8
    const scale = Math.max(BOOK_MIN_SCALE, Math.min(1, avail / BOOK_W))
    const rounded = Math.round(scale * 1000) / 1000
    if (rounded === lastScale) return
    const growing = lastScale > 0 && rounded > lastScale
    if (growing && rounded < 1 && rounded - lastScale < GROW_HYSTERESIS) return
    lastScale = rounded
    // Apply the new scale instantly: the open/close transform transition must not animate resizes.
    stage.classList.add('book-rescaling')
    stage.style.setProperty('--book-scale', String(rounded))
    stage.classList.toggle('book-fit-scroll', avail / BOOK_W < BOOK_MIN_SCALE)
    clearTimeout(unfreezeTimer)
    unfreezeTimer = setTimeout(() => stage.classList.remove('book-rescaling'), 160)
    scheduleHeight()
  }
  function fitBook() {
    if (fitFrame) return
    fitFrame = requestAnimationFrame(applyFit)
  }

  window.addEventListener('DOMContentLoaded', () => {
    applyFit()
    try {
      const stage = document.getElementById('book-stage')
      if (stage) new ResizeObserver(fitBook).observe(stage)
    } catch {}
    reportHeight()
    try {
      const ro = new ResizeObserver(scheduleHeight)
      ro.observe(document.body)
      const mo = new MutationObserver(scheduleHeight)
      mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
    } catch {}
  })
  window.addEventListener('load', scheduleHeight)
  window.addEventListener('resize', () => { fitBook(); scheduleHeight() })

  window.AstrBotPluginView = {
    ready: () => Promise.resolve({ host: 'dsh-feiyupara', module: activeModule }),
    apiGet: (path, query) => callApi('GET', path, query, {}),
    apiPost: (path, body) => callApi('POST', path, {}, body),
  }
})()
