import { allowed, check, sessionLimitRanges } from './config.js'
import { conversationAsleep } from './sleep.js'
import { prepareSession, sessionCheckpoint, sessionSummary } from './session.js'

export function chatRoute(model, config) {
  try {
    const selection = model.selection(config)
    if (selection) return selection.provider + '/' + selection.model
  } catch {}
  return config.model || ''
}

// QQ commands and the panel write the same checkpoint. Only a QQ command has
// an extra control message to skip; the panel must leave unread messages alone.
export function compactCurrent(fish, room, options) {
  const c = fish.db.roomConfig(room)
  const route = chatRoute(fish.model, c)
  const session = prepareSession(fish.db, room, c, { route, skipRotation: true })
  return fish.compactions.compact(fish.db, fish.model, session, { ...options, c, room, route })
}

function blockedReason(fish, room, status) {
  if (!status.enabled) return status.disabledReason
  if (status.compacting) return '正在整理本会话的前情…'
  if (!status.turns) return '暂时没有可压缩的新对话。'
  const { db, bridge, wake, jobs, pending } = fish
  if (!fish.alive || !db.config.enabled || !bridge.status().online) return 'QQ 离线，连接后可压缩。'
  const target = room.slice(room.indexOf(':') + 1)
  if (!db.config.reply || !allowed(db.config, target) || fish.muted(room)) return '会话回复已暂停。'
  if (conversationAsleep(db, room)) return '正在休眠，醒来后可压缩。'
  if (jobs.has(room) || wake.pending.has(room) || wake.active.has(room) ||
      fish.follow.status(room)?.active || [...pending.values()].some(batch => batch.room === room))
    return '正在处理消息，请等本轮回复结束。'
  return ''
}

// Conversation polling never loads prompts, model messages or summary text.
export function contextStatus(fish, room, mode = fish.db.memoryMode(room)) {
  const row = sessionSummary(fish.db, room, fish.db.config)
  const disabledReason = !row.enabled ? '持久会话已关闭。' : mode === 'off' ? '本会话记忆已关闭。' : ''
  const status = {
    enabled: !disabledReason,
    disabledReason,
    turns: disabledReason ? 0 : row.turns,
    tokens: disabledReason ? 0 : row.promptTokens,
    maxTurns: row.policy.maxTurnsPerConv,
    maxTokens: row.policy.maxContextTokens,
    revision: disabledReason ? '' : row.revision || '',
    compacting: fish.compactions.has(room),
    retryAfter: !disabledReason && row.active ? fish.compactions.retryAfter(room) : 0,
  }
  status.blocked = blockedReason(fish, room, status)
  return status
}

export async function roomContextAction(fish, p, signal) {
  check(p.bot, '请重新选择会话')
  const room = fish.conversations.room(p)
  if (p.op === 'setRoomContextLimit') {
    const { field, value } = p
    check(typeof field === 'string' && Object.hasOwn(sessionLimitRanges, field), '请选择要修改的上限。')
    const [min, max] = sessionLimitRanges[field]
    check(value === null || (Number.isSafeInteger(value) && value >= min && value <= max),
      `上限须为 ${min} 到 ${max} 之间的整数。`)
    const key = 'sessionLimits:' + room
    const limits = fish.db.get(key, {})
    if (value === null) delete limits[field]
    else limits[field] = value
    if (Object.keys(limits).length) fish.db.set(key, limits)
    else fish.db.run('DELETE FROM prefs WHERE k=?', key)
    return contextStatus(fish, room)
  }
  const status = contextStatus(fish, room)
  if (p.op === 'roomContext') {
    return { ...status, summary: status.enabled ? sessionCheckpoint(fish.db, room) : '' }
  }
  check(!status.blocked, status.blocked)
  check(p.revision && p.revision === status.revision, '对话已变化，请刷新后再压缩。')
  return fish.compactions.run(room, async stop => {
    const combined = signal ? AbortSignal.any([stop, signal]) : stop
    try {
      const result = await compactCurrent(fish, room, { signal: combined, reason: '面板手动压缩' })
      check(result.ok, result.error)
      return { beforeTokens: result.beforeTokens, afterTokens: result.afterTokens }
    } catch (err) {
      if (combined.aborted || err.code === 'SESSION_CHANGED') throw Error('会话已变化或压缩已取消。')
      throw Error('压缩没有完成，已保留原对话。')
    }
  }, items => fish.resumeAfterCompact(items))
}
