/** Build permission-filtered journal review material from dsh-feiyupara pond.sqlite. */

import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { journalDay, formatLocalDateTime } from './clock.js'

/**
 * Parse a pond.sqlite room identifier (`<bot>:g:<groupId>` or `<bot>:p:<userId>`)
 * into a canonical descriptor compatible with the source filter.
 */
export function parseRoom(room) {
  const str = String(room || '')
  const m = /^([^:]+):(g|p):([^:]+)$/.exec(str)
  if (!m) return { bot: '', isGroup: false, targetId: '', room: str }
  return { bot: m[1], isGroup: m[2] === 'g', targetId: m[3], room: str }
}

/**
 * Read QQ messages from pond.sqlite within [start, end) or with id > lastId.
 * Excludes work/admin system rows (`reason IN ('工作','管理')`).
 */
export function historyFromPond(pondPath, startDate, endDate, lastId, allowedFn) {
  if (!pondPath || !existsSync(pondPath)) {
    return { messages: [], highest: lastId ?? 0 }
  }
  const lowerMs = startDate.getTime()
  const upperMs = endDate.getTime()
  const db = new DatabaseSync(pondPath, { readOnly: true })
  try {
    const highestRow = db.prepare('SELECT COALESCE(MAX(id), 0) AS highest FROM chat').get()
    const highest = Number(highestRow?.highest || 0)
    let rows
    if (lastId != null && Number.isFinite(Number(lastId))) {
      rows = db
        .prepare(
          `SELECT id, ts, room, uid, nick, text, mine, reason
           FROM chat
           WHERE ts < ? AND (ts >= ? OR id > ?)
             AND COALESCE(reason, '') NOT IN ('工作', '管理')
             AND NOT EXISTS (SELECT 1 FROM dialogue d WHERE d.id=chat.id AND json_extract(d.data,'$.noLearn')=1)
           ORDER BY ts ASC, id ASC`,
        )
        .all(upperMs, lowerMs, Number(lastId))
    } else {
      rows = db
        .prepare(
          `SELECT id, ts, room, uid, nick, text, mine, reason
           FROM chat
           WHERE ts >= ? AND ts < ?
             AND COALESCE(reason, '') NOT IN ('工作', '管理')
             AND NOT EXISTS (SELECT 1 FROM dialogue d WHERE d.id=chat.id AND json_extract(d.data,'$.noLearn')=1)
           ORDER BY ts ASC, id ASC`,
        )
        .all(lowerMs, upperMs)
    }

    const roomAgents = new Set()
    try {
      for (const a of db.prepare('SELECT room, uid FROM qq_room_agents').all()) {
        if (a?.room && a?.uid) roomAgents.add(`${a.room}\0${String(a.uid)}`)
      }
    } catch {}

    const messages = []
    for (const row of rows) {
      const info = parseRoom(row.room)
      if (!info.targetId) continue
      if (typeof allowedFn === 'function' && !allowedFn(info)) continue
      const text = String(row.text || '').trim()
      if (!text) continue
      const uid = String(row.uid || '')
      const isSelf = Boolean(row.mine) || (Boolean(info.bot) && uid === info.bot)
      const isAgent = !isSelf && Boolean(uid) && roomAgents.has(`${info.room}\0${uid}`)
      messages.push({
        ts: Number(row.ts || 0),
        room: info.room,
        isGroup: info.isGroup,
        sender: isSelf ? 'bot' : isAgent ? `agent:${uid}` : uid || 'user',
        isSelf,
        isAgent,
        text,
      })
    }
    return { messages, highest }
  } finally {
    db.close()
  }
}

export const GUIDE_BATCH_CHARS = 12000

const NON_TEXT_PLACEHOLDERS = new Set(['［图片］', '［视频］', '[图片]', '[动画表情]', '[表情]', '[视频]'])

/**
 * Pack chronological messages by journal day with anonymous session and explicit role boundaries.
 * Self messages are labeled `[我自己]`, other AI agents `[其他AI<n>]`, and humans `[人类<n>]`.
 * Returns array of `{ day, text, evidence: Array<[string, number]> }` containing at least one human line.
 */
export function batches(messages, cut = 4, limit = GUIDE_BATCH_CHARS, owners = null) {
  const groups = new Map()
  const sessions = new Map()
  const humanSpeakers = new Map()
  const agentSpeakers = new Map()

  for (const msg of messages || []) {
    const at = new Date(msg.ts)
    const day = journalDay(at, cut)
    let session = sessions.get(msg.room)
    if (!session) {
      session = sessions.size + 1
      sessions.set(msg.room, session)
    }
    let speaker
    let isHuman = false
    if (msg.isSelf || msg.sender === 'bot' || msg.sender === 'assistant') {
      speaker = '我自己'
    } else if (msg.isAgent || String(msg.sender || '').startsWith('agent:')) {
      const agKey = `${msg.room}\0${msg.sender}`
      let num = agentSpeakers.get(agKey)
      if (!num) {
        num = agentSpeakers.size + 1
        agentSpeakers.set(agKey, num)
      }
      speaker = `其他AI${num}`
    } else if (owners) {
      isHuman = owners.has(msg.sender)
      speaker = isHuman ? '主人' : '群友'
    } else {
      const spKey = `${msg.room}\0${msg.sender}`
      let num = humanSpeakers.get(spKey)
      if (!num) {
        num = humanSpeakers.size + 1
        humanSpeakers.set(spKey, num)
      }
      speaker = `人类${num}`
      isHuman = true
    }
    const kind = msg.isGroup ? '群聊' : '私聊'
    const gKey = `${day}\0${session}\0${kind}`
    let list = groups.get(gKey)
    if (!list) {
      list = { day, session, kind, lines: [] }
      groups.set(gKey, list)
    }
    list.lines.push({ at, speaker, isHuman, text: msg.text })
  }

  const result = []
  for (const { day, session, kind, lines } of groups.values()) {
    let previous = null
    let headingAt = null
    for (const [index, entry] of lines.entries()) {
      // Keep nearby context in the same room and journal day only.
      if (owners && kind === '群聊' && !entry.isHuman) {
        const nearby = lines.slice(Math.max(0, index - 2), index + 3)
        if (!nearby.some(line => line.isHuman && Math.abs(line.at - entry.at) <= 300000)) continue
      }
      const { at, speaker, isHuman } = entry
      let text = entry.text
      const gap = previous ? Math.floor((at.getTime() - previous.getTime()) / 60000) : 0
      let heading = `【${kind}${session} · ${formatLocalDateTime(at)}】`
      if (gap >= 15) {
        heading += `（距本会话上一条 ${gap} 分钟）`
      }
      const prefix = `[${speaker}] `
      while (text) {
        let block = result.length && result[result.length - 1].day === day ? result[result.length - 1] : null
        const refresh =
          headingAt === null ||
          at.getTime() - headingAt.getTime() >= 1800000 ||
          at.getDate() !== headingAt.getDate() ||
          at.getMonth() !== headingAt.getMonth() ||
          at.getFullYear() !== headingAt.getFullYear()
        let label = refresh || gap >= 15 ? `${heading}\n` : ''
        if (block === null || block.text.length + label.length + prefix.length + text.length + 1 > limit) {
          block = { day, text: '', evidence: [], hasHuman: false }
          result.push(block)
          label = `${heading}\n`
        }
        if (label) headingAt = at
        const size = Math.max(1, limit - block.text.length - label.length - prefix.length - 1)
        const piece = text.slice(0, size)
        text = text.slice(size)
        block.text += `${label}${prefix}${piece}\n`
        if (isHuman) {
          block.hasHuman = true
          if (!NON_TEXT_PLACEHOLDERS.has(piece.trim())) {
            block.evidence.push([piece, at.getTime() / 1000])
          }
        }
        previous = at
      }
    }
  }
  return result
    .filter((block) => block.hasHuman)
    .map(({ day, text, evidence }) => ({ day, text, evidence }))
}
