import { reportFailure, reportFallback } from './errors.js'
import { contextBudget } from './budget.js'
import { record } from './usage.js'

// Only the surface of a running QQ work session is eligible. Its journal,
// outstanding inbox claims, and every other DSH session belong to the host.
export function compactRange(session, measurement, budget) {
  const nodes = session.surface.nodes
  const priced = measurement.nodes
  if (!nodes.length || nodes.length !== priced.length || nodes.some((seq, i) => seq !== priced[i].seq)) return
  // Price retention against compressible work, excluding the immutable system
  // and initial user envelope. A very large system prompt must not pin all steps.
  const events = nodes.map((n) => session.eventAt(n))
  const protectedNode = (ev) =>
    ev.type === 'system/message' ||
    (ev.type === 'user/message' &&
      !['runtime-context', 'compact-checkpoint'].includes(
        ev.data?.source?.kind ?? ev.data?.message?.source?.kind,
      ))
  if (events.some((ev) => !ev)) return
  const retain = Math.min(
    64_000,
    Math.ceil(budget * 0.16),
    Math.ceil(priced.reduce((sum, n, i) => sum + (protectedNode(events[i]) ? 0 : n.tokens), 0) * 0.25),
  )
  let cut = nodes.length,
    tokens = 0
  do {
    cut--
    if (!protectedNode(events[cut])) tokens += priced[cut].tokens
  } while (cut > 0 && tokens < retain)
  // Never cross an owner's instruction, an unrecognized source, a new inbound
  // claim or a dangling tool call. Pick the largest completed contiguous run.
  let start = 0,
    open = 0,
    best = 0,
    weight = 0,
    range
  for (let i = 0; i < cut; i++) {
    const ev = events[i]
    if (protectedNode(ev)) {
      if (open) return
      start = i + 1
      weight = 0
      continue
    }
    weight += priced[i].tokens
    if (ev.type === 'assistant/message') {
      if (ev.data.interrupted) break
      open += ev.data.message.content.filter((b) => b.type === 'tool-call').length
    }
    if (ev.type === 'tool/result' && --open < 0) return
    if (!open && (ev.type === 'assistant/message' || ev.type === 'tool/result') && weight > best) {
      best = weight
      range = { start: nodes[start], end: nodes[i] }
    }
  }
  return range
}
const asRoute = (header, sel) => {
  const config = header.config
  if (!sel?.provider || !sel.model || (sel.provider === config.provider && sel.model === config.model))
    return header
  const switched = { ...header, config: { ...config, ...sel } }
  if (!sel.reasoningEffort) delete switched.config.reasoningEffort
  if (header.adapterDefaults?.maxTokens) delete switched.config.maxTokens
  delete switched.adapterDefaults
  return switched
}

export async function guardStep(ctx, job, { agent, modelSelection, signal }, db) {
  const session = agent.session
  const initial = session.requestHeader()
  if (!initial || signal.aborted || job.ctl.signal.aborted || job.pricing) return
  const price = ctx.get('tokenMeter'),
    engine =
      ctx.get('agentPresets')?.serviceFor?.(agent, 'compaction') ??
      agent.ctx?.get?.('compaction') ??
      ctx.get('compaction')
  if (!price?.measure || !engine?.compactRegion) return
  const header = asRoute(initial, modelSelection)
  const { provider, model, maxTokens } = header.config
  if (!provider || !model) return
  job.pricing = true
  try {
    const stop = AbortSignal.any([signal, job.ctl.signal])
    const generation = session.surface.replaceGeneration
    const info = await ctx.llm.resolveModelInfo(provider, model, stop)
    if (stop.aborted || generation !== session.surface.replaceGeneration) return
    const budget = contextBudget(info?.context?.contextWindow, maxTokens ?? info?.defaultMaxTokens)
    const measurement = price.measure(session, header)
    const { totalTokens: used } = measurement
    job.occupancy = { budget, occupancy: used, anchored: measurement.baseline?.kind === 'usage' }
    if (!budget || !(used >= budget)) return
    const range = compactRange(session, measurement, budget)
    if (!range) return
    const signature = [provider, model, generation, range.start, range.end].join(':')
    if (job.lastRegion === signature || Date.now() < (job.nextCompact || 0)) return
    job.lastRegion = signature
    job.nextCompact = Date.now() + 60_000
    // DSH verifies surface stability, tool pair balance and net shrink before committing.
    await engine.compactRegion(range.start, range.end, agent, stop)
    const after = price.measure(session)
    job.occupancy = { budget, occupancy: after.totalTokens, anchored: after.baseline?.kind === 'usage' }
    job.nextCompact = 0
    db.log('工作', 'T' + job.id + ' 上下文已压缩 · ' + used + ' → ' + after.totalTokens)
  } finally {
    job.pricing = false
  }
}

export function installWorkGuard(ctx, work, db) {
  const find = (session) => {
    if (!session) return
    for (const job of work.jobs.values()) {
      const owner = job.agent?.session
      if (owner === session || (owner?.id && owner.id === session.id)) return job
    }
  }
  const offStep = ctx.on('agent/pre-step', async (step, next) => {
    const job = find(step.agent.session)
    if (job) {
      try {
        await guardStep(ctx, job, step, db)
      } catch (error) {
        if (!step.signal.aborted && !job.ctl.signal.aborted && !job.warned) {
          job.warned = true
          reportFallback(db, '工作', 'T' + job.id + ' 本次上下文整理未完成，保留原历史，交由 DSH 继续管理', error)
        }
      }
    }
    return next()
  })
  const offEvent = ctx.on('session/event', (session, event) => {
    const job = find(session)
    if (!job) return
    const { type, data } = event
    if (type === 'step/start') {
      job.startedAt = Date.now()
      job.attempt = 0
      return
    }
    if (type === 'compaction/start') {
      job.compactingAt = Date.now()
      job.openCompact = data.compactionId
      return
    }
    const incomplete = type === 'compaction/end' && !!data.error && job.openCompact === data.compactionId
    if (incomplete && !job.warned && !job.ctl?.signal.aborted) {
      job.warned = reportFallback(db, '工作', 'T' + job.id + ' 上下文压缩失败，保留原历史', data.error, job.ctl?.signal)
    }
    const summary = type === 'compaction/summary' || incomplete
    if (summary || type === 'compaction/end') job.openCompact = null
    if (!summary && type !== 'assistant/message' && type !== 'assistant/attempt') return
    try {
      const route = summary ? data : data.message?.source || session.requestHeader()?.config || {}
      const time = summary ? job.compactingAt : job.startedAt
      const failed = incomplete || type === 'assistant/attempt' || data.interrupted
      if (!summary) job.attempt = (job.attempt || 0) + 1
      record(
        db,
        {
          kind: summary ? '工作压缩' : '工作',
          room: job.m.room,
          native: true,
          meter: {
            ...job.occupancy,
            round: 'task-' + job.id,
            try: summary ? 1 : job.attempt,
            cause: summary ? 'DSH 原生压缩' : '工作步骤 ' + data.step,
            compressed: summary && !incomplete,
          },
        },
        data.usage,
        Math.max(0, Date.now() - (time || Date.now())),
        [route.provider, route.model].filter(Boolean).join('/'),
        false,
        failed ? 'failed' : 'ok',
      )
      if (!summary) job.startedAt = Date.now()
    } catch (error) {
      reportFailure(db, '用量', '工作会话用量记录失败', error, job.ctl?.signal)
    }
  })
  return () => {
    offEvent?.()
    offStep?.()
  }
}
