import { clean } from './config.js'

export function skippedWatch(detail) {
  return /最近已看过，跳过本次|已跳过不感兴趣的内容|没有合适的新视频|本次没有找到符合偏好的抖音视频|搜索结果都已看过或被屏蔽/.test(detail)
}

// Older events have no severity. Match known failure paths, excluding free-form
// reply text, sticker names and successful vector reports with zero failures.
export function failedEvent(category, detail) {
  if (/^降级 · /.test(detail)) return true
  switch (category) {
    case '回复失败': case '定时': case '处理': case '用量': case '视频':
    case '图片': case '回复检查': case '联网':
      return true
    case '记忆': return !/^未写入 · 合并消息来源不明确/.test(detail)
    case '语音': return /改发文字|语音合成失败|语音转写失败/.test(detail)
    case '梦境': return /^(整理暂停|查找练习跳过|第 \d+ 次调用达到模型输出上限)/.test(detail)
    case '预判': return !/^本轮已取消/.test(detail)
    case '会话': return !/^(已重置|已换新|已 \/compact|压缩后仍占)/.test(detail)
    case '教我说话': return /失败|异常|未送达|出错|超时/.test(detail)
    case '连接': return /失败|不符|被占用|无效|断线/.test(detail)
    case '工作': return / · (执行失败|回传中断|超时|停止待确认) · |本次上下文整理未完成/.test(detail)
    case '记忆向量': return /中断|失败 [1-9]/.test(detail) ||
      (/剩余 \d+ · /.test(detail) && !/记忆(?:设置或模型|权限)已更改/.test(detail))
    case '表情': return !/^已(偷图|自动)?收藏/.test(detail) && /失败|丢失|再试|不可用|未完成|分类 \d+ · /.test(detail)
    case '课堂': return /失败|损坏|未能同步|仍未通过/.test(detail)
    case '漫游': return !skippedWatch(detail) && (!/^(B 站|抖音|bili|douyin) · |^刷到/.test(detail) ||
      /失败|拒收|超时|未获回执|未建立|未读到|受限|登录失效|需要验证/.test(detail))
    case 'B 站评论': case '抖音评论': return /失败|异常|超时|未确认|不可用/.test(detail)
    default: return /错误|失败|异常/.test(category)
  }
}

// Cancelled turns, disabled tools and normal empty results are not faults.
// A deadline is different: the operation ran out of time.
export function cancelled(error, signal) {
  if (signal?.aborted) return signal.reason?.name !== 'TimeoutError'
  return error?.name === 'AbortError' || error?.code === 'ABORT_ERR' ||
    /^(?:本轮)?已取消(?:$|[，。])/.test(error?.message || '')
}

// The caller supplies a short description of the operation, never the input or response body.
export function reportFailure(db, category, detail, error, signal) {
  if (!db?.log || db.db?.isOpen === false || cancelled(error, signal)) return false
  const timeout = signal?.aborted && signal.reason?.name === 'TimeoutError'
  db.log(category, timeout && !detail.includes('超时') ? detail + ' · 超时' : detail, true, error ?? signal?.reason)
  return true
}

export function reportFallback(db, category, detail, error, signal) {
  return reportFailure(db, category, '降级 · ' + detail, error, signal)
}

// A polling channel has one outstanding failure until it recovers. Keys are
// internal operation names, never raw room identifiers or provider messages.
const outages = new WeakMap()
export function recovered(owner, op) {
  outages.get(owner)?.delete(op)
}

export function reportOutage(owner, op, category, detail, error, signal) {
  let pending = outages.get(owner)
  if (!pending) outages.set(owner, pending = new Map())
  const signature = [errorStart(), error?.name, error?.code, error?.status].join('/')
  if (pending.get(op) !== signature && reportFailure(owner.db, category, detail, error, signal))
    pending.set(op, signature)
}

function redact(value, limit) {
  return clean(String(value ?? '').slice(0, 8192)
    .replace(/(?:https?|wss?|base64|file):\/\/\S+|data:[^\s,]+;base64,\S+|Bearer\s+\S+|\b(?:sk-|ghp_|github_pat_)[\w-]{8,}/gi, '[隐藏]')
    .replace(/(?:token|password|secret|api[_-]?key|cookie|authorization|密码|密钥)["']?\s*[:=：]\s*[^\r\n]+/gi, '[隐藏]')
    .replace(/(?:[a-z]:[\\/]|\/(?:Users|home|root|tmp|var)\/)[^\r\n]+/gi, '[路径]')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]+|\b(?:\d{1,3}\.){3}\d{1,3}\b|\d{5,}/gi, '[隐藏]'), limit)
}

// A transport error can bubble up to its feature. Keep the feature and the
// underlying cause together, without merging distinct requests with the same text.
const modelErrors = new WeakMap()

export function recordError(db, category, detail, ts = Date.now(), error) {
  const frames = String(error?.stack || '').split('\n').slice(1)
    .map(line => line.match(/(?:[/\\]|\s)([\w.-]+\.[cm]?js:\d+:\d+)\)?\s*$/)?.[1])
    .filter(Boolean).slice(0, 8)
  const codes = [error?.name, error?.code, error?.status, error?.cause?.code]
    .filter(x => x && x !== 'Error' && /^[A-Za-z0-9_-]{1,40}$/.test(String(x)))
  const diagnostic = [redact(codes.join(' · '), 180), ...frames].filter(Boolean).join('\n')
  const text = redact(detail || '未知错误', 2000)
  const suffix = diagnostic ? '\n\n[诊断]\n' + diagnostic : ''
  const source = modelErrors.has(error) ? error : error?.cause
  const prior = modelErrors.get(source)
  if (prior?.db === db && category !== '模型' && prior.ts >= errorStart(new Date(ts))) {
    modelErrors.delete(source)
    const merged = text.includes(prior.text) ? text : text + '\n模型 · ' + prior.text
    if (db.run('UPDATE error_log SET category=?,detail=? WHERE id=? AND ts=? AND category=?',
      category, merged + suffix, prior.id, prior.ts, '模型').changes) return
  }
  const saved = db.run('INSERT INTO error_log(ts,category,detail) VALUES(?,?,?)', ts, category, text + suffix)
  if (category === '模型' && error instanceof Error && saved?.lastInsertRowid)
    modelErrors.set(error, { db, ts, id: saved.lastInsertRowid, text })
}

export function logEvent(db, category, detail, failed = failedEvent(category, detail), error) {
  if (!db.db.isOpen) return
  const ts = Date.now()
  // Neither log may interrupt the feature's original recovery or hide its error.
  if (failed) {
    try { recordError(db, category, detail, ts, error) }
    catch { console.warn('肥鱼错误日志写入失败') }
  }
  try {
    // The classroom replays these exact internal card IDs for its rewrite counts.
    const rewrite = category === '课堂' && !failed && /^命中说话卡反例 #\d+(?:、#\d+)* · 第 \d+ 次改写$/.test(detail)
    db.run('INSERT INTO events(ts,category,detail) VALUES(?,?,?)', ts, category,
      rewrite ? clean(detail, 240) : redact(detail, 240))
  } catch { console.warn('肥鱼事件记录写入失败') }
}

export function errorStart(now = new Date()) {
  const start = new Date(now)
  start.setHours(4, 0, 0, 0)
  if (start > now) start.setDate(start.getDate() - 1)
  return start.getTime()
}

export function scheduleErrorReset(db) {
  const next = new Date(errorStart())
  next.setDate(next.getDate() + 1)
  const reset = () => {
    try {
      db.run('DELETE FROM error_log WHERE ts<?', errorStart())
    } catch (error) {
      console.warn('错误日志清理失败', error.message)
      db.errorTimer = setTimeout(reset, 60000).unref()
      return
    }
    scheduleErrorReset(db)
  }
  db.errorTimer = setTimeout(reset, Math.max(1, next - Date.now())).unref()
}

export function initErrors(db) {
  if (db.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='error_log'")) return
  db.db.exec('CREATE TABLE error_log(id INTEGER PRIMARY KEY AUTOINCREMENT,ts INTEGER,category TEXT,detail TEXT)')
  for (const row of db.all('SELECT * FROM events ORDER BY id')) {
    if (failedEvent(row.category, row.detail)) recordError(db, row.category, row.detail, row.ts)
  }
}

export function errorPage(db, p) {
  const size = 5
  const start = errorStart()
  if (p.source === 'calls') return callPage(db, p, size, start)
  const anchor = Number.isSafeInteger(p.anchor) ? p.anchor : db.one('SELECT max(id) id FROM error_log').id || 0
  const total = db.one('SELECT count(*) n FROM error_log WHERE ts>=? AND id<=?', start, anchor).n
  const pages = Math.max(1, Math.ceil(total / size))
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(p.page)) || 1))
  const rows = db.all('SELECT * FROM error_log WHERE ts>=? AND id<=? ORDER BY id DESC LIMIT ? OFFSET ?', start, anchor, size, (page - 1) * size)
  return { total, page, pages, anchor, size, rows }
}

// Usage records include retries and cancellations. Keep them separate from exceptions.
function callPage(db, p, size, start) {
  const anchor = Number.isSafeInteger(p.anchor) && p.anchor > 0 ? p.anchor : Date.now()
  const sql = `SELECT u.rowid id,u.ts,u.kind,u.ms,'模型' type,NULL n
    FROM usage u JOIN fish_usage d ON d.id=u.rowid AND d.ts=u.ts
    WHERE u.ts BETWEEN ? AND ? AND CASE WHEN json_valid(d.detail) THEN json_extract(d.detail,'$.failed') END=1
    UNION ALL SELECT rowid,ts,kind,ms,'向量',n FROM fish_embed_usage WHERE ts BETWEEN ? AND ? AND failed=1`
  const total = db.one('SELECT count(*) n FROM (' + sql + ')', start, anchor, start, anchor).n
  const pages = Math.max(1, Math.ceil(total / size))
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(p.page)) || 1))
  const rows = db.all(sql + ' ORDER BY ts DESC,type,id DESC LIMIT ? OFFSET ?', start, anchor, start, anchor, size, (page - 1) * size)
    .map(({ id, ts, type, kind, ms, n }) => ({
      id: type + id, ts, category: type + ' · ' + kind,
      detail: (type === '模型' ? '模型调用未正常结束' : '向量调用失败 · ' + n + ' 项') + ' · 耗时 ' + ms + ' ms',
    }))
  return { source: 'calls', total, page, pages, size, anchor, rows }
}
