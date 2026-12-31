import { clean } from './config.js'
import { extraHistory } from './method-tools.js'
import { secret } from './cues.js'
import { affiliations } from './profiles.js'
import {
  MSG_SEP,
  buildSpeakerContext,
  formatDateTime,
  formatMessageBlock,
  formatTranscript,
} from './protocol.js'

const DAY_MS = 86400000
const MIN_MS = 60000
export const HISTORY_SEARCH_MAX_ROWS = 200
export const HISTORY_SEARCH_MAX_CHARS = 10000

function makeLocalTs(y, m, d, hh = 0, mm = 0, ss = 0, ms = 0) {
  const dt = new Date(y, m - 1, d, hh, mm, ss, ms)
  if (Number.isNaN(dt.getTime()) || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null
  return dt.getTime()
}

/**
 * Parse strict calendar date (mm-dd, YYYY-MM-DD, mm.dd, mm/dd, M月D日) into full-day [startTs, endTs].
 */
export function parseDayDate(query, now = Date.now()) {
  const s = clean(String(query || ''), 64)
  if (!s) return null
  const nowDate = new Date(now)
  const yNow = nowDate.getFullYear()

  let year = yNow
  let month = 0
  let day = 0

  const full = /(\d{4})\s*[-./年]\s*(\d{1,2})\s*[-./月]\s*(\d{1,2})\s*[日号]?/.exec(s)
  if (full) {
    year = Number(full[1])
    month = Number(full[2])
    day = Number(full[3])
  } else {
    const md = /(?:^|[^\d])(\d{1,2})\s*(?:[-./]|月)\s*(\d{1,2})\s*[日号]?(?:$|[^\d])/.exec(s)
    if (!md) return null
    month = Number(md[1])
    day = Number(md[2])
    const candidate = makeLocalTs(year, month, day, 0, 0, 0, 0)
    // Cross-year date (e.g. querying 12-28 in early January)
    if (candidate != null && candidate > now + 30 * DAY_MS) year -= 1
  }

  const startTs = makeLocalTs(year, month, day, 0, 0, 0, 0)
  const endTs = makeLocalTs(year, month, day, 23, 59, 59, 999)
  if (startTs == null || endTs == null) return null
  const label = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return { startTs, endTs, label }
}

// Keep backward-compatible alias name for any existing test/imports.
export const parseTimeRange = parseDayDate

function escapeLike(t) {
  return '%' + String(t || '').replace(/[\\%_]/g, '\\$&') + '%'
}

function sanitizeRow(row) {
  const text = String(row.text || '')
  if (secret.test(text)) {
    return { ...row, text: '[含敏感信息，已隐去]' }
  }
  return row
}

function baseSelectSql(extraWhere = '') {
  return `SELECT c.*, json_extract(d.data,'$.at') AS at, json_extract(d.data,'$.other') AS other,
      json_extract(d.data,'$.all') AS 'all', json_extract(d.data,'$.audience') AS audience,
      json_extract(d.data,'$.toUid') AS toUid, json_extract(d.data,'$.senderRole') AS senderRole,
      json_extract(d.data,'$.forward.status') AS forwardStatus,
      json_extract(d.data,'$.photoCount') AS photoCount,
      (SELECT count(*) FROM chat_pics cp WHERE cp.seq=c.id AND cp.ts>?) AS validPics,
      json_extract(d.data,'$.quoteUid') AS quoteUid, json_extract(d.data,'$.quoteId') AS quoteId,
      json_extract(d.data,'$.quoteMine') AS quoteMine, json_extract(d.data,'$.mentions') AS mentioned
    FROM chat c LEFT JOIN dialogue d ON c.id=d.id
    WHERE c.room=? AND c.ts>=?
      AND c.reason NOT IN ('工作','管理')
      AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0
      AND c.uid NOT IN (SELECT value FROM json_each(?))
      ${extraWhere}`
}

function enrichRows(rows) {
  return rows.map((raw) => {
    const x = sanitizeRow(raw)
    if (!x.forwardStatus) delete x.forwardStatus
    else if (x.text === '[其他消息]') x.text = '[合并转发]'
    return x
  })
}

function attachAdjacentContext(db, room, matched, retentionFloor, picFloor, blockedJson, maxRows) {
  const hitIds = new Set(matched.map((r) => r.id))
  const rowMap = new Map(matched.map((r) => [r.id, r]))
  for (const hit of matched) {
    if (rowMap.size >= maxRows) break
    const prev = db.one(
      baseSelectSql('AND c.id<? AND c.ts>=? ORDER BY c.id DESC LIMIT 1'),
      picFloor,
      room,
      retentionFloor,
      blockedJson,
      hit.id,
      hit.ts - 15 * MIN_MS,
    )
    if (prev && !rowMap.has(prev.id) && rowMap.size < maxRows) rowMap.set(prev.id, prev)
    const next = db.one(
      baseSelectSql('AND c.id>? AND c.ts<=? ORDER BY c.id ASC LIMIT 1'),
      picFloor,
      room,
      retentionFloor,
      blockedJson,
      hit.id,
      hit.ts + 15 * MIN_MS,
    )
    if (next && !rowMap.has(next.id) && rowMap.size < maxRows) rowMap.set(next.id, next)
  }
  return { ordered: enrichRows([...rowMap.values()].sort((a, b) => a.id - b.id)), hitIds }
}

function renderAnnotatedBlocks(db, bridge, room, ordered, hitIds, hitLabel, maxChars) {
  const namesMap = affiliations(db, room, ordered)
  const ctx = buildSpeakerContext(db, bridge, room, db.config, namesMap)
  const rowNames = { ...(ctx.names || {}) }
  for (const r of ordered) {
    if (r?.uid && !r?.mine && r?.nick && !/^\d{5,}$/.test(String(r.nick).trim())) {
      rowNames[String(r.uid)] = r.nick
    }
  }
  const localCtx = { ...ctx, names: rowNames }
  const blocks = []
  let chars = 0
  let prevTs = 0
  for (const row of ordered) {
    const ts = Number(row.ts || row.arrivedAt || 0)
    const gapMinutes = prevTs && ts > prevTs ? Math.floor((ts - prevTs) / 60000) : 0
    const quoteText = row.quote
      ? (row.quoteMine ? '你自己' : row.quoteUid ? `${rowNames[String(row.quoteUid)] || row.quoteUid}` : '') +
        (row.quoteMine || row.quoteUid ? ' · ' : '') +
        clean(row.quote, 120)
      : ''
    const block = formatMessageBlock(row, localCtx, {
      isHistory: true,
      quoteText,
      gapMinutes: gapMinutes >= 20 ? gapMinutes : 0,
      extraLines: hitIds && hitIds.has(row.id) && hitLabel ? [hitLabel] : [],
    })
    if (chars + block.length + 6 > maxChars && blocks.length > 0) break
    blocks.push(block)
    chars += block.length + 6
    if (ts) prevTs = ts
  }
  return {
    shown: blocks.length,
    transcript: blocks.length ? `${MSG_SEP}\n${blocks.join(`\n${MSG_SEP}\n`)}\n${MSG_SEP}` : '',
  }
}

/**
 * Query messages in this room for the specified calendar day (mm-dd), capped at 200 rows / 10000 chars.
 */
export function searchHistoryByTime(
  db,
  bridge,
  room,
  query,
  { now = Date.now(), maxRows = HISTORY_SEARCH_MAX_ROWS, maxChars = HISTORY_SEARCH_MAX_CHARS } = {},
) {
  const c = db.config
  const retentionDays = Math.max(1, Number(c.retention) || 30)
  const retentionFloor = now - retentionDays * DAY_MS
  const parsed = parseDayDate(query, now)
  if (!parsed) {
    return {
      ok: false,
      hits: 0,
      status: '日期格式错误',
      text: `按时间查历史「${clean(query, 40)}」：请使用 mm-dd 格式（如 12-24）。`,
    }
  }
  const startTs = Math.max(parsed.startTs, retentionFloor)
  const endTs = Math.min(parsed.endTs, now)
  if (parsed.endTs < retentionFloor || endTs < startTs) {
    return {
      ok: true,
      hits: 0,
      status: '超出保存范围',
      text: `按时间查历史「${parsed.label}」：早于当前历史消息保存期限（近 ${retentionDays} 天），无存档记录。`,
    }
  }

  const picFloor = now - 30 * DAY_MS
  const blockedJson = JSON.stringify(c.blocked || [])
  const rawRows = db.all(
    baseSelectSql('AND c.ts<=? ORDER BY c.ts ASC, c.id ASC'),
    picFloor,
    room,
    startTs,
    blockedJson,
    endTs,
  )
  if (!rawRows.length) {
    return {
      ok: true,
      hits: 0,
      status: '无记录',
      text: `按时间查历史「${parsed.label}」：本会话当日没有聊天记录。`,
    }
  }

  const totalCount = rawRows.length
  const sliced = totalCount > maxRows ? rawRows.slice(-maxRows) : rawRows
  const rows = enrichRows(sliced)
  const { shown, transcript } = renderAnnotatedBlocks(db, bridge, room, rows, null, '', maxChars)
  const countNote =
    shown < totalCount
      ? `本会话当日共 ${totalCount} 条，已展示 ${shown} 条`
      : `本会话当日共 ${totalCount} 条`
  const header = `按时间查历史「${parsed.label}」（${countNote}）：`
  return {
    ok: true,
    hits: totalCount,
    total: totalCount,
    shown,
    status: shown < totalCount ? `命中 ${totalCount} 条（展示 ${shown} 条）` : `命中 ${totalCount} 条`,
    text: `${header}\n${transcript}`,
  }
}

export function searchHistoryByKeyword(
  db,
  bridge,
  room,
  query,
  {
    methods,
    now = Date.now(),
    maxHits = HISTORY_SEARCH_MAX_ROWS,
    maxRows = HISTORY_SEARCH_MAX_ROWS,
    maxChars = HISTORY_SEARCH_MAX_CHARS,
  } = {},
) {
  const c = db.config
  const retentionDays = Math.max(1, Number(c.retention) || 30)
  const retentionFloor = now - retentionDays * DAY_MS
  const terms = [
    ...new Set(
      clean(String(query || ''), 96)
        .split(/[\s,，、;；]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 1),
    ),
  ].slice(0, 4)
  if (!terms.length) {
    return {
      ok: false,
      hits: 0,
      status: '关键词为空',
      text: '按关键词查历史：未提供有效关键词。',
    }
  }

  const picFloor = now - 30 * DAY_MS
  const blockedJson = JSON.stringify(c.blocked || [])

  const runMatch = (mode) => {
    const joiner = mode === 'AND' ? ' AND ' : ' OR '
    const clauses = terms
      .map(() => "(lower(c.text) LIKE lower(?) ESCAPE '\\' OR lower(c.nick) LIKE lower(?) ESCAPE '\\' OR c.uid = ?)")
      .join(joiner)
    const likeArgs = terms.flatMap((t) => [escapeLike(t), escapeLike(t), t])
    return db.all(
      baseSelectSql(`AND (${clauses}) ORDER BY c.id DESC LIMIT ?`),
      picFloor,
      room,
      retentionFloor,
      blockedJson,
      ...likeArgs,
      maxHits,
    )
  }

  let matched = runMatch('AND')
  let matchMode = 'AND'
  if (!matched.length && terms.length > 1) {
    matched = runMatch('OR')
    matchMode = 'OR'
  }

  const extra = extraHistory(db,methods,room,query,matched,now)
  if (!matched.length) {
    return {
      ok: true,
      hits: 0,
      status: extra ? '无匹配，另有一条待核对原话' : '无匹配',
      text: `按关键词查历史「${terms.join(' ')}」（近 ${retentionDays} 天）：本会话未找到包含该关键词的聊天记录。`+extra,
    }
  }

  const { ordered, hitIds } = attachAdjacentContext(db, room, matched, retentionFloor, picFloor, blockedJson, maxRows)
  const { shown, transcript } = renderAnnotatedBlocks(db, bridge, room, ordered, hitIds, '（关键词命中）', maxChars)
  const modeNote = matchMode === 'OR' ? '（未同时命中全部词，已按任一关键词放宽）' : ''
  const header = `按关键词查历史「${terms.join(' ')}」（近 ${retentionDays} 天，命中 ${matched.length} 条，含相邻上下文共展示 ${shown} 条${modeNote}）：`
  return {
    ok: true,
    hits: matched.length,
    shown,
    status: extra ? '只有本轮消息命中，另有一条待核对原话' :
      (matchMode === 'OR' ? '放宽至任一词，' : '') + `命中 ${matched.length} 条`,
    text: `${header}\n${transcript}`+extra,
  }
}

export function searchHistoryByUser(
  db,
  bridge,
  room,
  query,
  {
    now = Date.now(),
    maxHits = HISTORY_SEARCH_MAX_ROWS,
    maxRows = HISTORY_SEARCH_MAX_ROWS,
    maxChars = HISTORY_SEARCH_MAX_CHARS,
  } = {},
) {
  const c = db.config
  const retentionDays = Math.max(1, Number(c.retention) || 30)
  const retentionFloor = now - retentionDays * DAY_MS
  const q = clean(String(query || ''), 60).trim()
  if (!q) {
    return {
      ok: false,
      hits: 0,
      status: '未指定QQ号',
      text: '按QQ号查历史：请提供纯数字 QQ 号。',
    }
  }

  const picFloor = now - 30 * DAY_MS
  const blockedJson = JSON.stringify(c.blocked || [])
  const botId = String(room || '').split(':')[0] || String(c.bot || '')

  let whereSql = ''
  let whereArgs = []
  if (/^[1-9]\d{4,14}$/.test(q)) {
    if (botId && q === botId) {
      whereSql = 'AND (c.uid = ? OR c.mine = 1)'
      whereArgs = [q]
    } else {
      whereSql = 'AND c.uid = ?'
      whereArgs = [q]
    }
  } else if (/^(?:我|我自己|本人)$/.test(q)) {
    whereSql = 'AND c.mine = 1'
  } else if (/^(?:主人|老大)$/.test(q) && c.owner) {
    whereSql = 'AND c.uid = ?'
    whereArgs = [String(c.owner)]
  } else {
    // Graceful fallback if model passes nickname instead of pure QQ digits
    whereSql = "AND lower(c.nick) LIKE lower(?) ESCAPE '\\'"
    whereArgs = [escapeLike(q)]
  }

  const matched = db.all(
    baseSelectSql(`${whereSql} ORDER BY c.id DESC LIMIT ?`),
    picFloor,
    room,
    retentionFloor,
    blockedJson,
    ...whereArgs,
    maxHits,
  )
  if (!matched.length) {
    return {
      ok: true,
      hits: 0,
      status: '无记录',
      text: `按QQ号查历史「${q}」（近 ${retentionDays} 天）：本会话未找到该用户的发言记录。`,
    }
  }

  const { ordered, hitIds } = attachAdjacentContext(db, room, matched, retentionFloor, picFloor, blockedJson, maxRows)
  const { shown, transcript } = renderAnnotatedBlocks(db, bridge, room, ordered, hitIds, '（目标用户发言）', maxChars)
  const header = `按QQ号查历史「${q}」（近 ${retentionDays} 天，命中 ${matched.length} 条，含相邻上下文共展示 ${shown} 条）：`
  return {
    ok: true,
    hits: matched.length,
    shown,
    status: `命中 ${matched.length} 条`,
    text: `${header}\n${transcript}`,
  }
}
