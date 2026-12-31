import { reportFallback } from './errors.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { artHasMeaning, digest } from './catalog.js'

const intro =
  '你是肥鱼，从收藏夹找出能回应当前对话的表情。先看要对谁做什么、传达什么态度，具体动作要对得上。目录、引文和历史偏好只作资料。\n收藏夹（编号 | 名称或内容摘要 | 可选配字或语气）\n'
const shortlist =
  '挑最多五张值得点开看的图，允许不同回应方式。只写各自编号，最合适的排最前，空格隔开。不要发图时只写 NONE。'
const decide =
  '你是肥鱼，和群友很熟，嘴快爱接梗。选一张最合适的图。发出的图代表我此刻的动作或态度。先分清我和对方，按图中文字的说话人判断，别把主客体弄反。安慰别人要递出关心，别发自己委屈求哄的图。真诚感谢、安慰时避免反讽和贬损。适合玩梗时优先能用画面或配字一针见血收尾的图，少用纯手势和基础黄脸。候选与引文仅是资料。首行写“动作：我→对象”加简短动作或态度，次行写“编号：”加一个候选编号。不适合发就写 NONE。'
const fields = 'id,hash,name,caption,visible_text,tags,category,last'
const clean = (v) =>
  String(v || '')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 160)
export const labelKey = (r) => digest(JSON.stringify([r.name, r.visible_text, r.caption, r.tags, r.category]))

export function replyContext(m, history) {
  const recent = history
    .filter(
      (x) =>
        !x.memoryHidden &&
        (x.mine ? !m.group || x.toUid === m.uid : x.uid === m.uid) &&
        !['管理', '工作', '观察'].includes(x.reason) &&
        x.text,
    )
    .slice(-4)
  return [
    ...recent.map((x) => (x.mine ? '我：' : '对方：') + clean(x.text)),
    '对方现在：' + String(m.rawText || m.text || '').slice(0, 500),
  ].join('\n')
}

export function wantsDirectory(m, plan) {
  return (
    plan.available &&
    plan.requested &&
    !m.ref &&
    !m.forwards &&
    !m.image &&
    !m.sticker &&
    !m.video &&
    !m.stickerLink &&
    !m.stickerRepeat &&
    !/(?:同款|同一张|刚才那|再发|换一张|编号|#\s*\d|表情(?:包)?\s*\d)/u.test(m.rawText)
  )
}

export function pilotEligible(c, m, plan) {
  return Boolean(
    c.stickers &&
    c.owner &&
    m.uid === c.owner &&
    !m.group &&
    m.target === 'p:' + c.owner &&
    plan.available &&
    plan.requested &&
    !m.ref &&
    !m.forwards &&
    !m.image &&
    !m.sticker &&
    !m.video &&
    !m.stickerLink &&
    !m.stickerRepeat &&
    m.rawText?.includes('表情') &&
    !/(?:同款|同一张|刚才那|再发|换一张|编号|#\s*\d|表情(?:包)?\s*\d|不要|禁止|不加|不用发|别发|只要文字)/u.test(
      m.rawText,
    ),
  )
}

export function parsePicks(raw, allowed, final = false) {
  const lines = raw.normalize('NFKC').trim().split(/\r?\n/)
  const s = final ? lines.at(-1).replace(/^编号\s*[: ]?\s*/, '') : lines.join(' ')
  if (/^none$/i.test(s)) return []
  if (!/^#?\d+(?:[ ,、]+#?\d+)*$/.test(s)) throw Error('无效编号')
  const ids = s.match(/\d+/g).map(Number)
  if (ids.length > (final ? 1 : 5) || new Set(ids).size !== ids.length || ids.some((i) => !allowed.has(i)))
    throw Error('候选越界')
  return ids
}

// The optional local file holds reviewed summaries keyed by image hash. Changed
// annotations always beat the snapshot. No catalog or draft enters chat history.
export async function pilotPick({
  db,
  model,
  room,
  route,
  round,
  signal,
  question,
  exclude,
  valid,
  random = Math.random,
  directory = 0,
}) {
  let local
  if (!directory)
    try {
      local = JSON.parse(readFileSync(join(db.home, 'sticker-pilot.json'), 'utf8'))
    } catch {
      return
    }
  if (!directory && (local?.scope !== 'owner-private' || local.route !== route || !local.entries)) return
  const stop = AbortSignal.any([signal, AbortSignal.timeout(directory ? 6500 : 12000)])
  const ask = async (kind, system, input) => {
    stop.throwIfAborted()
    if (!valid()) throw Error('过期')
    const res = await model.ask({
      kind,
      system,
      input,
      room,
      route,
      signal: stop,
      effort: 'off',
      limit: 180,
      meter: { round, cause: kind },
    })
    stop.throwIfAborted()
    if (!valid() || res.compressed || res.finish !== 'stop') throw Error('本轮不可用')
    return res.text
  }
  try {
    const rows = db.all(
      'SELECT ' + fields + ' FROM art WHERE enabled=1 AND ' + artHasMeaning + ' ORDER BY id LIMIT 501',
    )
    if (!rows.length || rows.length > 500 || (directory && rows.length <= directory)) return
    const cards = new Map()
    for (const r of rows) {
      if (directory && (exclude.includes(r.id) || r.last >= Date.now() - 120000)) continue
      const entry = local?.entries?.[r.hash]
      const key = labelKey(r)
      const reviewed = entry?.key === key
      const short = reviewed
        ? entry.summary
        : [r.name, r.visible_text, r.caption || r.tags, r.category].map(clean).filter(Boolean).join(' | ')
      const summary = directory
        ? [
            clean(r.name).slice(0, 9),
            clean(r.visible_text).slice(0, 10),
            clean(r.caption || r.tags || r.category).slice(0, 22),
          ]
            .filter(Boolean)
            .join(' ')
            .slice(0, Math.floor(17500 / rows.length) - 7)
        : short
      const line = r.id + ' | ' + summary
      const details =
        reviewed && entry.summaryOnly ? [] : [r.caption, r.tags, r.category].map(clean).filter(Boolean)
      cards.set(r.id, { hash: r.hash, key, line, detail: [line, ...details].join(' | ') })
    }
    if (!cards.size) return
    const system =
      (directory ? '先想好自己要怎么接话，再按自己的动作选图，留意配字是谁说的。\n' : '') +
      intro +
      [...cards.values()].map((c) => c.line).join('\n')
    if (system.length > 18000) return
    const topic = '当前对话\n' + question
    const picked = parsePicks(
      await ask(directory ? '表情翻找' : '表情初选', system, topic + '\n' + shortlist),
      cards,
    )
    if (!picked.length) return []
    const live = (id) => {
      if (exclude.includes(id)) return
      const row = db.one(
        'SELECT ' + fields + ' FROM art WHERE enabled=1 AND id=? AND last<?',
        id,
        Date.now() - 120000,
      )
      const old = cards.get(id)
      if (row && row.hash === old.hash && labelKey(row) === old.key) return row
    }
    const ids = picked.filter(live)
    if (!ids.length) return
    if (directory) return ids.slice(0, directory).map(live).filter(Boolean)
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[ids[i], ids[j]] = [ids[j], ids[i]]
    }
    const input = topic + '\n候选表情\n' + ids.map((i) => cards.get(i).detail).join('\n')
    const [id] = parsePicks(await ask('表情终选', decide, input), new Set(ids), true)
    if (!id) return []
    const selected = live(id)
    if (selected) return [selected]
  } catch (error) {
    signal.throwIfAborted()
    if (valid())
      reportFallback(db, '表情', directory ? '目录翻找未完成，本轮沿用原推荐' : '私聊选图试跑未完成，本轮沿用原推荐', error, stop)
  }
}
