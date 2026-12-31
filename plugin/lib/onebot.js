import { reportFailure, reportOutage, recovered } from './errors.js'
import { shareCard } from './share-link.js'
import { txtLabel, txtName } from './qq-txt.js'
import { forwardPart } from './forward-format.js'
import { biliCard } from './bili.js'
import { createServer } from 'node:http'
import { timingSafeEqual, randomUUID } from 'node:crypto'
import WS from './ws.cjs'
import { check, qq, clean } from './config.js'
const { WebSocketServer } = WS
function auth(expected, s) {
  const a = Buffer.from(expected),
    b = Buffer.from(s)
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b)
}
// SnowLuma encodes the signed QQ error as uint32. Never propagate raw wording.
function pttFailure({retcode, wording}) {
  const result = {}
  if (/^-?[1-9]\d{0,3}$/.test(String(retcode))) result.code = 'ONEBOT_' + retcode
  if (typeof wording !== 'string') return result
  const match = /^ptt translate failed: error=(-?\d{1,10})$/.exec(wording)
  if (match && +match[1] >= -2147483648 && +match[1] <= 4294967295)
    result.pttCode = Number(match[1]) | 0
  if (wording === '语音转文字超时（未收到结果推送）') result.pttTimeout = true
  return result
}

export class Bridge {
  constructor(db, receive, reset) {
    this.db = db
    this.receive = receive
    this.reset = reset
    this.pending = new Map()
    this.serial = 0
    this.state = '已停用'
    this.self = ''
    this.nickname = ''
    this.selfCards = new Map()
    this.selfCardPending = new Map()
    this.groupNames = new Map()
    this.groupNamePending = new Map()
    this.selfNickAt = 0
    this.selfNickPending = null
    this.session = 0
    this.last = 0
  }
  rememberSelfCard(room, name, role = '', replaceName = false) {
    if (!room) return
    const cleanName = clean(name, 48)
    const cleanRole = ['owner', 'admin'].includes(role) ? role : ''
    if (!cleanName && !cleanRole && !replaceName) return
    const prev = this.selfCards.get(room) || {}
    const nextName = replaceName ? cleanName : cleanName || prev.name || ''
    const entry = {
      name: nextName,
      role: cleanRole || (role === 'member' ? '' : prev.role || ''),
      until: Date.now() + 15000,
    }
    this.selfCards.set(room, entry)
    if (entry.name || replaceName) this.db?.set?.('selfCard:' + room, entry.name)
    if (entry.role !== undefined) this.db?.set?.('selfRole:' + room, entry.role)
  }
  selfGroupCard(room) {
    return this.selfCards.get(room)?.name || ''
  }
  selfGroupRole(room) {
    return this.selfCards.get(room)?.role || ''
  }
  rememberGroupName(room, name) {
    if (!room) return
    const cleaned = clean(name, 50)
    if (!cleaned) return
    this.groupNames.set(room, { name: cleaned, until: Date.now() + 15000 })
    const parts = String(room).split(':')
    const bot = parts[0] || this.self
    const target = parts.slice(1).join(':')
    if (bot && target) this.db?.setContactName?.(bot, target, cleaned)
  }
  groupName(room) {
    return this.groupNames.get(room)?.name || ''
  }
  async ensureGroupName(groupId, force = false) {
    const bot = this.self,
      gid = String(groupId || '')
    if (!bot || !qq(gid) || this.socket?.readyState !== 1) return ''
    const room = bot + ':g:' + gid
    const cached = this.groupNames.get(room)
    if (!force && cached && cached.until > Date.now()) return cached.name
    if (this.groupNamePending.has(room)) return this.groupNamePending.get(room)
    const task = this.action('get_group_info', {
      group_id: Number(gid),
      no_cache: true,
    })
      .then((info) => {
        if (this.self !== bot || !info) return cached?.name || ''
        recovered(this, 'group')
        const name = clean(info.group_name, 50)
        if (name) this.rememberGroupName(room, name)
        return name || cached?.name || ''
      })
      .catch(error => {
        if (this.self === bot) reportOutage(this, 'group', '连接', '降级 · QQ 群名刷新失败，沿用已有信息', error)
        this.groupNames.set(room, { name: cached?.name || '', until: Date.now() + 15000 })
        return cached?.name || ''
      })
      .finally(() => this.groupNamePending.delete(room))
    this.groupNamePending.set(room, task)
    return task
  }
  async refreshSelfNickname(force = false) {
    const bot = this.self
    if (!bot || this.socket?.readyState !== 1) return this.nickname || ''
    if (!force && this.selfNickAt && Date.now() - this.selfNickAt < 15000) return this.nickname || ''
    if (this.selfNickPending) return this.selfNickPending
    const task = this.action('get_login_info')
      .then((info) => {
        if (this.self !== bot) return this.nickname || ''
        recovered(this, 'nickname')
        const nick = clean(info?.nickname, 80)
        if (nick) {
          this.nickname = nick
          this.db?.set?.('selfNickname:' + bot, nick)
        }
        this.selfNickAt = Date.now()
        return this.nickname || ''
      })
      .catch(error => {
        if (this.self === bot) reportOutage(this, 'nickname', '连接', '降级 · QQ 昵称刷新失败，沿用已有信息', error)
        this.selfNickAt = Date.now()
        return this.nickname || ''
      })
      .finally(() => {
        this.selfNickPending = null
      })
    this.selfNickPending = task
    return task
  }
  async refreshRoomIdentity(room) {
    if (!room || !this.self || this.socket?.readyState !== 1) return
    const target = String(room).split(':').slice(1).join(':')
    const timeout = new Promise((r) => setTimeout(r, 600))
    if (target.startsWith('g:')) {
      const gid = target.slice(2)
      await Promise.race([
        Promise.allSettled([this.ensureGroupName(gid), this.ensureSelfCard(gid)]),
        timeout,
      ])
    } else if (target.startsWith('p:')) {
      await Promise.race([this.refreshSelfNickname().catch(() => {}), timeout])
    }
  }
  async ensureSelfCard(groupId, force = false) {
    const bot = this.self,
      gid = String(groupId || '')
    if (!bot || !qq(gid) || this.socket?.readyState !== 1) return ''
    const room = bot + ':g:' + gid
    const cached = this.selfCards.get(room)
    if (!force && cached && cached.until > Date.now()) return cached.name
    if (this.selfCardPending.has(room)) return this.selfCardPending.get(room)
    const task = this.action('get_group_member_info', {
      group_id: Number(gid),
      user_id: Number(bot),
      no_cache: true,
    })
      .then((info) => {
        if (this.self !== bot || !info) return cached?.name || ''
        recovered(this, 'card')
        const name = clean(info.card || info.nickname, 48)
        const role = ['owner', 'admin'].includes(info.role) ? info.role : 'member'
        this.rememberSelfCard(room, name, role, true)
        return name || this.nickname || ''
      })
      .catch(error => {
        if (this.self === bot) reportOutage(this, 'card', '连接', '降级 · QQ 群名片刷新失败，沿用已有信息', error)
        this.selfCards.set(room, {
          name: cached?.name || '',
          role: cached?.role || '',
          until: Date.now() + 15000,
        })
        return cached?.name || ''
      })
      .finally(() => this.selfCardPending.delete(room))
    this.selfCardPending.set(room, task)
    return task
  }
  status() {
    const online = !!this.self && this.socket?.readyState === 1
    return {
      state: this.state,
      self: this.self,
      last: this.last,
      online,
      nickname: online ? this.nickname : '',
      session: online ? this.session : 0,
    }
  }
  stateTo(s) {
    this.state = s
    this.db.log('连接', s)
  }
  start() {
    this.stop()
    const c = this.db.config,
      id = this.serial
    if (!c.enabled) return
    if (c.connection === 'forward') {
      this.dial(c, id)
      return
    }
    const server = (this.server = createServer((req, res) => {
      res.writeHead(404)
      res.end()
    }))
    const wss = (this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: 18 * 1024 * 1024,
      perMessageDeflate: false,
    }))
    server.on('upgrade', (req, socket, head) => {
      socket.on('error', () => {})
      let u
      try {
        u = new URL(req.url, 'http://localhost')
      } catch {
        return socket.destroy()
      }
      const token =
        req.headers.authorization?.replace(/^(Bearer|Token)\s+/i, '') ||
        u.searchParams.get('access_token') ||
        ''
      if (id !== this.serial || u.pathname !== c.path || req.headers.origin || !auth(c.token, token)) {
        if (id === this.serial && !this.socket && u.pathname === c.path && this.state !== '令牌校验失败')
          this.stateTo('令牌校验失败')
        return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
      }
      const bot = req.headers['x-self-id']
      if (this.socket || (bot && c.bot && c.bot !== bot)) {
        if (!this.socket && this.state !== '账号不符') this.stateTo('账号不符')
        return socket.end('HTTP/1.1 409 Conflict\r\n\r\n')
      }
      wss.handleUpgrade(req, socket, head, (ws) => this.attach(ws, id, bot))
    })
    server.on('error', (e) => {
      if (id === this.serial)
        this.stateTo(e.code === 'EADDRINUSE' ? '端口被占用，请换端口或停掉旧桥接' : '监听失败 ' + e.code)
    })
    server.listen(c.port, '127.0.0.1', () => {
      if (id === this.serial) this.stateTo('等待反向连接')
    })
  }
  dial(c, id, attempt = 0) {
    if (id !== this.serial) return
    if (!attempt) this.stateTo('正在连接')
    try {
      const ws = (this.socket = new WS(c.address, {
        maxPayload: 18 * 1024 * 1024,
        handshakeTimeout: 8000,
        perMessageDeflate: false,
        headers: c.token ? { Authorization: 'Bearer ' + c.token } : {},
      }))
      ws.on('error', () => {})
      ws.once('open', () => this.attach(ws, id))
      ws.once('close', () => {
        if (id === this.serial) {
          if (this.socket === ws) this.socket = null
          if (this.state !== '断线重连中') this.stateTo('断线重连中')
          this.retry = setTimeout(
            () => this.dial(c, id, this.self ? 0 : attempt + 1),
            Math.min(30000, 1500 * 2 ** attempt),
          )
        }
      })
    } catch {
      this.stateTo('正向地址无效')
    }
  }
  attach(ws, id, hint) {
    if (id !== this.serial) {
      ws.terminate()
      return
    }
    this.socket = ws
    this.last = Date.now()
    this.stateTo('正在核对账号')
    ws.on('error', () => {})
    ws.on('pong', () => {
      if (this.socket === ws) this.last = Date.now()
    })
    clearInterval(this.heartbeat)
    this.heartbeat = setInterval(() => {
      if (ws.readyState !== 1 || Date.now() - this.last > 80000) return ws.terminate()
      ws.ping()
    }, 25000)
    ws.once('close', () => {
      if (id !== this.serial || (this.socket && this.socket !== ws)) return
      clearInterval(this.heartbeat)
      if (this.self && this.db.config.connection === 'reverse')
        reportFailure(this.db, '连接', 'QQ 反向连接意外断开，等待重新连接')
      this.drop()
      if (this.db.config.connection === 'reverse' && this.state !== '账号核对失败')
        this.stateTo('等待反向连接')
    })
    ws.on('message', (data) => {
      if (this.socket !== ws) return
      this.last = Date.now()
      let e
      try {
        e = JSON.parse(data.toString())
      } catch (error) {
        reportOutage(this, 'frame', '连接', 'QQ 推送格式错误，已跳过无效数据', error)
        return
      }
      if (!e || typeof e !== 'object') return
      recovered(this, 'frame')
      const job = this.pending.get(e.echo)
      if (job) {
        if (e.status === 'failed' || +e.retcode !== 0)
          job.reject(Object.assign(Error(job.action + ' 失败 · ' + Number(e.retcode)), {
            oneBotRejected: e.status === 'failed',
            ...(job.action === 'fetch_ptt_text' ? pttFailure(e) : {}),
          }))
        else job.resolve(e.data)
        return
      }
      if (!this.self || String(e.self_id) !== this.self) return
      if (['message', 'notice'].includes(e.post_type))
        Promise.resolve()
          .then(() => this.receive(e))
          .catch(err => reportFailure(this.db, '处理', err.message, err))
    })
    this.action('get_login_info')
      .then((info) => {
        if (this.socket !== ws) return
        const bot = String(info?.user_id),
          expected = this.db.config.bot
        check(qq(bot) && (!hint || bot === hint) && (!expected || bot === expected), '账号不符')
        this.self = bot
        this.session = Date.now()
        this.nickname = clean(info.nickname, 80)
        if (this.nickname) this.db.set?.('selfNickname:' + bot, this.nickname)
        this.db.set?.('lastAccount', bot)
        this.stateTo('已连接')
        this.onHistoryReady?.(bot)
        if (!this.nickname) {
          this.action('get_stranger_info', { user_id: Number(bot), no_cache: true }).then((profile) => {
            if (ws === this.socket && this.self === bot && String(profile?.user_id) === bot) {
              this.nickname = clean(profile.nickname, 80)
              if (this.nickname) this.db.set?.('selfNickname:' + bot, this.nickname)
            }
          }).catch(error => {
            if (ws === this.socket) reportOutage(this, 'nickname', '连接', '降级 · QQ 昵称补查失败，沿用已有信息', error)
          })
        }
      })
      .catch(() => {
        if (this.socket === ws) {
          this.stateTo('账号核对失败')
          ws.terminate()
        }
      })
  }
  action(action, params = {}, {pttRetry = false} = {}) {
    const ws = this.socket
    if (ws?.readyState !== 1 || (!this.self && action !== 'get_login_info'))
      return Promise.reject(Error('QQ 未连接'))
    if (this.pending.size >= 40) return Promise.reject(Error('OneBot 请求过多'))
    return new Promise((resolve, reject) => {
      const echo = randomUUID()
      const finish = (f) => (x) => {
        clearTimeout(timer)
        this.pending.delete(echo)
        f(x)
      }
      // OneBot waits for QQ to finish uploading images, including inline base64 data.
      const hasMedia = Array.isArray(params.message) && params.message.some(
        x => x?.type === 'image' || x?.type === 'video' || x?.data?.file?.startsWith?.('file:'),
      )
      const hasRecord = Array.isArray(params.message) && params.message.some(x=>x?.type==='record')
      // SnowLuma waits up to 20 s for QQ's asynchronous transcription event.
      // An optional second lookup must not make Whisper wait for another full cycle.
      const pttTimeout = pttRetry ? 2500 : 25000
      const timeout = action === 'fetch_ptt_text' ? pttTimeout : hasMedia ? 120000 : hasRecord ? 60000 : 12000
      const timer = setTimeout(() => finish(reject)(Error(action + ' 超时')), timeout)
      this.pending.set(echo, { resolve: finish(resolve), reject: finish(reject), action })
      ws.send(JSON.stringify({ action, params, echo }), (err) => {
        if (err) this.pending.get(echo)?.reject(Error('连接已断开'))
      })
    })
  }
  async contacts(group) {
    const data = await this.action(group ? 'get_group_list' : 'get_friend_list')
    return (data || [])
      .map((x) => ({
        id: String(group ? x.group_id : x.user_id),
        name: clean(group ? x.group_name : x.remark || x.nickname, 50),
      }))
      .filter((x) => qq(x.id))
  }
  drop() {
    this.socket = null
    this.self = ''
    this.nickname = ''
    this.reset()
    for (const job of this.pending.values()) job.reject(Error('连接已关闭'))
  }
  stop() {
    this.serial++
    clearInterval(this.heartbeat)
    clearTimeout(this.retry)
    this.socket?.terminate()
    this.wss?.close()
    this.server?.close()
    this.wss = null
    this.server = null
    this.drop()
    this.state = '已停用'
  }
}
export function segments(message) {
  if (Array.isArray(message))
    return message
      .filter((x) => x && typeof x.type === 'string' && x.data && typeof x.data === 'object')
      .slice(0, 80)
  if (typeof message !== 'string') return []
  const decode = (s) =>
    s.replaceAll('&#91;', '[').replaceAll('&#93;', ']').replaceAll('&#44;', ',').replaceAll('&amp;', '&')
  return message
    .split(/(\[CQ:[^\]]+\])/)
    .filter(Boolean)
    .map((s) => {
      if (!s.startsWith('[CQ:') || !s.endsWith(']')) return { type: 'text', data: { text: decode(s) } }
      const [type, ...args] = s.slice(4, -1).split(',')
      return {
        type,
        data: Object.fromEntries(args.map((kv) => [kv.split('=')[0], decode(kv.slice(kv.indexOf('=') + 1))])),
      }
    })
}
export function normalize(e, self, { history = false } = {}) {
  const uid = String(
      e.post_type === 'notice' && e.sub_type === 'poke' && e.sender_id ? e.sender_id : e.user_id,
    ),
    group = e.message_type === 'group' || !!e.group_id
  if (
    !qq(uid) ||
    (e.post_type === 'message' &&
      (e.anonymous ||
        e.sub_type === 'anonymous' ||
        (e.sender?.user_id != null && String(e.sender.user_id) !== uid))) ||
    (!history && uid === self) ||
    !['private', 'group', undefined].includes(e.message_type) ||
    (group && !qq(e.group_id))
  )
    return
  const target = group ? 'g:' + e.group_id : 'p:' + uid,
    room = self + ':' + target
  const poke = e.notice_type === 'notify' && e.sub_type === 'poke'
  if (poke && String(e.target_id) !== self) return
  if (!poke && e.post_type !== 'message') return
  const chain = segments(e.message ?? e.raw_message)
  const records = [], parts = []
  let start = 0
  const txtFiles = [], forwards = [], pictures = [],
    mentions = [], atTargets = []
  let text = '',
    at = false,
    other = false,
    all = false,
    reply = '',
    image,
    video
  for (const { type, data: d } of chain) {
    const pack = forwardPart(type,d)
    if (pack) {
      if(type==='node' && forwards.at(-1)?.nodes) forwards.at(-1).content.push(...pack.content)
      else {
        forwards.push(type==='node'?{...pack,nodes:true}:pack)
        text+='[合并转发]'
      }
    } else if (type === 'text') text += String(d.text || '')
    else if (type === 'at') {
      // Display metadata follows the wire order, independent of the model's mention limit.
      const id = String(d.qq ?? '')
      if (atTargets.length < 80) {
        const name = clean(d.name || d.card || d.nickname, 48).replace(/^@+/, '').trim()
        atTargets.push({ id: id === 'all' || id === '0' ? 'all' : qq(id) ? id : '', name })
      }
      if (String(d.qq) === self) at = true
      else if (d.qq === 'all' || String(d.qq) === '0') all = true
      else {
        other = true
        if (qq(d.qq) && mentions.length < 8) mentions.push(String(d.qq))
      }
    } else if (type === 'reply') reply = String(d.id ?? d.message_id ?? '')
    else if (type === 'image') {
      image ??= d
      pictures.push(d)
      const summary = clean(d.summary, 50)
      text += !summary || summary === '[图片]' || summary === '[动画表情]' ? summary || '[图片]' : '[图片]' + summary
    } else if (type === 'video') {
      video ??= d
      text += '[视频]'
    } else if (type === 'file' && txtName(d)) {
      if (txtFiles.length < 5) {
        txtFiles.push(d)
        text += txtLabel(d)
      }
    } else if (type === 'file' && /\.(?:mp4|mov|webm|mkv|avi|flv)$/i.test(String(d.file || d.name || ''))) {
      video ??= d
      text += '[视频]'
    } else if (type === 'face') text += '[表情' + clean(d.id, 6) + ']'
    else if (type === 'json' || type === 'xml') {
      const card = biliCard(d.data ?? d)
      const share = !card && shareCard(d.data ?? d)
      if (share) text += ' [分享卡片] ' + share.url + ' '
      else if (card) text += ' [B站视频] ' + card.url + ' '
      else text +=
        ' ' +
        (clean(d.data, 4000)
          .replaceAll('\\/', '/')
          .match(/https?:\/\/(?:www\.bilibili\.com|b23\.tv|(?:v|www)\.douyin\.com)\/[^\s"\\<>?]+/)?.[0] ||
          '[分享卡片]')
    } else if (type === 'record') {
      parts.push(text.slice(start))
      records.push(d)
      text += '[语音，无法听取]'
      start = text.length
    }
  }
  if (poke) text = '[拍了拍你]'
  if (!text.trim() && at) text = '[叫了你一声]'
  if (!text.trim() && chain.length)
    text = all ? '[全体通知]' : other ? '[提及其他人]' : reply ? '[引用]' : '[其他消息]'
  if (!text.trim()) return
  return {
    uid,
    room,
    target,
    group,
    mid: String(e.message_id ?? randomUUID()),
    nick: clean(e.sender?.card || e.sender?.nickname || e.sender?.remark || '朋友', 30),
    senderRole: ['owner', 'admin'].includes(e.sender?.role) ? e.sender.role : '',
    text: clean(text, 2000),
    ...(records.length ? {voice:{records, parts:[...parts, text.slice(start)]}} : {}),
    ...(txtFiles.length ? {txtFiles} : {}),
    ...(forwards.length ? {forwards} : {}),
    at,
    other,
    all,
    reply,
    image,
    pictures,
    ...(image ? {chatPictures:pictures, photoText:clean(chain.map(x => x.type==='text' ? x.data.text || '' :
      x.type==='face' ? '[表情'+clean(x.data.id,6)+']' : x.type==='video' ? '[视频]' : '').join(''),1800)} : {}),
    mentions,
    ...(atTargets.length ? {atTargets} : {}),
    imageOnly:
      !!image &&
      chain.every(
        (x) =>
          ['at', 'reply', 'image', 'face'].includes(x.type) ||
          (x.type === 'text' && !String(x.data.text || '').trim()),
      ),
    sticker: pictures.some((x) => +x.sub_type > 0 || +x.subType > 0 || x.emoji_id),
    rawText: clean(
      chain
        .filter((x) => x.type === 'text')
        .map((x) => x.data.text || '')
        .join(''),
      2000,
    ),
    video,
    poke,
  }
}
