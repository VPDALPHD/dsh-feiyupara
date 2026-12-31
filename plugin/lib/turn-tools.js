// A turn owns its ordinals. Rebuilding the transcript can remove, never rebind, a choice.
import { forwardChoices } from './forward-tool.js'
import { asksPast, norm, requestedSlot, secret, unstable } from './cues.js'
import { isFollow } from './recall.js'
import { future } from './reunion.js'
import { hasForward } from './forward-format.js'

export const MAX_TOOL_CALLS = 3

const inquiry =
  /[?？]|吗|呢|哪|谁|几点|多少|什么|啥|怎么|记得|记不记|想起|告诉我|查查|查一下|回忆|还算数|说说|核对|比较|一样|对比|还认得|再讲|帮我找/
const historyCue =
  /往事|原话|约定|约了|说好|答应|承诺|老规矩|还欠|老地方|黑话|群里.{0,8}梗|我(?:喜欢|爱吃|讨厌|最爱|过敏|忌口|养的|家的|说的|叫什么)|记忆|提过|聊过|叫过|更正|和上回|那件事|记错|记不记/
const refers = /转发|聊天记录|合并消息|那份记录|对话记录/
const pointing =
  /上面|前面|刚刚|刚才|这[个条份两俩]|那[个条份两俩]|里面|其中|怎么看|帮我看|评价|说了啥|说了什么|他[们说]|她[们说]|再读|再看|看一下|对比|比较|有何区别/
const compare = /两[条份个段则篇边者]|这俩|那俩|二者|前后.{0,3}(?:转发|记录)|分别|对比|比较|区别|不同之处/
const ordinal = /第[一二12]|最[前后早新]|上[一条份]|前一|后[一条份]|另外|另一/
const follow = (s) => isFollow(s) || /再试|重新读|再看|继续|再查|另一|刚才|接着|详细点|展开说/.test(s)
const memoryCue = (s) => asksPast(s) || historyCue.test(s) || !!requestedSlot(s)
const greeting =
  /^(?:嗨|哈喽|你好|早|早安|晚上好|晚安|吃了吗|吃饭了吗|哈哈+|好|嗯+|谢谢|再见)[啊呀哦啦嘛哈]*$/

export function wakeHint(items, prior, memory) {
  const pending =
    items.some((x) => x.ref?.forward) ||
    prior.some((x) => x.forwardStatus)
  const ambiguous = items.some((x) => {
    const s = x.rawText || x.text
    return !greeting.test(norm(s)) && (follow(s) || (inquiry.test(s) && (pending || memoryCue(s) || x.ref)))
  })
  if (!ambiguous || (!pending && !memory)) return ''
  const kinds = [memory && '记忆', pending && '转发'].filter(Boolean)
  return '追问确需资料才在对应判断块附【需要】' + kinds.join('/') + '，不影响发言判断。'
}
export function needsOf(value) {
  return Array.isArray(value) ? [...new Set(value.filter((v) => v === 'forward' || v === 'memory'))] : []
}

function knownSlot(notes, uid, text) {
  const slot = requestedSlot(text)
  if (!slot || asksPast(text) || /更正|之前|对比|后来|原来|错|重新|再查|其他|还有|和|以及/.test(text))
    return false
  const relevant = notes.filter((n) => n.uid === uid && n.slot === slot)
  return relevant.length === 1 && relevant[0].state === 'active' && relevant[0].actor === 'human'
}

export function startTools(db, items, history, m, why, plan) {
  const enabled = !['主动', '偷图'].includes(why) && !plan.only
  const text = items
    .map((x) => x.rawText ?? x.text)
    .join(' ')
    .trim()
  const needs = new Set(items.flatMap((x) => needsOf(x.verdict?.needs)))
  const quoted = items.some((x) => x.ref?.forward)
  const multiple = compare.test(text) || items.filter((x) => x.ref?.forward).length > 1
  const scoped = history.slice(-8).filter((x) => Date.now() - x.ts <= 300000)
  const tail = scoped.at(-1)
  const last = scoped.findLast((x) => !x.mine && x.uid === m.uid)
  const linked =
    follow(text) &&
    !greeting.test(norm(text)) &&
    (!m.ref || (m.ref.mine && db.detail(m.ref.id).toUid === m.uid))
  const previous = linked && (m.ref || (tail?.mine && tail.toUid === m.uid ? tail : undefined))
  const progress = previous && db.detail(previous.id)
  const priorIds = progress?.forwardSources || [progress?.forwardSource].filter(Boolean)
  const lastQuote = last?.quoteId && history.find((x) => x.id === last.quoteId && x.forwardStatus)
  if (!priorIds.length && lastQuote && (last === tail || progress?.source === last.id))
    priorIds.push(lastQuote.id)
  const currentTopic = linked && last && (last === tail || progress?.source === last.id) ? last.text : ''
  const hasNew = items.some((x) => x.forwards)
  const wide =
    multiple && (refers.test(text) || quoted || hasNew || pointing.test(text) || /两[条份段则]/.test(text))
  const rows = enabled ? forwardChoices(items, history, wide) : []
  const choices = rows.map((row, i) => ({ ...row, number: i + 1 }))
  const recent = scoped.findLast((x) => x.forwardStatus)
  const immediate = recent && (recent === tail || (recent.uid === m.uid && recent === last && linked))
  const adjacent =
    recent &&
    scoped.indexOf(recent) >= scoped.length - 3 &&
    !scoped.slice(scoped.indexOf(recent) + 1).some((x) => x.mine && x.toUid !== m.uid)
  const focused = quoted || hasNew
  const wants =
    quoted ||
    refers.test(text) ||
    needs.has('forward') ||
    (linked && (priorIds.length || refers.test(currentTopic))) ||
    (immediate && (pointing.test(text) || (follow(text) && inquiry.test(text) && !memoryCue(text)))) ||
    (adjacent && pointing.test(text) && inquiry.test(text) && !greeting.test(norm(text))) ||
    (wide && (pointing.test(text) || /两[条份段则]/.test(text)) && !!recent)
  const memory =
    needs.has('memory') ||
    /上次|上回|之前说|老规矩|黑话|那次|还记得|原话|想起来|答应过|记忆里/.test(text) ||
    (memoryCue(text) && (inquiry.test(text) || isFollow(text))) ||
    (linked && (progress?.lookup || memoryCue(currentTopic))) ||
    (m.ref && !quoted && follow(text) && memoryCue(m.ref.text))
  return {
    enabled,
    text,
    choices,
    multiple: wide,
    wants: !!wants,
    memory: !!memory,
    focused,
    quoted,
    priorIds,
    results: [],
    lookup: '',
    lookupStatus: '',
    webSearched: false,
    webProvider: '',
    webHits: 0,
    webResult: null,
    historyTimeSearched: false,
    historyKeywordSearched: false,
    historyUserSearched: false,
    historyResult: '',
    toolCalls: 0,
    unlocked: false,
    factSource: items.some((x) => {
      const s = x.rawText ?? x.text
      return (
        !x.poke &&
        /我|本人|咱/.test(s) &&
        !secret.test(s) &&
        !unstable.test(s) &&
        !/^(?:我觉得|我想问|我不知道|我猜你|我问你|我以为|我想知道)/.test(s)
      )
    }),
  }
}

function chooseSources(turn, history, items) {
  const { text, choices, multiple, results, priorIds } = turn
  const visible = [
    ...history.filter((x) => x.forwardStatus && !x.mine),
    ...items.map((x) => x.ref).filter((x) => x?.forward),
  ]
  const unreadPool = choices.filter(
    (x) =>
      !results.some((r) => r.id === x.id) &&
      visible.some((row) => row.id === x.id && row.mid === x.mid && row.uid === x.uid),
  )
  if (!unreadPool.length) return {}

  let focusedPool = unreadPool
  const named = visible.filter((x) => x.nick && text.includes(x.nick))
  const first = /第[一1]|最早|最前/.test(text)
  const second = /第[二2]/.test(text)
  if (!multiple) {
    if (turn.focused) {
      const quotedOnly = unreadPool.filter((x) => x.quoted)
      if (quotedOnly.length) focusedPool = quotedOnly
    } else if (named.length === 1) {
      const byName = unreadPool.filter((x) => x.id === named[0].id)
      if (byName.length) focusedPool = byName
    } else if (first || second) {
      const chosen = visible[second ? 1 : 0]
      const byOrd = unreadPool.filter((x) => x.id === chosen?.id)
      if (byOrd.length) focusedPool = byOrd
    } else if (/另一|另外/.test(text) && priorIds.length) {
      const other = unreadPool.filter((x) => !priorIds.includes(x.id))
      if (other.length) focusedPool = other
    } else if (priorIds.length && !ordinal.test(text) && !refers.test(text)) {
      const byPrior = unreadPool.filter((x) => priorIds.includes(x.id))
      if (byPrior.length) focusedPool = byPrior
    } else if (/最新|最后|刚发的|刚才那[一1]?[条份]|刚刚那[一1]?[条份]/.test(text)) {
      const latest = unreadPool.filter((x) => x.id === visible.at(-1)?.id)
      if (latest.length) focusedPool = latest
    }
  }
  // Always expose up to 4 unread forward choices so the model can choose by number instead of being blocked.
  return { options: focusedPool.slice(0, 4) }
}

export function offerTools(
  turn,
  { items, history, notes, m, c, scene, reunion, choices, plan, stealCandidates, imageSources, video, locked, why, canReadNoReply = false },
) {
  const toolBudgetLeft = (turn.toolCalls || 0) < MAX_TOOL_CALLS
  const canQuery = turn.enabled && !locked && toolBudgetLeft
  const candidates = canQuery ? chooseSources(turn, history, items) : {}
  const forwardOptions = canQuery && candidates.options?.length ? candidates.options : []
  const isGroup = m.target.startsWith('g:')
  const directLookup = Boolean(canQuery && c.memory)
  const webSearch = Boolean(canQuery && c.webSearch !== false)
  const historyTime = Boolean(canQuery)
  const historyKeyword = Boolean(canQuery)
  const historyUser = Boolean(canQuery && isGroup)
  const readNoReply = Boolean(canReadNoReply && !isGroup && !['主动', '偷图'].includes(why))
  const requestMemory = false
  const requestForward = undefined
  const available = [
    forwardOptions.length && 'readForward',
    directLookup && 'lookup',
    historyTime && 'historyTime',
    historyKeyword && 'historyKeyword',
    historyUser && 'historyUser',
    webSearch && 'webSearch',
    readNoReply && 'readNoReply',
  ].filter(Boolean)
  const toolsLockedReason = !turn.enabled
    ? !plan?.only && why !== '偷图'
      ? '本轮不调用查询工具，请直接回复或跳过。'
      : ''
    : locked
      ? '本轮请直接输出最终回复，勿再调用查询工具。'
      : !toolBudgetLeft
        ? '本轮查询次数已达上限，请直接依据已有资料作答，勿再调用查询工具。'
        : ''
  const original = !['主动', '偷图'].includes(why) && !items.some(hasForward) && !turn.results.length
  const canSave = original && c.memory && c.learn
  const later = !!(
    canSave &&
    scene &&
    (!scene.brief ||
      future.test(turn.text) ||
      turn.factSource ||
      scene.rows[0]?.ids.length > 1 ||
      /回头|下回|记得|进展|好累|生病|担心|难受|加油|留着/.test(turn.text))
  )
  return {
    canBrowse: !locked && toolBudgetLeft && (canQuery || !!plan?.only && !['主动','偷图'].includes(why)),
    options: forwardOptions,
    clarify: false,
    available,
    lookup: directLookup,
    webSearch,
    historyTime,
    historyKeyword,
    historyUser,
    historySearch: historyTime || historyKeyword || historyUser,
    readNoReply,
    requestMemory,
    requestForward,
    toolsLockedReason,
    facts: !!(canSave && items.some(x => !x.poke && !secret.test(x.rawText ?? x.text))),
    later,
    useLater: !!reunion,
    change: !!reunion && why === '主动',
    stickers: Boolean(c.stickers && (choices.length > 0 || plan?.available)),
    imageNote: !turn.results.length && !video && imageSources.length === 1,
    steal: !!(c.collect && stealCandidates.length && why !== '主动' && why !== '偷图'),
  }
}

// Gate all effects on the same capabilities advertised in this attempt.
export function finishActions(answer, offer) {
  if (!offer.facts) {
    answer.facts = []
    answer.memory = ''
  }
  if (!offer.stickers) {
    answer.sticker = 0
    answer.stickerQuery = ''
  }
  if (!offer.steal) answer.steal = null
  if (!offer.imageNote) answer.imageNote = ''
  if (!offer.later) answer.later = undefined
  if (!offer.useLater) answer.useLater = false
  if (!offer.change) answer.change = undefined
  return answer
}
export function newForwardLead(rows) {
  return rows.some((row) => refers.test(row.text))
}
