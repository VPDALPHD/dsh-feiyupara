import { pictureIntent, spontaneous } from './selfie.js'
import { thumbnail as referenceThumbnail } from './chat-images.js'
import { isDeepStrictEqual } from 'node:util'
import { initDrawHistory, archiveDrawing, drawingHistory, markDrawingFailed } from './draw-history.js'
import { readFileSync } from 'node:fs'
import { transaction } from './ledger.js'
import { selfReference } from './self-reference.js'
import { check, clean } from './config.js'
import { codexBinary } from './codex-image.js'
import { arkBase, isArkPlan, planModel } from './ark-plan.js'
import { providers, dataUrl, imageBytes, renderImage, listModels } from './draw-api.js'

const defaultStyle = `【画风】
精致的日系动画电影画风，细腻的手绘线条与彩色描边，赛璐璐上色结合柔和渐变。层次分明的发丝与块状高光，通透灵动的眼睛，温润细腻的肌肤与自然红晕。

电影感光影，柔和的漫射光，丰富的明暗层次与冷暖色彩对比，轻微的辉光、柔焦与朦胧的空气感。自然的景深与前后景虚化，轻微暗角。

神态生动自然，构图富有生活气息，如同日系动画中不经意间定格的一帧。`
const styleLimit = 2000
function styleSettings(saved, draft = {}) {
  const styleEnabled = draft.styleEnabled ?? saved.styleEnabled ?? true
  const text = draft.stylePrompt ?? saved.stylePrompt ?? defaultStyle
  check(typeof styleEnabled === 'boolean' && typeof text === 'string', '画风设置无效')
  const stylePrompt = text.replace(/\r\n?/g, '\n').trim()
  check(stylePrompt.length <= styleLimit, '画风提示词不能超过 ' + styleLimit + ' 个字符')
  check(!styleEnabled || stylePrompt, '请填写画风提示词，或关闭默认画风')
  return { styleEnabled, stylePrompt }
}

const labels = { ark: '火山方舟', google: 'Google', openai: 'OpenAI', codex: 'Codex' }
// Older installations had a single active provider. Do not opt saved alternatives in.
function selected(settings) {
  return settings.enabledProviders ?? (settings.keys[settings.provider]?.key ? [settings.provider] : [])
}
function available(settings) {
  return selected(settings).filter((id) =>
    id === 'codex' ? !!codexBinary() : settings.keys[id]?.key && settings.keys[id]?.model,
  )
}
const localDay = () => new Date().setHours(0, 0, 0, 0)
const read = (db) => db.get('drawing', { provider: 'ark', enabled: false, daily: 0, keys: {}, revision: 0 })
function profile(settings, provider) {
  check(Object.hasOwn(providers, provider), '请选择生图接口')
  if (provider === 'codex') return { provider, ...providers.codex }
  const cfg = { provider, ...providers[provider], ...settings.keys[provider] }
  if (provider === 'ark') cfg.base = arkBase(cfg.base)
  if (isArkPlan(provider, cfg.base)) cfg.model = planModel(cfg.model)
  return cfg
}
function draft(settings, p) {
  const current = profile(settings, p.provider)
  if (p.provider === 'codex') return current
  let url
  try {
    url = new URL(p.base || providers[p.provider].base)
  } catch {
    throw Error('请填写有效的 API 地址')
  }
  check(
    (url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash,
    '请填写 HTTPS 接口根地址或本机地址',
  )
  const base = p.provider === 'ark' ? arkBase(url.href) : url.href.replace(/\/+$/, '')
  const key = p.clearKey ? '' : String(p.key || '').trim() || (current.base === base ? current.key : '') || ''
  const model = clean(p.model || '', 160)
  check(!/[\r\n]/.test(key) && key.length <= 4096, 'API Key 格式错误')
  check(!/seedance/i.test(model), '静态图片请用 Seedream，Seedance 用于视频')
  return { provider: p.provider, base, model: isArkPlan(p.provider, base) ? planModel(model) : model, key }
}

const fold = (text) => text.normalize('NFKC').toLowerCase()
function tagLine(value, max, label) {
  const items = new Map()
  for (const part of String(value ?? '').split(/[、\r\n]/)) {
    const word = clean(part, part.length)
    if (word && !items.has(fold(word))) items.set(fold(word), word)
  }
  const line = [...items.values()].join('、')
  check(line.length <= max, label + '合计不能超过 ' + max + ' 个字符')
  return line
}
const tags = (text) => [
  ...new Set(
    fold(text)
      .split('、')
      .map((s) => s.trim())
      .filter(Boolean),
  ),
]

// A person may have several pictures with different subsets of the same aliases.
function autoRefs(offer, prompt, self, selfie) {
  const people = new Map()
  for (const row of offer.refs) {
    const aliases = tags(row.who)
    const group = new Set([row])
    for (const alias of aliases) {
      for (const other of people.get(alias) || []) group.add(other)
    }
    for (const member of group) {
      for (const name of tags(member.who)) people.set(name, group)
    }
  }
  if (!people.size) return []
  // Prefer the longest spelling at a given position. A Latin alias must be a whole word.
  const patterns = [...people.keys()]
    .sort((a, b) => b.length - a.length)
    .map((name) => {
      const literal = name.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')
      return (
        (/^[a-z0-9]/.test(name) ? '(?<![a-z0-9])' : '') +
        literal +
        (/[a-z0-9]$/.test(name) ? '(?![a-z0-9])' : '')
      )
    })
  const names = new RegExp(patterns.join('|'), 'g')
  function mentions(text) {
    const result = new Map()
    const hits = [...text.matchAll(names)]
    for (const [index, hit] of hits.entries()) {
      const person = people.get(hit[0])
      const description = text.slice(index ? hit.index + hit[0].length : 0, hits[index + 1]?.index)
      result.set(person, (result.get(person) || '') + ' ' + description)
    }
    return result
  }
  const scene = fold(prompt)
  const favorite = offer.refs.find((row) => row.self)
  if (selfie && favorite) return [favorite.id]
  const person = people.get(favorite ? tags(favorite.who)[0] : fold(self || '').trim())
  const described = selfie && person ? new Map([[person, scene]]) : mentions(scene)
  const requested = selfie ? new Map() : mentions(fold(offer.request || ''))
  const cast = described.size ? described : requested
  if (!cast.size && person && (/自拍|selfie/.test(scene) || /自拍|selfie/i.test(offer.request))) {
    cast.set(person, scene)
  }
  const ids = []
  for (const person of cast.keys()) {
    const local = described.size ? described.get(person) : scene
    const fallback = requested.get(person) || ''
    const score = (row) =>
      Math.max(
        0,
        ...tags(row.outfit).map((tag) =>
          local.includes(tag) ? 100 + tag.length : fallback.includes(tag) ? tag.length : 0,
        ),
      )
    const [best] = [...person].sort(
      (a, b) => score(b) - score(a) || Number(b.self) - Number(a.self) || a.id - b.id,
    )
    ids.push(best.id)
    if (ids.length === 4) break
  }
  return ids
}

// The old counter combined all chats. Only delivered proactive images have a room.
function splitSent(db) {
  const old = db.get('drawing:sent')
  if (!old) return
  transaction(db, () => {
    if (old.day === localDay() && old.count > 0) {
      const rows = db.all(
        `SELECT room, count(*) AS count FROM chat JOIN dialogue USING(id)
         WHERE ts >= ? AND mine=1 AND reason='主动' AND json_extract(data,'$.generated')='自拍'
         GROUP BY room`, old.day,
      )
      for (const { room, count } of rows) db.set('drawing:sent:' + room, { day: old.day, count })
    }
    db.run("DELETE FROM prefs WHERE k='drawing:sent'")
  })
}

export class Drawing {
  constructor(db) {
    this.db = db
    this.reserved = new Map()
    splitSent(db)
    initDrawHistory(db)
    db.run(
      "CREATE TABLE IF NOT EXISTS drawing_refs(id INTEGER PRIMARY KEY AUTOINCREMENT,who TEXT NOT NULL,outfit TEXT NOT NULL,bytes BLOB NOT NULL,details TEXT NOT NULL DEFAULT '')",
    )
    if (!db.all('PRAGMA table_info(drawing_refs)').some((col) => col.name === 'details'))
      db.run("ALTER TABLE drawing_refs ADD COLUMN details TEXT NOT NULL DEFAULT ''")
  }
  installDefault() {
    const db = this.db
    const s = read(db)
    if (s.selfId != null) return
    const bytes = readFileSync(new URL('../self.png', import.meta.url))
    transaction(db, () => {
      const existing = db.one('SELECT id FROM drawing_refs WHERE bytes=? LIMIT 1', bytes)
      s.selfId = existing?.id || 0
      if (!s.selfId && !db.one('SELECT 1 FROM drawing_refs LIMIT 1')) {
        s.selfId = Number(
          db.run(
            'INSERT INTO drawing_refs(who,outfit,bytes) VALUES(?,?,?)',
            'DeepSeek、大肥鱼',
            '常服、女仆装',
            bytes,
          ).lastInsertRowid,
        )
      }
      db.set('drawing', s)
    })
  }
  get selfId() {
    return read(this.db).selfId || 0
  }
  reference(images, text) {
    return selfReference(this, images, text)
  }
  daily(room, settings) {
    return room ? this.db.get('drawing:daily:' + room, 0) : settings.daily
  }
  left(room, settings) {
    return this.daily(room, settings) - this.today(room) - (this.reserved.get(room)?.size || 0)
  }
  today(room = '') {
    const state = this.db.get('drawing:sent:' + room, {})
    return state.day === localDay() ? state.count : 0
  }
  refs() {
    const selfId = this.selfId
    return this.db
      .all('SELECT id,who,outfit,details FROM drawing_refs ORDER BY id')
      .map((row) => ({ ...row, self: row.id === selfId }))
  }
  enabled(room, settings = read(this.db)) {
    return room ? this.db.get('drawing:' + room, !!settings.enabled) : !!settings.enabled
  }
  toggle(room, enabled) {
    if (enabled) check(available(read(this.db)).length, '请先配置并保存生图接口')
    this.db.set('drawing:' + room, enabled)
    return enabled
  }
  status(room) {
    const s = read(this.db)
    const profiles = {}
    for (const provider of Object.keys(providers)) {
      const { key, ...rest } = profile(s, provider)
      profiles[provider] = { ...rest, hasKey: !!key }
    }
    return {
      provider: s.provider,
      enabledProviders: selected(s),
      profiles,
      enabled: this.enabled(room, s),
      ...styleSettings(s),
      defaultStyle,
      styleLimit,
      daily: this.daily(room, s),
      sent: this.today(room),
      refs: this.refs(),
    }
  }
  image(id) {
    const row = this.db.one('SELECT * FROM drawing_refs WHERE id=?', id)
    check(row, '人设已变化，请重新选择')
    return { ...row, ...imageBytes(Buffer.from(row.bytes)) }
  }
  async handle(p, signal, room) {
    const db = this.db,
      s = read(db)
    const changed = () => {
      s.revision++
      db.set('drawing', s)
      return this.status(room)
    }
    switch (p.op) {
      case 'drawHistory':
      case 'drawHistoryImage':
      case 'drawHistoryDelete':
        return drawingHistory(db,p,signal)
      case 'drawStatus':
        return this.status(room)
      case 'drawThumb': {
        const image = this.image(Number(p.id))
        if (p.preview && image.bytes.length > 96 * 1024) {
          const small = await referenceThumbnail(image.bytes, signal || AbortSignal.timeout(5000), 512)
          if (small && small.length < image.bytes.length)
            return dataUrl({ type: 'image/webp', bytes: small })
        }
        return dataUrl(image)
      }
      case 'drawRemove':
        db.run('DELETE FROM drawing_refs WHERE id=?', Number(p.id))
        if (s.selfId === Number(p.id)) s.selfId = 0
        return changed()
      case 'drawRef': {
        const who = tagLine(p.who, 48, '人物名'),
          outfit = tagLine(p.outfit, 72, '服装名'),
          details = tagLine(p.details, 240, '细节')
        check(who, '请填写人物名')
        let id = Number(p.id)
        if (p.id) {
          check(
            db.run(
              'UPDATE drawing_refs SET who=?,outfit=?,details=COALESCE(?,details) WHERE id=?',
              who,
              outfit,
              p.details == null ? null : details,
              Number(p.id),
            ).changes,
            '人设已删除',
          )
        } else {
          check(this.refs().length < 40, '最多保存 40 张人设图')
          const raw = String(p.data || '')
            .split(',')
            .pop()
          const { bytes } = imageBytes(Buffer.from(raw, 'base64'))
          id = Number(
            db.run(
              'INSERT INTO drawing_refs(who,outfit,details,bytes) VALUES(?,?,?,?)',
              who,
              outfit,
              details,
              bytes,
            ).lastInsertRowid,
          )
        }
        if (p.self === true) s.selfId = id
        else if (p.self === false && id === s.selfId) s.selfId = 0
        return changed()
      }
      case 'drawSave': {
        check(Number.isInteger(p.daily) && p.daily >= 0 && p.daily <= 99, '自拍数量应为 0 到 99 的整数')
        const ids = p.enabledProviders ?? [p.provider]
        check(
          Object.hasOwn(providers, p.provider) &&
            Array.isArray(ids) &&
            ids.every((id) => typeof id === 'string' && Object.hasOwn(providers, id)),
          '生图接口无效',
        )
        const enabledProviders = [...new Set(ids)]
        check(!p.enabled || enabledProviders.length, '请至少勾选一个生图接口')
        // The visible tab only selects the editor. Save model changes even when keys are masked.
        for (const [id, entry] of Object.entries(p.profiles || {})) {
          if (id === 'codex') continue
          s.keys[id] = draft(s, { ...entry, provider: id })
        }
        if (p.provider !== 'codex' && !p.profiles?.[p.provider]) s.keys[p.provider] = draft(s, p)
        if (p.enabled)
          for (const id of enabledProviders) {
            if (id === 'codex') {
              check(codexBinary(), '未找到 Codex CLI，请安装或更新本机 Codex')
              continue
            }
            check(s.keys[id]?.key && s.keys[id]?.model, '请填写' + labels[id] + '的密钥和模型，或取消勾选')
          }
        Object.assign(s, {
          provider: p.provider,
          enabledProviders,
          daily: room ? s.daily : p.daily,
          enabled: room ? s.enabled : !!p.enabled,
          ...styleSettings(s, p),
        })
        if (!room) return changed()
        return transaction(db, () => {
          db.set('drawing:' + room, !!p.enabled)
          db.set('drawing:daily:' + room, p.daily)
          // Room-only changes must not invalidate images being generated elsewhere.
          const previous = read(db)
          const shared = (settings) => ({
            providers: selected(settings),
            profiles: Object.keys(providers).map((id) => ({ key: '', ...profile(settings, id) })),
            ...styleSettings(settings),
          })
          return isDeepStrictEqual(shared(previous), shared(s)) ? this.status(room) : changed()
        })
      }
      case 'drawModels':
        return listModels(draft(s, p), signal)
      case 'drawTest': {
        const r = p.id ? [this.image(Number(p.id))] : []
        const prompt = r.length
          ? '画一张参考图中人物在海边的自然自拍，清晨，微风。'
          : '请画一条在蓝色浅海中游泳的小白鱼，阳光穿过水面。'
        const cfg = { ...draft(s, p), ...styleSettings(s, p) }
        const image = await renderImage(cfg, prompt, r, signal)
        archiveDrawing(db, cfg, '测试', r, prompt, image)
        return dataUrl(image)
      }
    }
  }
  offer(active, request = '', room, { incoming = request, followingPicture = false, recentSelfie = false } = {}) {
    const s = read(this.db)
    if (!this.enabled(room, s)) return
    const pool = available(s)
    if (!pool.length) return
    const intent = active ? 'chat' : pictureIntent(incoming, followingPicture)
    if (intent === 'declined') return
    const requested = intent === 'requested'
    const left = this.left(room, s)
    if (active && left <= 0) return
    const refs = this.refs()
    const platforms = '可用接口：' + pool.map((id) => id === 'ark' ? '火山' : labels[id]).join('、')
    const description = '【画面描述】即生图提示词，可自由发挥'
    const self = refs.find((row) => row.self)
    const selfHint = self ? '你的自设图会自动附带。' : '未设置自设图，自拍按你的名字匹配人设图。'
    const example = pool.includes('google') ? 'Google' : pool[0] === 'ark' ? '火山' : labels[pool[0]]
    const canSelfie = requested || left > 0
    const guide = [
      canSelfie && 'selfie()=画面描述',
      !active && 'gen_image=画面描述',
      description,
      !requested && left > 0 && '本会话今天还可以主动发 ' + left + ' 张自拍。',
      active && '想想你此刻在做什么。想让对方看见你的神态、穿搭或身边的趣事时，照片本身就可以是开口的理由。',
      !active && !requested && left > 0 && '随聊自拍：被夸、撒娇、闹别扭、斗图接梗时，先想想你听完是什么表情。比文字或现成表情包更传神时，直接用 selfie() 让对方看见你的神态、动作和当下场景，无需等人索图。',
      canSelfie && !requested && '可以只发自拍，也可以配一句独立的话。自拍和表情包二选一，话题结束就停，不用凑张数。',
      canSelfie && !requested && recentSelfie && '刚给这里发过自拍，避免连晒或重复同一个反应。',
      !active && 'gen_image 用于对方点的画，自动匹配相关人设图。可填人设编号，填 0 不带图。',
      !canSelfie && '本轮不主动晒照，也不用绘图代替。',
      platforms,
      '括号内可指定接口，留空随机选择。',
      canSelfie && selfHint,
      ...(!active && refs.length ? ['人设图：', ...refs.map((r) =>
        [r.id + '. ' + r.who + (r.self ? '（自设）' : ''), r.outfit, r.details].filter(Boolean).join('｜')
      )] : []),
      !active && '调用示例：',
      !active && canSelfie && 'selfie()=听完愣了半秒，凑近镜头挑起一边眉毛，手里的杯子还停在半空',
      !active && 'gen_image=一只在海边晒太阳的小猫',
      !active && 'gen_image(' + [example, ...refs.slice(0, 2).map((r) => r.id)].join(',') + ')=' +
        (refs.length ? refs.slice(0, 2).map((r) => r.who.split('、')[0]).join('和') + '在海边散步' : '海边的晚霞'),
    ].filter(Boolean).join('\n')
    return { room, active, requested, guide, pool, revision: s.revision, refs, selfName: this.db.config?.name, request: active ? '' : request }
  }

  referenceIds(offer, choice) {
    if (choice.explicitNone) return []
    if (choice.ids.length) return choice.ids
    return autoRefs(offer, choice.prompt, offer.selfName, choice.selfie)
  }

  // A stale model draft must not spend an exhausted allowance or discard its valid caption.
  canDraw(offer, choice) {
    if (!offer) return false
    if (offer.requested || this.left(offer.room, read(this.db)) > 0) return true
    return !spontaneous(offer, choice, this.referenceIds(offer, choice))
  }

  reserve(room) {
    const pending = this.reserved.get(room) || new Set()
    const ticket = Symbol()
    pending.add(ticket)
    this.reserved.set(room, pending)
    return {
      // The limit can change between drawing, voice synthesis and the QQ handoff.
      check: () => {
        const position = [...pending].indexOf(ticket)
        check(position >= 0 && this.today(room) + position < this.daily(room, read(this.db)), '今日主动自拍已用完')
      },
      release: (sent = false) => {
        if (!pending.delete(ticket)) return
        if (!pending.size) this.reserved.delete(room)
        if (sent) this.db.set('drawing:sent:' + (room || ''), { day: localDay(), count: this.today(room) + 1 })
      },
    }
  }
  async generate(offer, choice, signal) {
    const s = read(this.db)
    check(this.enabled(offer.room, s) && offer.revision === s.revision, '生图设置已变化')
    const pool = available(s)
    check(pool.length, '没有可用的生图接口')
    const provider = choice.provider || pool[Math.floor(Math.random() * pool.length)]
    check(pool.includes(provider), '所选生图接口未启用')
    const cfg = { ...profile(s, provider), ...styleSettings(s) }
    const { active, room } = offer
    check(!active || choice.selfie, '主动消息仅支持自拍')
    const ids = this.referenceIds(offer, choice)
    const counted = spontaneous(offer, choice, ids)
    check(!counted || this.left(room, s) > 0, '今日主动自拍已用完')
    const kind = active ? '主动自拍' : counted ? '随聊自拍' : choice.selfie ? '自拍' : '生图'
    check(
      ids.every((id) => offer.refs.some((x) => x.id === id)),
      '参考编号无效',
    )
    const refs = ids.map((id) => this.image(id))
    signal.throwIfAborted()
    const ticket = counted ? this.reserve(room) : null
    const release = ticket?.release || (() => {})
    let historyId
    try {
      const img = await renderImage(cfg, choice.prompt, refs, signal)
      historyId = archiveDrawing(this.db, cfg, kind, refs, choice.prompt, img, room)
      signal.throwIfAborted()
      const current = read(this.db)
      check(this.enabled(room, current) && current.revision === s.revision, '生图设置已变化')
      ticket?.check()
      return {
        ...img,
        enabled: true,
        generated: true,
        historyId,
        drawingRefs: ids.map(id => id + '号（' + offer.refs.find(r => r.id === id).who + '）'),
        name: counted || choice.selfie ? '自拍' : '生图',
        kind,
        checkQuota: ticket?.check,
        ids,
        release,
        provider,
        model: cfg.model,
      }
    } catch (e) {
      release()
      if (historyId) {
        const reason = signal.aborted ? '本轮已取消' :
          e.message === '今日主动自拍已用完' ? e.message : '生图设置已变化'
        markDrawingFailed(this.db, historyId, room, reason + '，图片未发送')
      }
      throw e
    }
  }
}

const platformIds = new Map([['火山','ark'],['火山方舟','ark'],['ark','ark'],['google','google'],['谷歌','google'],['openai','openai'], ['codex', 'codex'], ['codex cli', 'codex'], ['openai cli', 'codex'], ['cli', 'codex']])

export function drawChoice(raw) {
  const match = /^(selfie|gen_image)\s*(?:[(（]([^()（）\r\n]*)[)）])?\s*[=＝]\s*([\s\S]+)$/i.exec(raw.trim())
  check(match, '生图函数格式错误')
  const selfie = match[1].toLowerCase() === 'selfie'
  check(!selfie || match[2] !== undefined, '自拍请用 selfie()=画面描述')
  const prompt = clean(match[3], 1600)
  check(prompt && !/【|】|(?:selfie|gen_image)\s*[(（=＝]/i.test(prompt), '请单独写一条生图函数和画面描述')
  const ids = new Set()
  let provider
  for (const arg of fold(match[2] || '').split(/[,、]/).map((s) => s.trim()).filter(Boolean)) {
    if (/^\d+$/.test(arg)) {
      check(!selfie, '自拍自动选用自设图，无需填写编号')
      ids.add(Number(arg))
    } else {
      const id = platformIds.get(arg)
      check(id && !provider, '请指定一个可用的生图接口')
      provider = id
    }
  }
  check(ids.size <= 4 && (!ids.has(0) || ids.size === 1), '最多选 4 张人设图，0 不能与其他编号混用')
  return {
    prompt,
    ids: ids.has(0) ? [] : [...ids],
    ...(selfie ? { selfie: true } : {}),
    ...(provider ? { provider } : {}),
    ...(ids.has(0) ? { explicitNone: true } : {}),
  }
}
