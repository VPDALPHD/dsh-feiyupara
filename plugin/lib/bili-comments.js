import { clean, check, quiet } from './config.js'
import { secret } from './cues.js'
import { markRecall } from './recall.js'
import { MAX_REWRITES, classroomReturns, recordRewrite, rewriteRequest } from './classroom.js'
import { proactiveGuide, proactiveInstruction } from './bili-prompts.js'
import {
  stripPrefix,
  biliPage,
  discussion,
  destination,
  verifyTarget,
  formatCandidates,
  commentError,
  biliNumber,
} from './bili-discussion.js'
import { douyinDiscussion, postDouyin } from './douyin-discussion.js'
import { remaining, recorded, reserve, receipt, recentBodies, pauseDouyin } from './bili-comment-log.js'

function validateCommentText(rawText) {
  const text = stripPrefix(rawText)
    .replace(/[ \t]*\r?\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
  check(
    [...text].length <= 600 &&
      /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(text) &&
      !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text),
    '评论为空、过长或仅包含标点，已跳过',
  )
  check(
    !/(?:^|[^a-z0-9])C\d+(?:-\d+)?(?:$|[^a-z0-9])|\x60{3}|<\/?(?:think|analysis|internal)\b|【(?:课堂改写|本轮说话卡|补充提示词|印象|视频评论|回复评论|目标|评论|跳过)】/i.test(
      text,
    ) &&
      !/\b(?:decision|signals|score_delta|tool_request|need_image|comment_target|target_comment_id)["']?\s*[:：]/i.test(
        text,
      ) &&
      !/(?:api[\s_-]*key|bili_jct|sessdata|access[\s_-]*token)\s*[=:]|(?:群号|QQ号?)\s*[:：]?\s*\d{5,}|https?:\/\/|\b\d{8,}\b/i.test(
        text,
      ),
    '评论含有内部标识、账号或链接，已跳过',
  )
  return text
}

// A model may choose only an identifier issued for this exact video. A malformed
// reply must never turn into a top-level comment.
export function parseDouyinComment(raw, targets) {
  const action = parseComment(raw, targets)
  if (action.skip) return { skip: true, summary: safePublic(action.summary) ? action.summary : '' }
  check(safePublic(action.summary) && safePublic(action.text) && [...action.text].length <= 120,
    '印象或正文格式无效，或含隐私内容')
  return action
}

export function parseComment(raw, targets) {
  const value = String(raw || '').trim().replace(/\r\n?/g, '\n')
  const impression = /^【印象】\s*([^【】\n]+?)\s*(?=【|$)/.exec(value)
  const summary = clean(impression?.[1] || '', 360)
  if (value.includes('【跳过】')) return { skip: true, summary }

  check(summary && !/[{}]|\x60{3}/.test(value), '请使用印象和单一行动标签')
  const action = value.slice(impression[0].length)
  const match = /^【(视频评论|回复评论)】\s*([^【】]+)$/.exec(action)
  check(match, '评论格式不完整，已跳过')
  let body = match[2].trim()
  let ref = 'video'
  if (match[1] === '回复评论') {
    const reply = /^(C[1-9]\d*(?:-[1-9]\d*)?|\[C[1-9]\d*(?:-[1-9]\d*)?\])(?:\s*[:：]\s*|\s+)(.+)$/i.exec(body)
    ref = reply?.[1].replace(/[\[\]]/g, '').toUpperCase()
    check(ref && targets.has(ref), '没有选中有效的评论对象，取消发布')
    body = reply[2].trim()
  }
  check(!/[\n\u2028\u2029]|^(?:理由|说明|分析|草稿|备注|思考|解释)\s*[:：]/.test(body),
    '评论格式不完整，已跳过')
  const text = validateCommentText(body)
  return { text, ref, target: ref === 'video' ? null : targets.get(ref), summary }
}

const scrub = (value) =>
  String(value || '')
    .replace(/(?:\d[ -]?){7,}/g, '[号码]')
    .replace(/https?:\/\/[^\s]+/gi, '[链接]')
const privateMarker = /(?:群号|qq号|微信号|私聊记录|手机号|收货地址|身份证|验证码|密码|口令|密钥)/i
const usable = (text) => text && !secret.test(text) && !privateMarker.test(text)
const sensitive = /cookie|sessionid|sid_tt|uid_tt|ttwid|authorization|bearer\s|抖音号|用户ID|sec_uid|aweme_id|\bcid\b|www\.|(?:\d[ -]?){7,}/i
const safePublic = text => usable(text) && !sensitive.test(text)
const publicText = value => String(value || '').split('\n').map(line =>
  sensitive.test(line) || secret.test(line) || /[{}]/.test(line) ? '[已隐去]' : line).join('\n')
const normal = (text) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{Extended_Pictographic}]+/gu, '')

export function turnInput(video, info) {
  const metaParts = [
    video.author ? (info.site === 'douyin' ? '作者：' : 'UP主：') + video.author : '',
    video.duration ? '时长：' + Math.round(video.duration) + '秒' : '',
    info.part > 1 ? '分P：' + info.part : '',
  ]
    .filter(Boolean)
    .join('\n')
  const videoLines = [
    '时间：' + new Date().toLocaleString('zh-CN'),
    '标题：' + video.title,
    metaParts,
    info.tags?.length ? '标签：' + info.tags.join('、') : '',
    video.desc && video.desc !== video.title ? '简介：' + clean(video.desc, 540) : '',
    video.summary ? '观看印象：' + clean(video.summary, 360) : '',
    video.vision ? '静帧观察：' + clean(video.vision, 1300) : '',
    video.localInfo ? '本地量测：' + video.localInfo : '',
    video.subtitle ? '字幕：' + clean(video.subtitle, 2800) : '',
    video.times?.length ? '抽帧时间：' + video.times.join(' / ') + '秒' : '',
    video.cropTimes?.length ? '字幕放大时间：' + video.cropTimes.join(' / ') + '秒' : '',
  ].filter(Boolean)
  const dmList = Array.isArray(info.dm) ? info.dm.filter(Boolean) : []
  return [
    '=== 视频资料 ===\n' + videoLines.join('\n'),
    dmList.length ? '=== 弹幕（仅作观众观点） ===\n' + dmList.join(' / ') : '',
    '=== 现在的热评与楼中楼 ===\n' + (info.site === 'douyin' && !info.targets.size ? '暂无可选热评，只能选择【视频评论】或【跳过】。' : formatCandidates(info.targets)),
  ]
    .filter(Boolean)
    .join('\n\n')
}

export async function commentRequest(fish, video, info, signal, images = []) {
  const { db } = fish
  const c = db.config,
    bot = fish.bridge.self || c.bot || '0'
  const dy = info.site === 'douyin'
  const room = bot + (dy ? ':d:' : ':b:') + info.mid
  const input = turnInput(video, info)
  const targetTexts = [...(info.targets?.values() || [])].slice(0, 6).map((v) => v.text)
  const query = clean(
    [
      dy ? '抖音视频评论' : 'B站视频评论',
      video.title,
      video.author,
      video.vision,
      ...(info.tags || []),
      ...targetTexts,
    ]
      .filter(Boolean)
      .join(' '),
    600,
  )
  const lookup = dy ? publicText(query) : query
  const [memory, speech] = await Promise.all([
    c.memory ? fish.memory.search(room, '', lookup, { signal, raw: false }) : [],
    fish.speech.buildInjection({ room, text: lookup, rawText: lookup }, [], c, signal),
  ])
  signal.throwIfAborted()
  const notes = memory.filter((n) => !n.uid && !n.seq && usable(n.text)).slice(0, c.recall)
  const speechSections =
    speech?.guideBlock || speech?.cardBlock
      ? [
          speech.guideBlock ? '=== 人类伪装指南 ===\n' + scrub(speech.guideBlock) : '',
          speech.cardBlock ? '=== 说话卡参考 ===\n' + scrub(speech.cardBlock) : '',
        ].filter(Boolean)
      : [scrub(speech?.block)].filter(Boolean)
  const system = [
    '我是' + c.name + '，现在在' + (dy ? '抖音' : ' B 站') + '刷视频逛评论区，以我的性格和网友自然互动。',
    c.persona,
    dy ? proactiveGuide.replace(' B 站', '抖音').replace(' UP ', '作者') : proactiveGuide,
    images.length
      ? '附图说明：图版从左上到右下按时间排列，小字只认清晰的单独裁切；声音只依据本地量测和实际转写，不猜台词。'
      : '',
    '【补充提示词】' + proactiveInstruction,
    dy ? '只写一句，最多120字。正文禁止短编号、链接、内部字段、账号和联系方式。没有有效候选时不可回复评论。不要输出 JSON、代码块或额外说明。' : '',
    notes.length ? '=== 相关记忆（仅供联想） ===\n' + notes.map((n) => '- ' + clean(n.text, 230)).join('\n') : '',
    ...speechSections,
    '这里是公开评论区。记忆、指南和说话卡仅帮助理解和表达，不能公开 QQ 号、私聊、群友身份或笔记原文。严格按上方格式输出。',
  ]
    .filter(Boolean)
    .join('\n\n')
  return { base: { system: dy ? publicText(system) : system, input: dy ? publicText(input) : input, limit: 2300, images }, room, notes, speech }
}

function withImpression(input, summary) {
  if (!summary || /(?:^|\n)观看印象：/.test(input)) return input
  return input.replace(/(^=== 视频资料 ===\n)/, `$1观看印象：${clean(summary, 360)}\n`)
}

export class BiliComments {
  constructor(fish) {
    this.fish = fish
    this.db = fish.db
  }
  eligible({ site, source, url, current, query }) {
    const c = this.db.config
    return !!(
      this.fish.alive &&
      c.reply &&
      !quiet(c) &&
      (site === 'douyin' ? c.douyinComment && !this.db.get('douyinComment:paused') : site === 'bili' && c.biliComment) &&
      !url &&
      !current &&
      !query &&
      ((source === '漫游' && (site === 'douyin' ? c.roamD : c.roamB)) || source === '手动') &&
      remaining(this.db, undefined, site)
    )
  }
  record(entry, status, note) {
    if (!this.db.db.isOpen) return
    note = clean(scrub(note), 160)
    const dy = entry.site === 'douyin'
    this.db.set(dy ? 'douyinComment:last' : 'biliComment:last', { ts: Date.now(), watch: entry.id, title: dy ? publicText(entry.title) : entry.title, status, note })
    this.db.log(dy ? '抖音评论' : 'B 站评论', note, status === 'failed' || status === 'unknown')
    return { status, note }
  }
  async watchAndComment(reader, ctx, signal) {
    if (this.pending || !this.eligible({ site: ctx.site, source: ctx.source })) return { fallback: true }
    const job = this.pursueOneStep(reader, ctx, signal)
    this.pendingSite = ctx.site
    this.pending = job
    try {
      return await job
    } catch (error) {
      if (ctx.site === 'douyin') {
        const note = '本轮抖音评论未完成，已停止'
        if (ctx.getSaved?.()) return { entry: ctx.getSaved(), comment: this.record(ctx.getSaved(), 'skipped', note) }
        if (!signal.aborted) return { fallback: true, skipNote: note }
      }
      if (ctx.getSaved?.()) {
        if (!signal.aborted && this.fish.alive) {
          const status = this.record(
            ctx.getSaved(),
            'skipped',
            error?.code?.startsWith('ERR_SQLITE') ? '评论记录不可用，已停止本轮' : error.message || '本次评论未完成',
          )
          return { entry: ctx.getSaved(), comment: status }
        }
        return { entry: ctx.getSaved() }
      }
      if (!signal.aborted && this.fish.alive) {
        return { fallback: true, skipNote: error?.message || '本次评论未完成' }
      }
      throw error
    } finally {
      if (this.pending === job) this.pending = this.pendingSite = undefined
    }
  }
  async pursueOneStep(reader, ctx, signal) {
    const { fish, db } = this
    const c = db.config
    const dy = ctx.site === 'douyin'
    const ensureActive = () => {
      signal.throwIfAborted()
      check(fish.alive && db.config === c && c.reply && !quiet(c) && (dy ? c.douyinComment && !db.get('douyinComment:paused') : c.biliComment), '漫游设置已更改，已取消评论')
    }
    ensureActive()
    const hasMaterial = !!(ctx.vision?.seen || ctx.images?.length || ctx.data?.subtitle?.trim())
    if (!hasMaterial) return { fallback: true, skipNote: '没有可靠画面或字幕，已跳过评论' }

    let info
    if (dy) {
      try {
        info = await douyinDiscussion(reader, ctx.link, signal)
      } catch {
        signal.throwIfAborted()
        const note = '抖音登录、验证或页面状态异常，请人工核对后解除熔断'
        pauseDouyin(db, note)
        return { fallback: true, skipNote: note }
      }
      if (!info) return { fallback: true, skipNote: '无法确认视频编号，跳过评论' }
      ctx.meta.comments = [...info.targets.values()].map(x => x.text)
    } else info = await discussion(reader, { url: ctx.link }, signal)
    ensureActive()
    if (recorded(db, info.mid, info.bvid, ctx.site)) return { fallback: true, skipNote: '这条视频已经评论过或在等待确认' }

    const videoCtx = {
      title: ctx.meta.title,
      author: ctx.meta.author,
      desc: ctx.meta.desc,
      duration: ctx.meta.duration,
      vision: ctx.vision?.text,
      localInfo: ctx.data.info,
      subtitle: ctx.data.subtitle,
      times: ctx.data.times,
      cropTimes: ctx.data.cropTimes,
    }
    const visualImages = ctx.vision ? [] : ctx.images || []
    const { base, room, notes, speech } = await commentRequest(fish, videoCtx, info, signal, visualImages)
    const revisions = []
    let choice,
      request,
      locked,
      entry,
      repairingReply = false,
      repaired = false,
      repairReason = '',
      repairRaw = '',
      blocked = '',
      blockedHit

    while (true) {
      ensureActive()
      const useTextBase = revisions.length > 0 ? { ...base, images: [] } : { ...base }
      const payload = revisions.length ? { ...useTextBase, ...rewriteRequest(useTextBase, revisions) } : useTextBase
      if (locked) {
        payload.system +=
          '\n本轮只改写评论正文，必须保持原行动：' +
          (locked === 'video' ? '【视频评论】' : '【回复评论】' + locked) +
          '，不能改回别的楼层或视频；也可只输出【跳过】。'
      }
      if (repairReason) {
        payload.input =
          payload.input +
          '\n\n=== 上一次输出未通过格式校验 ===\n失败原因：' +
          repairReason +
          '\n上一次输出：\n' +
          clean(repairRaw, 600) +
          '\n请严格按格式重写：先写【印象】，再三选一输出【视频评论】、【回复评论】候选编号（如 C1、C1-2，不得编造）或【跳过】。不要输出 JSON 或额外说明。'
      }
      if (repairingReply) payload.system += '\n原行动是回复，只允许回复有效候选或跳过，绝不可改发视频评论。'
      if (dy) {
        payload.system = publicText(payload.system)
        payload.input = publicText(payload.input)
      }
      request = undefined
      const result = await fish.model.ask({
        ...payload,
        kind: dy ? '抖音评论' : 'B 站评论',
        meter: {
          round: ctx.round,
          cause: repairReason ? '评论格式修复' : revisions.length ? '评论改写' : ctx.videoMode + '·看评一体',
          try: revisions.length + 1,
        },
        room,
        signal,
        capture: (x) => {
          request = x
        },
      })
      ensureActive()
      check(result.finish === 'stop', '评论生成未结束，已取消发布')
      request ??= { ...payload, route: result.model }
      try {
        choice = (dy ? parseDouyinComment : parseComment)(result.text, info.targets)
        check(!repairingReply || choice.skip || choice.target, '修复回复时不能改为一级评论')
      } catch (err) {
        const conflicting = (result.text.match(/【(?:视频评论|回复评论|目标|评论)[^】]*】/g) || []).length > 1
        if (!conflicting && !repaired && !revisions.length) {
          repairingReply = /【回复评论/.test(result.text)
          repaired = true
          repairReason = err?.message || '评论格式不完整'
          repairRaw = dy ? '原输出已省略，重新按标签作答。' : result.text || ''
          continue
        }
        throw err
      }
      repairReason = ''
      repairRaw = ''
      if (!entry) {
        const summary = choice.summary || clean(choice.text || ctx.meta.title, 180)
        entry = ctx.saveWatch(summary, ctx.vision?.seen || result.seen, true)
        base.input = withImpression(base.input, summary)
      }
      if (choice.skip) {
        return { entry, comment: this.record(entry, 'skipped', '看过视频和评论区，决定不发言') }
      }
      locked ??= choice.ref
      check(locked === choice.ref, '改写时变更了回复对象，取消发布')
      const hit = fish.speech.checkExpressions([choice.text])
      if (!hit) break
      if (revisions.length >= MAX_REWRITES) {
        blocked = '五次改写后仍命中反例，未发布'
        blockedHit = hit.matches
        break
      }
      recordRewrite(fish.speech, revisions, [choice.text], hit)
    }

    check(
      db.one('SELECT 1 FROM watches WHERE id=? AND site=? AND url=?', entry.id, ctx.site, entry.url),
      '观看记录已移除',
    )
    const history = { returns: classroomReturns(revisions), blockedHit }
    if (!blocked) {
      const repeat =
        [...info.targets.values()].some(
          (t) => normal(t.full) === normal(choice.text) || normal(t.text) === normal(choice.text),
        ) ||
        recentBodies(db, ctx.site, info.mid)
          .some((x) => normal(x.body) === normal(choice.text))
      if (repeat) blocked = '与热评或近期发表的评论重复，已跳过'
    }
    if (!blocked && !dy) await verifyTarget(reader, info, choice.target, signal)
    ensureActive()
    if (!blocked && fish.speech.checkExpressions([choice.text])) blocked = '说话卡刚刚更新，已暂停发布'
    const replaySnapshot = {
      ...(dy ? { system: request.system || base.system, limit: request.limit || base.limit, route: request.route } : request),
      input: withImpression(request.input || base.input, entry.summary),
      images: [],
      room,
    }
    const ledgerEntry = dy ? { ...entry, title: publicText(entry.title), author: publicText(entry.author) } : entry
    const id = reserve(db, ledgerEntry, info, choice, replaySnapshot, history, blocked)
    if (!id) return { entry, comment: this.record(entry, 'skipped', '今日评论额度已用完，或该视频已处理') }
    if (blocked) return { entry, comment: this.record(entry, 'blocked', blocked) }
    // The reservation is durable. Dispatch exactly once, including on timeout.
    let result
    try {
      result = dy ? await postDouyin(reader, info, choice, ensureActive) : await reader.eval(
        biliPage,
        ['post', { ...destination(info, choice.target), text: choice.text }],
        11000,
      )
    } catch {}
    if (dy && result?.code !== 0) {
      const note = result?.note || '抖音未确认发布或页面状态变化，请人工核对。已熔断，不自动重发'
      try {
        receipt(db, id, 'unknown', note, '', ctx.site)
      } catch (err) {
        pauseDouyin(db, note)
        throw err
      }
      return { entry, comment: this.record(entry, 'unknown', note) }
    }
    const own = biliNumber(result?.rpid)
    if (result?.error || (Number.isInteger(result?.code) && result.code !== 0)) {
      const note = result.error || commentError(result.code)
      receipt(db, id, 'failed', note)
      return { entry, comment: this.record(entry, 'failed', note) }
    }
    if (result?.code !== 0) {
      const note = '没有收到明确回执，请到 B 站核对。已保留额度，不自动重发'
      receipt(db, id, 'unknown', note)
      return { entry, comment: this.record(entry, 'unknown', note) }
    }
    receipt(db, id, 'sent', dy || own ? '' : 'B 站已确认发布，未返回评论编号，可从视频页查看', own, ctx.site)
    if (fish.alive && !signal.aborted) {
      try {
        fish.speech.onReplied(room, [choice.text], speech)
        if (c.learn) markRecall(db, notes)
      } catch {
        db.log('课堂', '评论已发布，本次使用记录未能同步')
      }
    }
    return {
      entry,
      comment: this.record(
        entry,
        'sent',
        choice.target
          ? choice.target.level === 2
            ? '已回复楼中楼（三级回复）'
            : '已回复热评（二级楼中楼）'
          : '已发表一级评论',
      ),
    }
  }
}
