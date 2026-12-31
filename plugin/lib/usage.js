import { reportFailure } from './errors.js'
// Numbers and internal identifiers only. No text, URLs, data URIs, keys or provider error bodies.
import { comparePrefix } from './cache-diagnostics.js'
import { dayStart } from './config.js'
import { randomUUID } from 'node:crypto'

export function initUsage(db) {
  // Keep the original five-column table writable by earlier releases on rollback.
  db.db
    .exec(`CREATE TABLE IF NOT EXISTS fish_usage(id INTEGER PRIMARY KEY,ts INTEGER NOT NULL,detail TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS fish_embed_usage(ts INTEGER,kind TEXT,model TEXT,n INTEGER,ms INTEGER,tokens INTEGER,failed INTEGER);
    CREATE INDEX IF NOT EXISTS fish_embed_time ON fish_embed_usage(ts);
    CREATE TRIGGER IF NOT EXISTS fish_usage_trim AFTER DELETE ON usage
    BEGIN DELETE FROM fish_usage WHERE id=old.rowid; END;`)
}
const count = (v) =>
  (typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v))) && Number.isSafeInteger(+v) && +v >= 0
    ? +v
    : null
function first(...values) {
  for (const v of values) if (count(v) !== null) return +v
  return null
}
// DSH/pi reports fresh input separately. OpenAI-compatible prompt_tokens already includes cache.
// Output includes reasoning when reported. Prefer the provider's total even if the breakdown is partial.
export function normalizeUsage(raw, api = false) {
  const u = raw || {}
  const read = first(
    u.cacheReadTokens,
    u.prompt_cache_hit_tokens,
    u.prompt_tokens_details?.cached_tokens,
    u.input_tokens_details?.cached_tokens,
    u.cache_read_input_tokens,
  )
  const write = first(u.cacheWriteTokens, u.cache_creation_input_tokens)
  const out = first(u.outputTokens, u.completion_tokens, u.output_tokens)
  const reasoning = first(
    u.reasoningTokens,
    u.reasoning_tokens,
    u.completion_tokens_details?.reasoning_tokens,
    u.output_tokens_details?.reasoning_tokens,
  )
  const reported = first(u.totalTokens, u.total_tokens)
  // Some stream adapters initialize a missing total with zero.
  const total =
    reported === 0 && (out || read || write || u.inputTokens > 0 || u.input_tokens > 0 || u.prompt_tokens > 0)
      ? null
      : reported
  let input = first(u.inputTokens, u.prompt_tokens, u.input_tokens)
  const disjoint =
    (!api && count(u.inputTokens) != null) ||
    (count(u.input_tokens) != null &&
      (count(u.cache_read_input_tokens) != null || count(u.cache_creation_input_tokens) != null))
  if (input != null && disjoint && (read || write)) {
    if (total == null || out == null || total !== input + out) input += (read ?? 0) + (write ?? 0)
  }
  if (input == null && read != null && count(u.prompt_cache_miss_tokens) != null)
    input = read + Number(u.prompt_cache_miss_tokens)
  const sum = total ?? (input != null && out != null ? input + out : null)
  return { input, output: out, read, write, reasoning, total: sum, derived: total == null && sum != null }
}
const categories = {
  人物: '相关人物 相关画像 近期参与者 对方画像 人物画像 关系 心情 交情 附近的人 近期人物',
  历史: '最近发言 近期对话 周围的对话 较早的相关原话 来由 刚发出的消息 最近对话',
  记忆: '记忆 相关记忆 等到的人 待跟进 新见闻 本群旧话',
  教学与笔记: '说话手感与人类观察 课堂 笔记',
  表情: '表情 表情提示 偷图机会 刚偷到的图 顺手偷到的图',
  视频: '视频资料 静帧观察 本地量测 字幕 抽帧时间 字幕放大时间 评论仅作网友观点',
  黑话: '黑话',
  工具: '转发补读结果 可补读转发 转发指代 补查结果 联网结果',
  本轮: '新消息 待判断 本轮 连续消息 同期发言 引用 话题 附图来源 当前消息',
}
const labels = new Map(Object.entries(categories).flatMap(([k, v]) => v.split(' ').map((x) => [x, k])))
const rawHistory = ['近期对话', '周围的对话', '最近发言', '较早的相关原话', '最近对话', '刚发出的消息']
export function sizes(system = '', input = '') {
  const parts = { 系统: system.length }
  let n = input.length,
    history = 0,
    memory = 0,
    fresh = 0
  try {
    const data = JSON.parse(input)
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const [k, v] of Object.entries(data)) {
        const label = labels.get(k)
        if (!label) continue
        const len = JSON.stringify(v).length
        parts[label] = (parts[label] || 0) + len
        n -= len
        if (rawHistory.includes(k) && Array.isArray(v)) history += v.length
        if (k === '来由' && v) history++
        if (k === '记忆' && Array.isArray(v)) memory = v.length
        if (['新消息', '待判断', '连续消息', '同期发言'].includes(k) && Array.isArray(v)) fresh += v.length
      }
      if (!data.连续消息 && data.本轮 && data.原因 !== '主动') fresh++
      if (Array.isArray(data.图片) && !fresh) fresh = data.图片.length
    }
  } catch {}
  if (n > 0) parts.其余 = n
  return { parts, chars: system.length + input.length, history, memory, fresh }
}
export function historyMeter(rows, c, now = Date.now()) {
  return {
    oldest: rows?.length
      ? Math.max(0, Math.floor((now - Math.min(...rows.map((x) => x.ts || now))) / 1000))
      : 0,
    maxRows: c.context,
    maxMinutes: c.idle,
  }
}
const safeId = (value) => (/^[a-z0-9:_-]{1,80}$/i.test(value || '') ? String(value) : randomUUID())
const sourceLabel = (v) =>
  typeof v === 'string' && /^[\u4e00-\u9fff A-Za-z0-9_·/＋+@-]{1,32}$/.test(v) ? v : undefined
// Link to the exact stream without writing transport identifiers into chat history.
const usageIds = new WeakMap()
export function updateToolUsage(db, round, index, tool) {
  const id = usageIds.get(tool)
  if (!id || !db.db?.isOpen) return
  try {
    db.run(
      "UPDATE fish_usage SET detail=json_set(detail,'$.tool',json(?)) WHERE id=? AND json_extract(detail,'$.round')=? AND json_extract(detail,'$.try')=?",
      JSON.stringify({
        available: tool.available,
        requested: tool.requested,
        used: tool.used,
        source: tool.source,
        status: tool.status,
        ms: tool.ms,
      }),
      id,
      round,
      index,
    )
  } catch (error) {
    reportFailure(db, '用量', '工具用量更新失败', error)
  }
}
export function record(db, request, raw, ms, model, api = false, outcome = 'ok') {
  const usage = normalizeUsage(raw, api),
    ts = Date.now()
  try {
    if (!db?.run || db.db?.isOpen === false) return usage.total
    const { kind = '聊天', room = 'desk', input = '', system = '', images = [], meter = {} } = request
    const detail = {
      ...usage,
      cacheDiag: comparePrefix(db, request, model, usage, outcome),
      ...(request.native ? { chars: null, parts: {} } : sizes(system, input)),
      occupancy:
        count(meter.occupancy) ??
        (usage.input != null && count(meter.budget) > 0
          ? Math.min(100, Math.round((usage.input / count(meter.budget)) * 100))
          : null),
      anchored: !!meter.anchored,
      activeContext: meter.activeContext && {
        recent: count(meter.activeContext.recent),
        earlier: count(meter.activeContext.earlier),
        topics: count(meter.activeContext.topics),
        actions: count(meter.activeContext.actions),
      },
      session: meter.session
        ? {
            id: safeId(meter.session.id),
            turn: count(meter.session.turn) || 1,
            rotated: !!meter.session.rotated,
          }
        : undefined,
      round: safeId(meter.round),
      cause: sourceLabel(meter.cause) || kind,
      tool: meter.tool && {
        available: ['lookup', 'readForward', 'nextImages', 'webSearch', 'image_generate'].filter((k) => meter.tool.available?.includes(k)),
      },
      try: count(meter.try) || 1,
      model: String(model || '')
        .slice(0, 150)
        .replace(/https?:\/\/\S+|sk-[\w-]{8,}/gi, '…'),
      api,
      images: request.native ? null : Array.isArray(images) ? images.length : (count(images) ?? 0),
      oldest: count(meter.oldest),
      maxRows: count(meter.maxRows),
      maxMinutes: count(meter.maxMinutes),
      compressed: !!meter.compressed,
      budget: count(meter.budget),
      estimate: count(meter.estimate),
      failed: outcome !== 'ok',
    }
    const row = db.run(
      'INSERT INTO usage(ts,room,kind,ms,tokens) VALUES(?,?,?,?,?)',
      ts,
      room,
      kind,
      ms,
      usage.total,
    )
    if (row?.changes) {
      if (meter.tool) usageIds.set(meter.tool, row.lastInsertRowid)
      db.run(
        'INSERT OR REPLACE INTO fish_usage VALUES(?,?,?)',
        row.lastInsertRowid,
        ts,
        JSON.stringify(detail),
      )
    }
  } catch (error) {
    // A metrics failure must never turn a successful answer into a retry.
    try {
      reportFailure(db, '用量', '本次用量未能完整记录', error)
    } catch {}
  }
  return usage.total
}
// Vector and generative calls can have different providers and prices.
// Preserve the dashboard's generative denominator and report API embedding batches separately.
export function recordVector(db, kind, model, n, start, response) {
  if (!db?.run || db.db?.isOpen === false) return
  try {
    const u = normalizeUsage(response?.usage, true)
    const name = String(model || '')
      .slice(0, 150)
      .replace(/https?:\/\/\S+|sk-[\w-]{8,}/gi, '…')
    db.run(
      'INSERT INTO fish_embed_usage VALUES(?,?,?,?,?,?,?)',
      Date.now(),
      sourceLabel(kind) || '向量',
      name,
      n,
      Date.now() - start,
      u.total ?? u.input,
      +(!Array.isArray(response?.data) || response.data.length !== n),
    )
  } catch (error) {
    reportFailure(db, '用量', '向量用量记录失败', error)
  }
}
export function usagePage(db, before, { page, anchor, day } = {}) {
  const t = dayStart()
  const vectors = db.all(
    `SELECT kind,model,count(*) calls,sum(n) items,sum(tokens) tokens,
    sum(tokens IS NULL) unknown,sum(failed) failed,sum(ms) ms FROM fish_embed_usage
    WHERE ts>=? GROUP BY kind,model ORDER BY calls DESC`,
    t,
  )
  // Retain cursor access for panels that were open before reload.
  const paged = page != null
  const ceiling = paged && day === t && count(anchor) ? count(anchor) : Number.MAX_SAFE_INTEGER
  const kinds = db.all(
    `SELECT u.kind,count(*) calls,coalesce(sum(u.tokens),0) tokens,
    sum(u.tokens IS NULL) unknown,sum(d.id IS NULL) legacy,
    sum(json_extract(d.detail,'$.input')) input,sum(json_extract(d.detail,'$.output')) output,
    sum(json_extract(d.detail,'$.read')) read,sum(json_extract(d.detail,'$.write')) 'write',
    sum(json_extract(d.detail,'$.reasoning')) reasoning,
    sum(json_extract(d.detail,'$.failed')) failed,
    count(json_extract(d.detail,'$.input')) inputCalls,
    count(json_extract(d.detail,'$.output')) outputCalls,
    count(json_extract(d.detail,'$.read')) readCalls,
    count(json_extract(d.detail,'$.reasoning')) reasoningCalls,
    count(CASE WHEN json_extract(d.detail,'$.read') IS NOT NULL THEN json_extract(d.detail,'$.input') END) cacheCalls,
    sum(CASE WHEN json_extract(d.detail,'$.read') IS NOT NULL THEN json_extract(d.detail,'$.input') END) cacheBase,
    sum(CASE WHEN json_extract(d.detail,'$.input') IS NOT NULL THEN json_extract(d.detail,'$.read') END) cacheHits
    FROM usage u LEFT JOIN fish_usage d ON d.id=u.rowid AND d.ts=u.ts
    WHERE u.ts>=? AND u.rowid<=? GROUP BY u.kind ORDER BY tokens DESC`,
    t,
    ceiling,
  )
  const size = paged ? 10 : 40
  const pages = Math.max(1, Math.ceil(kinds.reduce((n, k) => n + k.calls, 0) / size))
  const current = paged && day != null && day !== t ? 1 : Math.min(count(page) || 1, pages)
  const rows = db.all(
    `SELECT u.rowid id,u.ts,u.kind,u.tokens,u.ms,d.detail
    FROM usage u LEFT JOIN fish_usage d ON d.id=u.rowid AND d.ts=u.ts
    WHERE u.ts>=? AND u.rowid<=? ORDER BY u.rowid DESC LIMIT ? OFFSET ?`,
    t,
    paged ? ceiling : (count(before) || Number.MAX_SAFE_INTEGER) - 1,
    size + 1,
    (current - 1) * size,
  )
  return {
    day: t,
    kinds,
    vectors,
    ...(paged
      ? {
          page: current,
          pages,
          size,
          anchor:
            ceiling === Number.MAX_SAFE_INTEGER
              ? db.one('SELECT max(rowid) id FROM usage WHERE ts>=?', t)?.id
              : ceiling,
        }
      : {}),
    more: rows.length > size,
    rows: rows.slice(0, size).map(({ detail, ...r }) => ({
      ...r,
      detail: detail ? JSON.parse(detail) : null,
    })),
  }
}

function logModelFailure(db, request, err) {
  try {
    // A provider may echo the prompt or a response body in Error.message.
    const status = String(err?.status || '').match(/^[45]\d{2}$/)?.[0] ||
      String(err?.message || '').match(/\bHTTP\s*([45]\d{2})\b/i)?.[1]
    const reason = status ? 'HTTP ' + status : err?.name === 'TimeoutError' ? '模型请求超时' : '模型请求失败'
    reportFailure(db, '模型', (request.kind || '聊天') + ' · ' + reason, err, request.signal)
  } catch { /* Preserve the transport error. */ }
}

// Record at the transport boundary, including interrupted streams with partial/no usage.
export async function* measuredStream(db, request, model, start, open) {
  let raw, finish
  try {
    for await (const ev of open()) {
      if (ev.type === 'usage') raw = ev.usage
      if (ev.type === 'finish') finish = ev.reason?.kind
      yield ev
    }
  } catch (err) {
    logModelFailure(db, request, err)
    throw err
  } finally {
    record(db, request, raw, Date.now() - start, model, false, finish === 'stop' ? 'ok' : 'failed')
  }
}
export async function measuredJson(db, request, model, open) {
  const start = Date.now()
  let result
  try {
    result = await open()
    return result
  } catch (err) {
    logModelFailure(db, request, err)
    throw err
  } finally {
    record(
      db,
      request,
      result?.usage,
      Date.now() - start,
      result?.model || model,
      true,
      result?.choices?.[0]?.message?.content ? 'ok' : 'failed',
    )
  }
}
