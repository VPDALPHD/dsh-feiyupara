import { reportFailure } from './errors.js'
import { workIntent, stopWork, explicitStop } from './work-tool.js'
import {
  candidates,
  chooseSession,
  cleanResult,
  DispatchNotice,
  history,
  shortGoal,
  titleFor,
} from './work-routing.js'
import { Model } from './model.js'
import { randomUUID } from 'node:crypto'
import { join, dirname } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { allowed, clean, check } from './config.js'
import { segments } from './onebot.js'

export function parseWork(e, self) {
  const chain = segments(e.message ?? e.raw_message)
  const command = chain
    .filter((s) => s.type === 'text')
    .map((s) => String(s.data.text || ''))
    .join('')
    .trim()
  const match = command.match(
    /^\/dsh(?=$|\s|-(?:status|cancel)\b|(?:状态|取消|停止|继续|续派|新建)(?=\s|[TtＴｔ]\d|[，,:：。？?]|$))([\s\S]*)$/i,
  )
  if (!match) return
  if (
    chain.some((s) => s.type !== 'text' && !(s.type === 'at' && String(s.data.qq) === self)) ||
    chain.length >= 80 ||
    command.length > 4000
  )
    return { kind: 'invalid' }
  const text = match[1].trim()
  if (!text || /^(?:help|帮助)$/i.test(text)) return { kind: 'help' }
  // Only normalize command syntax. Preserve code, punctuation and newlines in the task body.
  const question = /[?？][。.!！?？]*$/.test(text)
  const control = text
    .normalize('NFKC')
    .replace(/[。.!?]+$/, '')
    .trim()
  const commandType = control.match(
    /^(-?status|状态|进度|-?cancel|取消|停止|终止|中止)(?:[\s,:]*T?\s*#?\s*(\d+))?$/i,
  )
  if (question && commandType && !/status|状态|进度/i.test(control)) return { kind: 'help' }
  if (commandType?.[2] && (!Number.isSafeInteger(+commandType[2]) || +commandType[2] < 1))
    return { kind: 'help' }
  if (commandType)
    return {
      kind: /cancel|取消|停止|终止|中止/i.test(commandType[1]) ? 'cancel' : 'status',
      id: Number(commandType[2]) || 0,
    }
  if (/^(?:列表|list)$/i.test(control)) return { kind: 'status', id: 0 }
  const fresh = text.match(/^(?:新建|new)(?:[\s，,:：]+([\s\S]+))?$/i)
  if (fresh) return fresh[1] ? { kind: 'start', fresh: true, text: fresh[1] } : { kind: 'help' }
  const query = control.match(/^T\s*(\d+)\s*(?:状态|进度|停了吗|停止了吗|完成了吗|怎么样了?)$/i)
  if (query)
    return Number.isSafeInteger(+query[1]) && +query[1] > 0
      ? { kind: 'status', id: +query[1] }
      : { kind: 'help' }
  if (question && (/^T\s*\d+$/i.test(control) || explicitStop(control))) return { kind: 'help' }
  const stop = explicitStop(text)
  if (stop) return stop
  const resume = text.match(
    /^(?:(?:继续|续派|resume)[\s，,:：]*(?:[TＴｔ]\s*#?\s*)?([0-9０-９]+)|[TＴｔ]\s*#?\s*([0-9０-９]+))(?:[。！!]?|[\s，,:：]+([\s\S]+))$/i,
  )
  if (resume) {
    const ref = Number((resume[1] || resume[2]).normalize('NFKC'))
    return Number.isSafeInteger(ref) && ref > 0
      ? {
          kind: 'start',
          ref,
          text: resume[3] || '继续上次任务，检查尚未完成的部分，避免重复执行已完成的操作。',
        }
      : { kind: 'help' }
  }
  if (
    /^(?:(?:状态|进度|-?status|-?cancel|取消|停止|终止|中止)(?:$|[\s,:#]|T\d)|(?:继续|续派|resume)\s*T(?:$|[\d\s#])|T\d+[?。!])/i.test(
      control,
    )
  )
    return { kind: 'help' }
  return { kind: 'start', text }
}

const userInput = (e) => e.type === 'user/message' && e.data.source?.kind === 'user'
const intro = '这是主人通过 QQ /dsh 派发的独立工作。'

// A desktop turn, a maintenance turn and a QQ turn can all be present by whenIdle().
function requestTurn(events, requestId) {
  let start, own, mixed
  for (const event of events) {
    if (event.type === 'turn/start') {
      start = event.data.turn
      own = mixed = false
    } else if (userInput(event)) {
      if (event.data.source.rpcId === requestId) own = true
      else mixed = true
    } else if (event.type === 'turn/end' && own) {
      return mixed ? undefined : start
    }
  }
  return own && !mixed ? start : undefined
}

export function finalMessage(events, requestId) {
  const turn = requestId ? requestTurn(events, requestId) : undefined
  const end = events.find(
    (x) => x.type === 'turn/end' && (!requestId || (turn != null && x.data.turn === turn)),
  )
  check(end, '会话还没有完成')
  const kind = end.data.reason?.kind
  if (kind === 'aborted') throw Error('已取消')
  check(kind === 'completed' || kind === 'max-tokens', '工作会话未正常完成')
  const response = events
    .filter((x) => x.type === 'assistant/message' && !x.data.interrupted && x.data.turn === end.data.turn)
    .map((x) =>
      x.data.message.content
        .filter((c) => c.type === 'text')
        .map((c) => c.text)
        .join('\n')
        .trim(),
    )
    .filter(Boolean)
    .at(-1)
  check(response, '工作会话没有返回文字')
  return cleanResult(response) + (kind === 'max-tokens' ? '\n（本轮已达输出上限）' : '')
}

export class Work {
  constructor(ctx, fish) {
    this.ctx = ctx
    this.fish = fish
    this.db = fish.db
    this.jobs = new Map()
    this.unsettled = new Map()
    this.router = new Model(ctx, this.db)
    this.db.run("UPDATE work SET ended=?,status='已中断' WHERE ended=0", Date.now())
  }
  workspaces() {
    return (
      this.ctx.workspaceRegistry?.list().map((x) => ({ id: x.id, title: x.title || x.path, path: x.path })) ||
      []
    )
  }
  async workspace(c) {
    if (c.workspace) {
      const existing = this.ctx.workspaceRegistry.get(c.workspace)
      check(existing, '所选工作区已不可用')
      return existing.id
    }
    const path = join(dirname(this.db.home), 'workspaces', 'qq-fish')
    await mkdir(path, { recursive: true })
    return (await this.ctx.workspaceRegistry.create(path, '大肥鱼小窝工作台')).id
  }
  valid(m) {
    const { bridge, db } = this.fish,
      c = db.config
    return (
      c.workEnabled &&
      c.enabled &&
      c.reply &&
      !m.group && m.target === 'p:' + c.owner && m.uid === c.owner &&
      !c.blocked.includes(m.uid) &&
      bridge.self + ':' + m.target === m.room &&
      allowed(c, m.target) &&
      !this.fish.muted(m.room)
    )
  }
  async answer(m, text, info = {}) {
    if (!this.valid(m)) return
    const quote = m.group && /^-?\d+$/.test(m.mid) ? m.mid : ''
    return this.fish.send(m.target, text, '工作', quote, null, undefined, {
      note: '主人单独派发的 DSH 工作任务，回传到发起会话。',
      ...info,
      toUid: m.uid,
    })
  }
  intent(event, m) {
    return workIntent(this, event, m)
  }
  async command(m, op) {
    const { db } = this
    if (!this.valid(m)) {
      db.explain(m.seq, { state: '未执行', basis: '工作命令仅供当前主人使用，且需要允许执行与回复。' })
      return
    }
    db.explain(m.seq, { state: '工作指令', basis: '主人派工指令独立处理，不参与陪伴预判和记忆。' })
    if (op.kind === 'help')
      return this.answer(
        m,
        '/dsh 任务内容 · 自动匹配同一任务\n/dsh 新建 任务内容 · 另开会话\n/dsh 继续 T2 [补充要求] · 指定续派\n/dsh 状态 [T编号] · 进度和侧栏标题\n/dsh 取消 [T编号] · 停止任务，也可直接说「把 T2 停了」\n结果回到当前会话。',
      )
    if (op.kind === 'invalid') return this.answer(m, '请用不带引用、转发和附件的纯文字派活，限 4000 字。')
    if (op.kind === 'status') {
      for (const workspace of this.unsettled.keys()) this.refreshPending(workspace)
      const tasks = history(db, m, op.id, 8)
      const spaces = this.ctx.workspaceRegistry.list()
      return this.answer(
        m,
        tasks
          .map((x) => {
            const space = x.session && spaces.find((w) => w.sessionIds.includes(x.session))
            const where = space
              ? clean(space.title || '工作区', 30) + ' › ' + titleFor(x.root, x.subject)
              : ''
            return 'T' + x.id + ' · ' + x.status + (where ? '\n' + where : '')
          })
          .join('\n') || '这个会话还没有对应任务。',
      )
    }
    if (['cancel', 'clarifyStop', 'assessStop'].includes(op.kind)) return stopWork(this, m, op)
    if (this.jobs.size >= 3) return this.answer(m, '已有三个任务运行中，请稍后再派活。')
    const id = Number(
      db.run(
        "INSERT INTO work(room,owner,mid,status,started) VALUES(?,?,?,'准备中',?)",
        m.room,
        m.uid,
        m.mid,
        Date.now(),
      ).lastInsertRowid,
    )
    const workspace = db.config.workspace
    const prior = [...this.jobs.values()].filter((j) => j.workspace === workspace).map((j) => j.done)
    const job = { id, m, workspace, prior, ctl: new AbortController() }
    this.jobs.set(id, job)
    db.explain(m.seq, { job: id })
    job.done = Promise.resolve()
      .then(() => this.run(job, op))
      .finally(() => this.jobs.delete(id))
    return job.done
  }
  async run(job, op) {
    const { text } = op
    const { ctx, db } = this,
      { id, m, ctl } = job,
      c = db.config
    const label = 'T' + id
    const signal = ctl.signal
    const timer = setTimeout(() => this.abort(job, '超时'), 2 * 60 * 60 * 1000).unref()
    let status = '已中断',
      sessionId = '',
      model = ''
    const meta = () => ({ job: id, session: sessionId, model })
    const checkLive = () => {
      signal.throwIfAborted()
      check(this.valid(m) && job.workspace === db.config.workspace, '工作会话授权或工作区已变化')
    }
    try {
      checkLive()
      if (job.prior.length) {
        db.run("UPDATE work SET status='排队中' WHERE id=?", id)
        await this.answer(m, label + ' 已排队，当前工作区空闲后继续。', meta())
        checkLive()
        await new Promise((resolve, reject) => {
          const abort = () => reject(signal.reason)
          signal.addEventListener('abort', abort, { once: true })
          Promise.allSettled(job.prior).then(() => {
            signal.removeEventListener('abort', abort)
            resolve()
          })
        })
      }
      checkLive()
      this.refreshPending(job.workspace)
      if (this.unsettled.has(job.workspace))
        throw new DispatchNotice('上一个任务尚未确认停止，请在 DSH 核对工作区后重试。')
      const workspaceId = await this.workspace(c)
      checkLive()
      const registry = ctx.workspaceRegistry
      const space = registry.get(workspaceId)
      const control = ctx.sessionController
      const options = op.fresh ? [] : candidates(db, m, registry, workspaceId, op.ref)
      const chosen = await chooseSession(op, options, this.router, c.workModel || '', m.room, signal)
      checkLive()
      const root = chosen?.root || id
      job.root = root
      const subject = chosen?.subject || shortGoal(text)
      const title = titleFor(root, subject)
      sessionId = chosen ? chosen.session : (await control.create({ workspaceId })).sessionId
      checkLive()
      if (!chosen) {
        if (!space.sessionIds.includes(sessionId)) await space.attachSession(sessionId)
        await control.rename({ sessionId, title })
      }
      const agent = ctx.agents.get(sessionId) || (await control.resolveAgent(sessionId)).agent
      checkLive()
      if (!agent) throw new DispatchNotice('原会话已不可用，请检查归档或用 /dsh 新建 任务内容。')
      let checkedThrough = 0
      const ensureIdle = () => {
        checkLive()
        if (
          !registry.get(workspaceId)?.sessionIds.includes(sessionId) ||
          registry.archivedSessionIds.includes(sessionId)
        )
          throw new DispatchNotice('工作会话已移除或归档。')
        if (
          chosen &&
          (m.group || !op.ref) &&
          agent.session
            .snapshotEvents(checkedThrough)
            .some((e) => userInput(e) && !e.data.content?.[0]?.text?.startsWith(intro))
        )
          throw new DispatchNotice(
            m.group
              ? '会话已有桌面输入，避免将桌面内容带回群里，请在 DSH 继续或用 /dsh 新建 任务内容。'
              : '会话已有桌面输入，请用 /dsh 继续 T' + chosen.id + ' 补充要求 指定续派。',
          )
        checkedThrough = agent.session.seq
        if (
          agent.status === 'running' ||
          agent.inbox?.nextTurn?.length ||
          agent.inbox?.nextStep?.some((x) => x.source?.kind === 'user')
        )
          throw new DispatchNotice('该会话正在客户端运行，请等它结束再续派。')
      }
      ensureIdle()
      db.explain(m.seq, {
        workRoot: root,
        workGoal: shortGoal(text),
        workSubject: subject,
        workSpace: workspaceId,
      })
      await this.answer(
        m,
        label +
          (chosen ? ' 续接 T' + chosen.id : ' 已新建') +
          '，结果回到这里。\nDSH · ' +
          clean(space.title || '工作区', 30) +
          ' › ' +
          title,
        meta(),
      )
      checkLive()
      if (c.workModel) {
        const [provider, ...path] = c.workModel.split('/')
        const modelName = path.join('/')
        await ctx.llm.resolveModelInfo(provider, modelName)
        ensureIdle()
        const current = agent.model.current()
        if (current?.provider !== provider || current?.model !== modelName)
          agent.model.select({ provider, model: modelName })
      }
      const selected = agent.model.current()
      model = selected ? selected.provider + '/' + selected.model : 'DSH 默认'
      const content =
        intro +
        '请用当前 DSH 工作区和已授权工具完成，遵守宿主权限和现有确认流程。仅执行下面这次任务，不要把工作资料发送到其他会话，不要自行调用 QQ 发送消息。最终答复会原样回到' +
        (m.group ? '发起任务的群聊，群内多人可见' : '主人私聊') +
        '，只交付适合该处的结论，省略凭据和私人信息。需要主人在 DSH 确认的事项请明确说明。\n\n' +
        text
      ensureIdle()
      const offset = agent.session.seq
      const requestId = randomUUID()
      Object.assign(job, { agent, offset, requestId, sessionId })
      db.run("UPDATE work SET status='执行中',session=? WHERE id=?", sessionId, id)
      db.explain(m.seq, { session: sessionId, state: '执行中' })
      // Give DSH time to publish turn/end on cancellation, even if prompt or idle never settles.
      const execution = (async () => {
        await control.prompt(
          { sessionId, requestId, mode: 'queue', content: [{ type: 'text', text: content }] },
          signal,
        )
        if (
          signal.aborted &&
          !job.removed &&
          job.cancelingTurn == null &&
          (!job.stopping || (await job.stopping) === 'unconfirmed')
        )
          job.stopping = this.cancelTurn(job, agent)
        await agent.whenIdle()
      })()
      const { promise: interrupted, reject } = Promise.withResolvers()
      let grace
      const expire = () => {
        grace = setTimeout(() => {
          // A delayed idle callback should not block a workspace after the actual turn ends.
          const pending = { job, agent }
          this.unsettled.set(job.workspace, pending)
          const release = () => {
            if (this.unsettled.get(job.workspace) === pending) this.refreshPending(job.workspace, true)
          }
          execution.then(release, release)
          reject(signal.reason)
        }, 1200)
      }
      if (signal.aborted) expire()
      else signal.addEventListener('abort', expire, { once: true })
      let events
      try {
        await Promise.race([execution, interrupted])
      } finally {
        signal.removeEventListener('abort', expire)
        clearTimeout(grace)
        events = agent.session.snapshotEvents(offset)
        const turn = requestTurn(events, requestId)
        if (turn != null)
          job.endKind = events.find((e) => e.type === 'turn/end' && e.data.turn === turn)?.data.reason?.kind
        job.agent = undefined
      }
      checkLive()
      const final = finalMessage(events, requestId)
      job.delivering = true
      status = '已完成'
      const chunks = Array.from(final)
      for (let i = 0; i < Math.min(chunks.length, 5600); i += 1400) {
        checkLive()
        await this.answer(
          m,
          label +
            (i ? ' 续' : ' 完成') +
            '\n' +
            chunks.slice(i, i + 1400).join('') +
            (i === 4200 && chunks.length > 5600 ? '\n后续内容请在 DSH 工作会话中查看。' : ''),
          meta(),
        )
      }
    } catch (e) {
      status = signal.aborted
        ? job.reason || '已取消'
        : e instanceof DispatchNotice
          ? '未执行'
          : e.message === '已取消'
            ? '已取消'
            : status === '已完成'
              ? '回传中断'
              : '执行失败'
      if (job.endKind === 'aborted' && !signal.aborted) status = '已取消'
      if (status === '已取消' && job.requestId && !job.removed && job.endKind !== 'aborted')
        status = job.endKind === 'completed' ? '已完成' : '停止待确认'
      const failed = ['执行失败', '回传中断', '超时', '停止待确认'].includes(status)
      db.log('工作', label + ' · ' + status + ' · ' + clean(e.message, 90), failed, e)
      if ((!signal.aborted || status === '超时') && this.valid(m))
        await this.answer(
          m,
          label +
            ' ' +
            status +
            (status === '已取消'
              ? '。'
              : '，' + (e instanceof DispatchNotice ? e.message : '请在 DSH 检查工作区、模型和该任务会话。')),
          meta(),
        ).catch(error => reportFailure(db, '工作', label + ' 任务状态回传失败', error))
    } finally {
      clearTimeout(timer)
      db.run('UPDATE work SET status=?,ended=? WHERE id=?', status, Date.now(), id)
      db.explain(m.seq, { state: status, ...meta() })
    }
  }
  refreshPending(workspace, idle = false) {
    const pending = this.unsettled.get(workspace)
    if (!pending) return
    const { job, agent } = pending
    const events = agent.session.snapshotEvents(job.offset)
    const turn = requestTurn(events, job.requestId)
    const kind =
      turn == null
        ? undefined
        : events.find((e) => e.type === 'turn/end' && e.data.turn === turn)?.data.reason?.kind
    if (!kind && !idle && !job.removed) return
    this.unsettled.delete(workspace)
    const status =
      job.removed || kind === 'aborted'
        ? '已取消'
        : kind === 'completed' || kind === 'max-tokens'
          ? '已完成'
          : null
    if (
      status &&
      this.db.run("UPDATE work SET status=? WHERE id=? AND status='停止待确认'", status, job.id).changes
    )
      this.db.explain(job.m.seq, { state: status })
  }
  abort(job, reason = '已取消') {
    if (job.stopping) return job.stopping
    job.reason = reason
    job.stopping = job.agent
      ? Promise.race([
          this.cancelTurn(job),
          job.done.then(() =>
            job.removed
              ? 'removed'
              : job.endKind === 'aborted'
                ? 'requested'
                : job.endKind
                  ? 'finished'
                  : 'unconfirmed',
          ),
        ])
      : Promise.resolve('queued')
    job.ctl.abort()
    const attempt = job.stopping
    attempt.then((state) => {
      if (state === 'unconfirmed' && job.stopping === attempt) job.stopping = undefined
    })
    return attempt
  }
  async cancelTurn(job, agent = job.agent) {
    const { offset, requestId, sessionId } = job
    const control = this.ctx.sessionController
    try {
      // Prompt admission may still be pending, or our request may be queued
      // behind a desktop turn. Never cancel the agent by session ID alone.
      const queued = agent.inbox?.nextTurn?.find(
        (x) => x.source?.kind === 'user' && x.source.rpcId === requestId,
      )
      if (queued) {
        try {
          await control.updateQueue({ sessionId, itemId: queued.id, action: { kind: 'remove' } })
          job.removed = true
          return 'removed'
        } catch {
          if (!job.agent) return 'unconfirmed'
          // A queued item can already have been claimed by the native agent.
        }
      }
      const events = agent.session.snapshotEvents(offset)
      const turn = requestTurn(events, requestId)
      if (turn == null) return 'unconfirmed'
      const end = events.find((x) => x.type === 'turn/end' && x.data.turn === turn)
      if (end) {
        job.endKind = end.data.reason?.kind
        return 'finished'
      }
      if (this.ctx.agents.get(sessionId) !== agent) return 'unconfirmed'
      job.cancelingTurn = turn
      if (control.cancel) {
        const ack = await control.cancel({ sessionId })
        if (!ack?.accepted) return 'unconfirmed'
      } else agent.cancel({ kind: 'user' }, { keepInbox: true })
      return 'requested'
    } catch {
      return 'unconfirmed'
    }
  }
  cancelRoom(room, mid) {
    for (const job of this.jobs.values())
      if (job.m.room === room && (!mid || mid === job.m.mid)) this.abort(job)
  }
  reset() {
    for (const job of this.jobs.values()) this.abort(job, '已中断')
  }
  async close() {
    this.reset()
    await Promise.allSettled([...this.jobs.values()].map((j) => j.done))
    this.unsettled.clear()
  }
}
