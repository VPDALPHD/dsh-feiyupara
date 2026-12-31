import { clean, check } from './config.js'
import { secret } from './cues.js'

// A receipt belongs to its source chat row. Never keep raw tool payloads or model reasoning.
export function initActions(db) {
  db.db.exec(
    'CREATE TABLE IF NOT EXISTS fish_actions(id INTEGER PRIMARY KEY,room TEXT NOT NULL,seq INTEGER NOT NULL,ts INTEGER NOT NULL,actor TEXT NOT NULL,kind TEXT NOT NULL,result TEXT NOT NULL);' +
      'CREATE INDEX IF NOT EXISTS action_recent ON fish_actions(room,ts DESC,id DESC);' +
      'CREATE TABLE IF NOT EXISTS fish_label_jobs(art INTEGER PRIMARY KEY,seq INTEGER,revision INTEGER,due INTEGER,attempts INTEGER DEFAULT 0);' +
      'CREATE TRIGGER IF NOT EXISTS label_changed AFTER UPDATE OF revision,enabled ON art BEGIN DELETE FROM fish_label_jobs WHERE art=new.id; END;' +
      'CREATE TRIGGER IF NOT EXISTS label_removed AFTER DELETE ON art BEGIN DELETE FROM fish_label_jobs WHERE art=old.id; END;' +
      'CREATE TRIGGER IF NOT EXISTS label_retracted AFTER DELETE ON chat BEGIN DELETE FROM fish_label_jobs WHERE seq=old.id; END;' +
      'CREATE INDEX IF NOT EXISTS action_source ON fish_actions(seq);' +
      'CREATE TRIGGER IF NOT EXISTS action_retract AFTER DELETE ON chat BEGIN DELETE FROM fish_actions WHERE seq=old.id; END;' +
      "CREATE TRIGGER IF NOT EXISTS action_hidden_insert AFTER INSERT ON dialogue WHEN json_extract(new.data,'$.memoryHidden')=1 BEGIN DELETE FROM fish_actions WHERE seq=new.id; END;" +
      "CREATE TRIGGER IF NOT EXISTS action_hide AFTER UPDATE OF data ON dialogue WHEN json_extract(new.data,'$.memoryHidden')=1 BEGIN DELETE FROM fish_actions WHERE seq=new.id; END;",
  )
}

export function recordAction(db, room, seq, kind, result, actor = '你', ts = Date.now()) {
  if (!seq || !db.db?.isOpen || !room || !result || db.memoryMode(room) === 'off') return
  const summary = clean(result, 140).replace(/\s+/g, ' ')
  db.run(
    "INSERT INTO fish_actions(room,seq,ts,actor,kind,result) SELECT room,id,?,?,?,? FROM chat c WHERE room=? AND id=? AND id>? AND NOT EXISTS(SELECT 1 FROM dialogue WHERE id=c.id AND json_extract(data,'$.memoryHidden')=1)",
    ts,
    actor,
    kind,
    secret.test(summary) ? '内容已省略' : summary,
    room,
    seq,
    db.contextStart(room),
  )
}

function range(day) {
  const now = new Date()
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (day === '昨天') date.setDate(date.getDate() - 1)
  else if (day !== '今天') {
    check(/^\d{4}-\d\d-\d\d$/.test(day), '日期用今天、昨天或 YYYY-MM-DD')
    const [y, m, d] = day.split('-').map(Number)
    date.setFullYear(y, m - 1, d)
    check(date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d, '日期无效')
  }
  return [+date, date.setDate(date.getDate() + 1)]
}
export function actionHistory(
  db,
  room,
  { keyword = '', action = '', date = '', page = 1 } = {},
  recent = false,
  onMiss,
) {
  if (!db.canRead(room)) return recent ? '' : '本会话已关闭历史读取'
  const [start, end] = date ? range(date) : [recent ? Date.now() - 6 * 3600000 : 0, Date.now() + 1]
  const limit = recent ? 5 : 12
  const rows = db.all(
    'SELECT a.* FROM fish_actions a JOIN chat c ON c.id=a.seq AND c.room=a.room WHERE a.room=? AND a.seq>? AND a.ts>=? AND a.ts<? AND c.uid NOT IN (SELECT value FROM json_each(?)) AND instr(a.kind,?) AND instr(lower(a.kind||a.result||a.actor),lower(?)) ORDER BY a.ts DESC,a.id DESC LIMIT ? OFFSET ?',
    room,
    db.contextStart(room),
    start,
    end,
    JSON.stringify(db.config.blocked),
    action.trim(),
    keyword.trim(),
    limit + 1,
    (page - 1) * limit,
  )
  const more = rows.length > limit
  if (!recent && page===1 && !rows.length && keyword.trim() && onMiss) {
    const candidate=onMiss({keyword:keyword.trim(),action:action.trim(),start,end})
    if (candidate) return candidate
  }
  const lines = rows.slice(0, limit).map((r) => {
    const d = new Date(r.ts),
      pad = (n) => String(n).padStart(2, '0')
    return (
      pad(d.getMonth() + 1) +
      '-' +
      pad(d.getDate()) +
      ' ' +
      pad(d.getHours()) +
      ':' +
      pad(d.getMinutes()) +
      ' ' +
      r.actor +
      '·' +
      r.kind +
      ' ' +
      r.result
    )
  })
  if (recent) {
    const kept = []
    for (const line of lines) {
      if (kept.join('\n').length + line.length > 419) break
      kept.unshift(line)
    }
    return kept.join('\n')
  }
  return (
    lines.join('\n') + (more ? '\n还有记录，可查下一页。' : '') ||
    '本会话可查范围内没有匹配记录，无法据此断定从未做过。'
  )
}

export function abilityText(c, voice, draw, owner, readable = true) {
  const on = [
    '看图、读 TXT 和合并转发',
    readable && '查本会话历史及操作记录',
    c.video && '读视频',
    c.webSearch !== false && '联网搜索',
    c.memory && (c.learn ? '查记忆与黑话、记笔记' : '查记忆与黑话'),
    c.stickers && '搜索、查看和发送表情',
    c.stickers && c.collect && '收藏聊天表情',
    owner && c.stickers && '查改表情登记',
    owner && readable && c.stickers && c.collect && '查看并收藏本私聊历史原图',
    voice?.master && voice.ready && (voice.voiceTool || voice.enabled || voice.probability > 0) && '语音回复',
    draw && '自拍和绘图',
    c.proactive && '主动发言',
    owner && c.workEnabled && '按主人要求使用工作工具',
  ]
  return (
    '已启用：' +
    on.filter(Boolean).join('、') +
    '。工具按场景开放，本轮未列出不等于从未有过。操作结果看回执，切勿用工作文件代替收藏。' +
    (readable ? '追问往事可查 query_actions。' : '本会话已关闭操作记录。') +
    (!c.stickers || !c.collect ? '本会话收藏已关闭。' : '')
  )
}

// Local diagnostics travel outside the text blocks. File and chat contents
// cannot declare their own success by containing a status phrase.
export const searchOutcome = Symbol('local-search-outcome')
export function toolReceipt(db, t, key, value, blocks, failed = false) {
  const name = {
    lookup: '查记忆',
    historyTime: '查聊天',
    historyKeyword: '查聊天',
    historyUser: '查聊天',
    webSearch: '联网搜索',
    readTxt: '读附件',
    readForward: '读转发',
    searchSticker: '搜索表情',
    viewSticker: '看表情',
    viewImage: '看图片',
    nextImages: '续读图片',
  }[key]
  if (!name) return
  if (!failed && blocks?.[searchOutcome])
    return recordAction(db, t.room, t.sourceSeq, name, blocks[searchOutcome])
  const topic = ['webSearch', 'searchSticker'].includes(key) ? '「' + clean(value, 40) + '」' : ''
  const first = blocks?.[0]?.text || ''
  const result = failed
    ? '调用失败'
    : key === 'searchSticker'
      ? first.includes('未找到')
        ? '未找到候选'
        : '已查询候选'
      : /不可用|读取失败|没有匹配内容|搜索失败|联网失败|查询失败|未读到/.test(first)
        ? '未取得结果'
        : '已收到工具返回'
  recordAction(db, t.room, t.sourceSeq, name, topic + result)
}

// Keep objective operation claims out of free-form long-term summaries.
export function operationalClaim(text) {
  const self = /(?:^|[，。！？；\s]|主人说)(?:我|自己|肥鱼|本鱼)/
  if (!self.test(text)) return false
  const capability = /(?:我|自己|肥鱼|本鱼).{0,16}(?:工具|tool[_ ]?call|调用了|收藏进|存进表情库|已收藏)/i
  const operation =
    /(?:我|自己|肥鱼|本鱼).{0,8}(?:收藏|保存|发[了过]|生成[了过]|发送|修改[了过]|删除[了过]).{0,14}(?:动图|照片|自拍|图片|表情|语音|进库|到库|登记|笔记)/
  return capability.test(text) || operation.test(text)
}
