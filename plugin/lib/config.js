import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Group limits and idle duration are fixed across rooms.
const fixedSession = { sessionMaxTokens: 30_000, sessionMaxTurns: 30, sessionIdleMinutes: 60 }

export const defaults = {
  connection: 'reverse',
  port: 3177,
  path: '/onebot/v11/ws',
  address: 'ws://127.0.0.1:3001/',
  token: '',
  enabled: false,
  reply: false,
  bot: '',
  owner: '',
  ownerPaused: false,
  friends: [],
  groups: [],
  sharedGroups: [],
  blocked: [],
  active: [],
  modes: {},
  model: '',
  effort: '',
  wakeEnabled: true,
  wakeKind: 'dsh',
  wakeRoute: '',
  wakeBase: '',
  wakeKey: '',
  wakeModel: '',
  wakeEffort: '',
  webSearch: true,
  webSearchProvider: 'auto',
  workEnabled: true,
  workModel: '',
  workspace: '',
  name: '',
  aliases: [],
  persona: '',
  syncMainPersona: false,
  mode: 'follow',
  listenChance: 100,
  interestWords: [],
  probability: 6,
  followSec: 75,
  mergeMs: 2000,
  replyCheck: true,
  context: 25,
  idle: 90,
  persistentSession: true,
  ...fixedSession,
  sessionCarryover: 15,
  sessionPrivateMaxTokens: 40_000,
  sessionPrivateMaxTurns: 40,
  sessionPrivateCarryover: 20,
  maxChars: 360,
  perMinute: 6,
  perHour: 55,
  proactive: false,
  quietStart: 23,
  quietEnd: 8,
  napEnabled: false,
  napStart: 750,
  napEnd: 810,
  gap: 180,
  daily: 2,
  memory: true,
  dream: true,
  learn: true,
  memoryVector: 'local',
  slang: true,
  slangLearn: true,
  chatVision: false,
  recall: 1,
  agentLimit: 3,
  retention: 30,
  stickers: true,
  chance: 60,
  collect: false,
  images: true,
  video: true,
  videoVision: false,
  nativeVideo: false,
  animation: true,
  roamB: false,
  biliComment: false,
  roamD: false,
  douyinComment: false,
  douyinCommentLimit: 5,
  keywords: [],
  avoid: [],
  period: 90,
  budget: 5,
  share: '',
  shareLimit: 1,
  videoMemory: false,
  dyKeywords: [],
  dyAvoid: [],
  dyPeriod: 90,
  dyBudget: 5,
  dyShare: '',
  dyShareLimit: 1,
  dyVideoMemory: false,
  dyStart: 9,
  dyEnd: 22,
  roamTotal: 0,
  shareTotal: 0,
  start: 9,
  end: 22,
}
export const qq = (x) => /^[1-9]\d{3,14}$/.test(String(x)) && Number.isSafeInteger(Number(x))
export function check(ok, why) {
  if (!ok) throw new Error(why)
}
export function replyPromptLimit(c, isGroup) {
  return isGroup ? Math.round(c.maxChars * 0.6) : c.maxChars
}

export function replyLengthHint(c, isGroup) {
  const limit = replyPromptLimit(c, isGroup)
  return isGroup ? `闲聊长短自己把握，确需展开时也不超${limit}字` : `不超${limit}字`
}

export function clean(s, n = 150) {
  return String(s ?? '')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ' ')
    .trim()
    .slice(0, n)
}
export function array(x) {
  return [
    ...new Set(
      (Array.isArray(x) ? x : String(x || '').split(/[,，\s;；]+/)).map((x) => clean(x, 60)).filter(Boolean),
    ),
  ]
}
export function roamKeywords(value) {
  const list = Array.isArray(value) ? value : [value]
  return array(list.flatMap(item => String(item || '').split(/[,，、;；\s]+/)))
}
export function publicConfig(c) {
  const { token, wakeKey, ...rest } = c
  return { ...rest, hasToken: !!token, hasWakeKey: !!wakeKey }
}
export const sessionLimitRanges = { maxTurns: [3, 200], maxTokens: [20000, 1000000] }
const limits = {
  port: [1024, 65535],
  listenChance: [0, 100],
  probability: [0, 100],
  followSec: [0, 300],
  mergeMs: [0, 8000],
  context: [2, 80],
  idle: [5, 1440],
  sessionCarryover: [2, 80],
  sessionPrivateMaxTokens: sessionLimitRanges.maxTokens,
  sessionPrivateMaxTurns: sessionLimitRanges.maxTurns,
  sessionPrivateCarryover: [2, 80],
  maxChars: [30, 1500],
  perMinute: [1, 40],
  perHour: [1, 600],
  quietStart: [0, 23],
  quietEnd: [0, 23],
  napStart: [0, 1439],
  napEnd: [0, 1439],
  gap: [15, 1440],
  daily: [1, 12],
  recall: [1, 15],
  agentLimit: [1, 99],
  retention: [1, 365],
  chance: [0, 100],
  period: [5, 1440],
  dyPeriod: [5, 1440],
  dyBudget: [1, 50],
  dyShareLimit: [1, 8],
  dyStart: [0, 23],
  dyEnd: [0, 23],
  roamTotal: [0, 100],
  shareTotal: [0, 16],
  budget: [1, 50],
  douyinCommentLimit: [1, 30],
  shareLimit: [1, 8],
  start: [0, 23],
  end: [0, 23],
}
const roamFields = ['keywords','avoid','period','budget','share','shareLimit','videoMemory','start','end']
const dyKey = key => 'dy' + key[0].toUpperCase() + key.slice(1)

export function loadSettings(old = {}) {
  const c = { ...defaults, ...old, ...fixedSession }
  // Older profiles persisted their defaults. Leave explicit per-DM limits intact.
  if (old.sessionPrivateMaxTokens === 400_000 &&
      (old.sessionMaxTokens !== fixedSession.sessionMaxTokens || Object.hasOwn(old, 'sessionIdleMinTokens')))
    c.sessionPrivateMaxTokens = defaults.sessionPrivateMaxTokens
  delete c.sessionIdleMinTokens
  if (!Object.hasOwn(old, 'dyBudget')) {
    for (const k of roamFields) {
      if (!Object.hasOwn(old, dyKey(k))) c[dyKey(k)] = Array.isArray(c[k]) ? [...c[k]] : c[k]
    }
    if (Object.hasOwn(old, 'budget')) c.roamTotal = old.roamTotal ?? c.budget
    if (Object.hasOwn(old, 'shareLimit')) c.shareTotal = old.shareTotal ?? c.shareLimit
  }
  return c
}

export function roamSettings(c, site) {
  if (site !== 'douyin') return c
  return Object.fromEntries(roamFields.map(k => [k, c[dyKey(k)] ?? c[k]]))
}

export function canShareWatch(db, site) {
  const settings = roamSettings(db.config, site)
  const counts = db.one("SELECT count(*) total, count(CASE WHEN site=? THEN 1 END) n FROM watches WHERE shared<>'' AND sharedAt>=?",site, dayStart())
  return counts.n < settings.shareLimit && (!db.config.shareTotal || counts.total < db.config.shareTotal)
}

export function configure(old, input) {
  const c = loadSettings(old)
  for (const [k, def] of Object.entries(defaults)) {
    if (!Object.hasOwn(input, k) || Object.hasOwn(fixedSession, k)) continue
    let v = input[k]
    if (typeof def === 'boolean') {
      check(typeof v === 'boolean', '开关值无效')
      c[k] = v
    } else if (typeof def === 'number') {
      const [min, max] = limits[k]
      check(v !== '' && Number.isInteger(+v) && +v >= min && +v <= max, k + ' 取值应在 ' + min + ' ～ ' + max)
      c[k] = +v
    } else if (Array.isArray(def)) {
      c[k] = (k === 'keywords' || k === 'dyKeywords') ? roamKeywords(v) : array(v)
      check(c[k].length <= 500, '列表最多 500 项')
      if (['friends', 'groups', 'blocked', 'sharedGroups'].includes(k))
        check(c[k].every(qq), '请检查 QQ 号或群号')
    } else if (k === 'modes') {
      check(
        v &&
          Object.entries(v).every(([id, m]) => qq(id) && ['mute', 'direct', 'follow', 'social'].includes(m)),
        '群模式无效',
      )
      c[k] = { ...v }
    } else {
      const len =
        k === 'persona'
          ? 5000
          : k === 'wakeKey'
            ? 4096
            : k === 'wakeBase'
              ? 600
              : k === 'token'
                ? 512
                : k === 'name'
                  ? 20
                  : 300
      check(typeof v === 'string' && v.length <= len, k + ' 太长或格式错误')
      c[k] = clean(v, len)
    }
  }
  check(['off', 'local', 'shared'].includes(c.memoryVector), '请选择记忆向量来源')
  check(['dsh', 'api'].includes(c.wakeKind), '请选择预判服务')
  check(['', 'follow', 'off', 'low', 'medium', 'high', 'max'].includes(c.wakeEffort), '请选择有效的预判思考强度')
  check(['auto', 'deepseek', 'bing'].includes(c.webSearchProvider), '请选择有效的联网搜索引擎')
  for (const k of ['model', 'wakeRoute', 'workModel'])
    check(!c[k] || /^[^/]+\/.+$/.test(c[k]), '请选择可用的 DSH 模型')
  check(!c.bot || qq(c.bot), '机器人 QQ 号无效')
  check(!c.owner || qq(c.owner), '主人 QQ 号无效')
  check(!c.napEnabled || c.napStart !== c.napEnd, '午睡开始和结束时间不能相同')
  check(!c.reply || (c.name && c.persona), '请先在「陪伴」填写名字和性格并保存，再开启插件')
  check(['direct', 'follow', 'social'].includes(c.mode), '请选择群聊模式')
  check(['reverse', 'forward'].includes(c.connection), '连接模式无效')
  check(/^\/[A-Za-z0-9_./-]*$/.test(c.path) && !c.path.includes('..'), '反向路径应以 / 开头')
  check(/^[\x21-\x7e]*$/.test(c.token), '令牌中不能有中文、空格或换行')
  let url
  try {
    url = new URL(c.address)
  } catch {}
  check(
    url &&
      ['ws:', 'wss:'].includes(url.protocol) &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password,
    '正向地址应为 ws(s)://主机:端口/路径，令牌请单独填写',
  )
  check(
    url.protocol === 'wss:' || ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname),
    '远程连接请使用 wss 加密',
  )
  check(!c.enabled || c.connection !== 'reverse' || c.token, '请先设置反向 WS 令牌')
  check(!c.reply || c.enabled, '请先连接 QQ')
  if (c.owner !== old.owner) c.ownerPaused = false
  check(!c.reply || old.reply || c.owner || c.friends.length || c.groups.length, '请先填写主人或白名单')
  check(!c.bot || c.owner !== c.bot, '主人和机器人需要使用不同的 QQ 号')
  c.blocked = c.blocked.filter((uid) => uid !== c.owner)
  c.active = c.active.filter((t) => allowed(c, t))
  c.modes = Object.fromEntries(Object.entries(c.modes).filter(([k]) => c.groups.includes(k)))
  if (c.share !== 'auto' && !allowed(c, c.share)) c.share = ''
  if (c.dyShare !== 'auto' && !allowed(c, c.dyShare)) c.dyShare = ''
  c.images = true
  delete c.poke
  delete c.quote
  return c
}
export function allowed(c, target) {
  const [kind, id, ...more] = String(target).split(':')
  return (
    !more.length &&
    qq(id) &&
    (kind === 'g'
      ? c.groups.includes(id) && c.modes[id] !== 'mute'
      : kind === 'p' && !c.blocked.includes(id) && (c.owner === id ? !c.ownerPaused : c.friends.includes(id)))
  )
}
export function within(hour, start, end) {
  return start === end ? true : start < end ? hour >= start && hour < end : hour >= start || hour < end
}
export { quiet, awakeHours } from './sleep.js'
export const dayStart = () => new Date().setHours(0, 0, 0, 0)
export function snowConnections() {
  const dir = process.env.SNOWLUMA_CONFIG_DIR
  if (!dir) return []
  const out = []
  try {
    for (const file of readdirSync(dir).filter((f) => /^onebot(?:_\d+)?\.json$/.test(f))) {
      try {
        const cfg = JSON.parse(readFileSync(join(dir, file), 'utf8').replace(/^\uFEFF/, ''))
        for (const row of cfg.networks?.wsClients || []) {
          const u = new URL(row.url)
          if (!['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) || !u.port || row.enabled === false)
            continue
          out.push({
            port: +u.port,
            path: u.pathname,
            token: row.accessToken || u.searchParams.get('access_token') || '',
            bot: file.match(/\d+/)?.[0] || '',
            connection: 'reverse',
          })
        }
      } catch {}
    }
  } catch {}
  return out
}
