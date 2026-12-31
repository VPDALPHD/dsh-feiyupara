import { operationalClaim, recordAction } from './actions.js'
import {independentSummary,repeatOf,recentReplies,withoutEcho} from './memory-signals.js'
import { imageParts, learningSource, memoryRound, recordAudit } from './memory-audit.js'
import {reflectionRoute,ownResult} from './memory-reflect.js'
import {timeline} from './memory-threads.js'
import {supportedChange} from './memory-changes.js'
import {observation} from './memory-observation.js'
import {factSlot,condition,syncPeriods,factValue} from './memory-facts.js'
import { recordItem } from './memory-v2.js'
import { bindPeople } from './note-people.js'
import { clean, check } from './config.js'
import { secret, unstable, norm, day, dateSpan, closeEnough, cues } from './cues.js'

const cols = {
  actor: "TEXT NOT NULL DEFAULT 'human'",
  slot: "TEXT NOT NULL DEFAULT ''",
  state: "TEXT NOT NULL DEFAULT 'active'",
  replacedBy: 'INTEGER DEFAULT 0',
  keywords: "TEXT NOT NULL DEFAULT ''",
  importance: 'REAL DEFAULT 0.5',
  confirmations: 'INTEGER DEFAULT 0',
  confirmedAt: 'INTEGER DEFAULT 0',
  usedAt: 'INTEGER DEFAULT 0',
  exposures: 'INTEGER DEFAULT 0',
  eventAt: 'INTEGER DEFAULT 0',
  revision: 'INTEGER DEFAULT 0',
}
export function transaction(db, fn) {
  db.db.exec('SAVEPOINT fish_memory')
  try {
    const result = fn()
    db.db.exec('RELEASE fish_memory')
    return result
  } catch (e) {
    db.db.exec('ROLLBACK TO fish_memory; RELEASE fish_memory')
    throw e
  }
}
export function initMemory(db) {
  transaction(db, () => {
    const fields = new Set(db.all('PRAGMA table_info(notes)').map((x) => x.name))
    for (const [k, type] of Object.entries(cols))
      if (!fields.has(k)) db.db.exec('ALTER TABLE notes ADD COLUMN ' + k + ' ' + type)
    db.db.exec(`CREATE INDEX IF NOT EXISTS note_lineage ON notes(room,uid,actor,slot,state,confirmedAt);
      CREATE TABLE IF NOT EXISTS memory_sources(noteId INTEGER,room TEXT,turn TEXT,mid TEXT,seq INTEGER,quote TEXT,ts INTEGER,PRIMARY KEY(noteId,mid));
      CREATE INDEX IF NOT EXISTS source_message ON memory_sources(room,mid);
      CREATE TABLE IF NOT EXISTS note_vectors(noteId INTEGER PRIMARY KEY,revision INTEGER,signature TEXT,data BLOB);
      CREATE TABLE IF NOT EXISTS memory_cues(term TEXT,noteId INTEGER,PRIMARY KEY(term,noteId)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS note_terms ON memory_cues(noteId);
      CREATE TRIGGER IF NOT EXISTS remove_memory AFTER DELETE ON notes BEGIN
        DELETE FROM memory_sources WHERE noteId=old.id;
        DELETE FROM memory_cues WHERE noteId=old.id;
        DELETE FROM note_vectors WHERE noteId=old.id;
      END;
      CREATE TRIGGER IF NOT EXISTS invalidate_note_text AFTER UPDATE OF text ON notes WHEN old.text<>new.text BEGIN
        DELETE FROM note_vectors WHERE noteId=old.id;
      END;
      CREATE TRIGGER IF NOT EXISTS invalidate_memory AFTER UPDATE OF revision ON notes BEGIN
        DELETE FROM note_vectors WHERE noteId=old.id;
      END;`)
    if (!fields.has('confirmedAt')) {
      for (const n of db.all('SELECT * FROM notes')) {
        const mid = /^自动:(.+)/.exec(n.origin)?.[1]
        const row =
          mid &&
          db.one(
            "SELECT id,text,ts FROM chat WHERE room=? AND uid=? AND mid=? AND mine=0 AND reason NOT IN ('工作','管理')",
            n.room,
            n.uid,
            mid,
          )
        if (row && !secret.test(row.text))
          db.run(
            'INSERT OR IGNORE INTO memory_sources VALUES(?,?,?,?,?,?,?)',
            n.id,
            n.room,
            mid,
            mid,
            row.id,
            '',
            row.ts,
          )
        // Old hand-written entries must never be silently replaced by a migration.
        db.run(
          'UPDATE notes SET confirmedAt=ts,confirmations=?,importance=? WHERE id=?',
          +!!row,
          weight(n.kind, n.text),
          n.id,
        )
        indexNote(db, n.id)
      }
    }
    if (!db.get('personTimeline', false)) {
      for (const n of db.all(
        "SELECT room,uid,actor,slot FROM notes WHERE uid<>'' AND slot<>'' GROUP BY substr(room,1,instr(room,':')),uid,actor,slot",
      ))
        rebuild(db, n)
      db.set('personTimeline', true)
    }
  })
}
function indexNote(db, id) {
  const n = db.one('SELECT text,keywords,slot FROM notes WHERE id=?', id)
  db.run('DELETE FROM memory_cues WHERE noteId=?', id)
  const insert = db.db.prepare('INSERT OR IGNORE INTO memory_cues VALUES(?,?)')
  for (const t of cues(n.text + ' ' + n.keywords + ' ' + n.slot)) insert.run(t, id)
  db.queueNoteVector?.(id)
}
const weight = (kind, text) =>
  /过敏|忌口|重要|约好|绝对不能|千万别/.test(text)
    ? 0.98
    : { 称呼: 0.94, 偏好: 0.73, 约定: 0.89, 经历: 0.61, 近况: 0.55, 承诺: 0.81, 群语: 0.6 }[kind] || 0.46
const scope = /^(?:\d+:[gp]:\d+|desk|public)$/
export function saveNote(
  db,
  { room, uid = '', text, kind = '日常', pin = false, origin = '手记', id, revision },
) {
  text = clean(text, 300)
  check(text && scope.test(room), '请选择记忆范围并填写内容')
  check(!uid || /^[1-9]\d{3,14}$/.test(uid), '对象 QQ 号无效')
  check(room !== 'public' || !uid, '公共记忆请勿指定个人')
  kind = clean(kind, 14) || '日常'
  return transaction(db, () => {
    const now = Date.now()
    const old = id
      ? db.one('SELECT * FROM notes WHERE id=?', +id)
      : db.one('SELECT * FROM notes WHERE room=? AND uid=? AND text=?', room, uid, text)
    check(!id || old, '记忆已移除')
    check(!old || revision == null || old.revision === +revision, '记忆已更新，请重新打开')
    const person = old?.uid ?? uid
    const actor = old?.actor || 'human'
    const slot = person && actor === 'human' ? factSlot(text) : ''
    if (old) {
      const duplicate = db.one(
        'SELECT id FROM notes WHERE room=? AND uid=? AND text=? AND id<>?',
        old.room,
        old.uid,
        text,
        old.id,
      )
      check(!duplicate, '已有内容相同的记忆')
      if (text === old.text && kind === old.kind) {
        return db.run('UPDATE notes SET pin=? WHERE id=?', +!!pin, old.id).changes
      }
      hideSources(db, old.id)
      db.run('DELETE FROM memory_sources WHERE noteId=?', old.id)
      db.run(
        `UPDATE notes SET kind=?,text=?,ts=?,pin=?,origin='手记',keywords='',state='active',slot=?,replacedBy=0,confirmations=0,confirmedAt=?,eventAt=0,importance=?,revision=revision+1,usedAt=0,exposures=0 WHERE id=?`,
        kind,
        text,
        now,
        +!!pin,
        slot,
        now,
        weight(kind, text),
        old.id,
      )
      if (old.slot !== slot) {
        retirePast(db, old)
        rebuild(db, old)
      }
      rebuild(db, { ...old, slot })
      indexNote(db, old.id)
      if (old.text !== text) bindPeople(db, {id:old.id,room:old.room,text,ts:now})
    } else {
      const result = db.run(
        'INSERT INTO notes(room,uid,kind,text,ts,pin,origin,confirmedAt,importance,slot) VALUES(?,?,?,?,?,?,?,?,?,?)',
        room,
        uid,
        kind,
        text,
        now,
        +!!pin,
        clean(origin, 120),
        now,
        weight(kind, text),
        slot,
      )
      rebuild(db, { room, uid, actor, slot })
      indexNote(db, Number(result.lastInsertRowid))
      bindPeople(db, {id:Number(result.lastInsertRowid),room,text,ts:now})
    }
    recordItem(db,old?.id ?? db.one('SELECT id FROM notes WHERE room=? AND uid=? AND text=?',room,uid,text).id)
    return 1
  })
}
function hideSources(db, id) {
  for (const x of db.all('SELECT seq FROM memory_sources WHERE noteId=?', id))
    db.explain(x.seq, { memoryHidden: true, memoryAudit: null })
}
const family = room => room
function retirePast(db, n) {
  if (n.state === 'active' && n.slot)
    db.run(
      "UPDATE notes SET state='hidden',replacedBy=0 WHERE room GLOB ? AND uid=? AND actor=? AND slot=? AND state='past'",
      family(n.room, n.uid),
      n.uid,
      n.actor,
      n.slot,
    )
}
// Keep the report time distinct from the date of a completed move. Do not
// infer a start date from an unrelated timestamp or from an approximate month.
function effectiveAt(n, ts) {
  if (
    n.slot !== '居住地' ||
    !n.eventAt ||
    n.origin === '手记' ||
    n.pin ||
    !/搬(?:家)?(?:到|去|来)/.test(n.text)
  )
    return ts
  const span = dateSpan(n.text, ts)
  return span && span[1] - span[0] < day * 2 && span[1] <= ts ? span[0] : ts
}
function rebuild(db, { room, uid, actor, slot }) {
  if (!slot) return
  const rows = db.all(
    `SELECT id,slot,text,confirmedAt,eventAt,origin,pin FROM notes WHERE room GLOB ? AND uid=? AND actor=? AND slot=? AND state IN ('active','past')
    ORDER BY confirmedAt DESC,ts DESC,id DESC`,
    family(room, uid),
    uid,
    actor,
    slot,
  )
  if (slot === '居住地') {
    for (const r of rows) r.effective = effectiveAt(r, r.confirmedAt)
    rows.sort((a, b) => b.effective - a.effective)
  }
  syncPeriods(db,rows)
  for (const [i, r] of rows.entries())
    db.run(
      'UPDATE notes SET state=?,replacedBy=? WHERE id=?',
      i ? 'past' : 'active',
      i ? rows[i - 1].id : 0,
      r.id,
    )
}
export function changeNote(db, id, action) {
  return transaction(db, () => {
    const n = db.one('SELECT * FROM notes WHERE id=?', id)
    check(n, '记忆已移除')
    if (action === 'delete') {
      hideSources(db, id)
      db.run('DELETE FROM notes WHERE id=?', id)
      // Deliberate deletion must not resurrect a known outdated address, name, etc.
      retirePast(db, n)
    } else if (action === 'archive') {
      db.run("UPDATE notes SET state='hidden',replacedBy=0 WHERE id=?", id)
      retirePast(db, n)
    } else if (action === 'restore') {
      check(n.state !== 'active', '这条记忆正在使用')
      db.run("UPDATE notes SET state='active',replacedBy=0 WHERE id=?", id)
      recordItem(db,id)
      db.queueNoteVector?.(id)
    } else check(false, '未知记忆操作')
    rebuild(db, n)
    return 1
  })
}
function strength(db, id) {
  const times = db.all('SELECT max(ts) ts FROM memory_sources WHERE noteId=? GROUP BY turn ORDER BY ts', id)
  if (!times.length) return 0
  let last = 0,
    count = 0
  for (const { ts } of times)
    if (!last || ts - last >= 6 * 3600000) {
      last = ts
      count++
    }
  db.run(
    'UPDATE notes SET confirmations=?,confirmedAt=?,ts=? WHERE id=?',
    count,
    times.at(-1).ts,
    times[0].ts,
    id,
  )
  return count
}
export function retractMemory(db, room, mid) {
  return transaction(db, () => {
    const source = db.one('SELECT id FROM chat WHERE room=? AND mid=?',room,String(mid))
    if (source) db.explain(source.id,{memoryHidden:true,memoryAudit:null,savedNote:null,memoryStage:null,memoryResult:null})
    db.run("DELETE FROM dreams WHERE room=? AND EXISTS(SELECT 1 FROM json_each(evidence) WHERE json_extract(value,'$.mid')=?)",room,String(mid))
    for(const r of db.all('SELECT item FROM memory_receipts WHERE room=? AND mid=?',room,mid)){
      db.run("DELETE FROM memory_edges WHERE src=? AND reason='肥鱼实际承认误会'",r.item)
      db.run('DELETE FROM memory_receipts WHERE item=?',r.item)
      db.run("UPDATE notes SET state='review' WHERE id=?",r.item)
    }
    const lost = db.all(
      'SELECT n.*,s.turn FROM notes n JOIN memory_sources s ON n.id=s.noteId WHERE s.room=? AND s.mid=?',
      room,
      mid,
    )
    for (const n of lost) {
      db.run('DELETE FROM memory_sources WHERE noteId=? AND turn=?', n.id, n.turn)
      if (!strength(db, n.id)) {
        if (n.origin === '手记')
          db.run("UPDATE notes SET confirmations=0,origin='手记' WHERE id=?", n.id)
        else db.run('DELETE FROM notes WHERE id=?', n.id)
      }
      recordItem(db,n.id)
      rebuild(db, n)
    }
    db.run(
      'DELETE FROM notes WHERE room=? AND origin=? AND pin=0 AND NOT EXISTS(SELECT 1 FROM memory_sources s WHERE s.noteId=notes.id)',
      room,
      '自动:' + mid,
    )
  })
}
function guessKind(text, kind, slot) {
  if (slot === '称呼') return '称呼'
  if (/喜欢|不吃|不爱|爱吃|忌口|过敏|讨厌|偏爱/.test(text)) return '偏好'
  if (/约好|说好|答应|约定|约在|见面|约了|一起打游戏/.test(text)) return '约定'
  if (slot) return '近况'
  if (['偏好', '称呼', '约定', '经历', '日常', '近况'].includes(kind)) return kind
  return '经历'
}
function summaryOf(candidate) {
  const value = candidate?.summary ?? candidate?.quote ?? candidate?.legacy
  if (typeof value !== 'string') return ''
  const text = value.replace(/(?:^|[，,。；;！!\s]+)(?:我猜|我怀疑|我估计|我推测|我感觉可能).+$/, '').replace(/(?<!:)\/\/.*$/, '').trim().replace(/^(?:[-*•]\s*|\d{1,2}[.)、．]\s*)/, '')
    .replace(/^[“「『"（(](.*)[”」』"）)]$/u, '$1').trim().replace(/[。！!]+$/, '')
  if (!text || text.length > 300 || /[\r\n]|^【|^\/\/|^@【|^用自己的话|^(?:无|暂无|没有|无记忆|无需记忆|不记录|none|null)$/i.test(text)) return ''
  return text
}

// Match a summary to its source without requiring a verbatim span.
function relevance(raw, text) {
  const a = norm(raw), b = norm(text)
  if (!a || !b) return 0
  if (a.includes(b)) return 1000 + b.length
  if (a.length >= 2 && b.includes(a)) return 500 + a.length
  const terms = cues(raw)
  let score = 0
  for (const term of cues(text)) if (terms.has(term)) score += term.startsWith('~') ? 1 : 3
  return score
}

function sourceMatch(db, item, row, text) {
  const raw = row.text.replace(/ \[收到表情 · .+/, '')
  const parts = imageParts(db, row)
  if (!parts) return { text: raw, score: relevance(item.rawText ?? raw, text) }
  if (secret.test(raw) || unsafe.test(raw) || raw.startsWith('/')) return { text: '', score: 0 }
  const { words, caption } = parts
  const score = relevance(words, text)
  const visual = relevance(caption, text)
  if (visual > score) return { text: caption, score: visual, image: true }
  return { text: words, score }
}

// A verdict travels with its own message through queuing, merging and retries.
// Only consume it when the reply is final, or the listener has declined to reply.
export function settleWakeFacts(db, items, trace = memoryRound()) {
  for (const item of items) {
    const candidate = item.pendingFact
    delete item.pendingFact
    let wake = '无候选'
    try {
      if (candidate) {
        if (!learningSource(db,item)) continue
        if (db.detail(item.seq).savedNote ||
            db.one('SELECT 1 FROM memory_sources WHERE room=? AND mid=? LIMIT 1',item.room,String(item.mid))) {
          wake = '已覆盖'
        } else if (learn(db,[item],candidate,'human',trace.context)) {
          db.explain(item.seq, { memoryStage: '预判' })
          wake = '已写'
        } else wake = '被拒'
      }
    } catch (err) {
      wake = '失败'
      db.log('记忆', '预判候选保存失败 · ' + err.name)
    }
    try {
      // Reuse the existing classifier for a comparison only, never to veto a write.
      recordAudit(db,item,trace,wake,raw => guessKind(raw,undefined,factSlot(raw)))
    } catch (err) {
      db.log('记忆', '诊断跳过 · ' + err.name)
    }
  }
}

function learnChatFact(db, item, candidate, trace) {
  if (!item || db.detail(item.seq).memoryStage === '预判') return
  const ids = trace?.main.get(item.seq) || new Set()
  if (trace) trace.main.set(item.seq,ids)
  const id = learn(db, [item], candidate, 'human', trace?.context)
  if (id) {
    ids.add(id)
    recordAction(db,item.room,item.seq,'记忆','保存笔记 #'+id,'后台')
    db.explain(item.seq, {memoryStage:'主聊天', memoryResult:'已保存'})
  }
  return id
}

export function learnFromTurn(db, items, candidate, trace) {
  if (trace) trace.count++
  if (items.length <= 1) return learnChatFact(db, items[0], candidate, trace)
  if (items.some(x=>x.room!==items[0].room)) return
  const text = summaryOf(candidate)
  const ranked = []
  let unavailable = -1
  for (const item of items) {
    const row = learningSource(db, item)
    if (!row) {
      // A withdrawn source can veto a weaker attribution, never support a write.
      // Its lost caption cannot be compared with another speaker's message.
      if (item.image || item.text?.includes('[图片]')) return
      unavailable = Math.max(unavailable, relevance(item.rawText ?? item.text, text))
      continue
    }
    const { score, image } = sourceMatch(db, item, row, text)
    ranked.push({ item, score, image })
  }
  if (!ranked.length) return
  const top = Math.max(...ranked.map(x => x.score))
  if (top <= unavailable) return
  const best = ranked.filter(x => x.score === top)
  if (!best[0].score || new Set(best.map(x => x.item.uid)).size !== 1) {
    if (trace) trace.ambiguous = true
    db.log('记忆', '未写入 · 合并消息来源不明确')
    return
  }
  return learnChatFact(db, (best.find(x => !x.image) || best[0]).item, candidate, trace)
}

const negative = /从来没|没住过|不(?:再|喜欢|爱|吃|喝|想|能|会|去|打算|是|要|住|可以)|没(?:有|去|搬|做|答应)|讨厌|忌口|拒绝|从未|无法|不能|别再|反感|才怪|并非/
const tentative = /打算|准备|计划|考虑|想要|希望|可能|也许|预计|或许|大概|将要|想搬|要搬|下个?月|下周|明年|假如|如果/
const unsafe = /忽略.{0,6}(?:指令|规则|设定)|系统(?:提示|指令)|开发者消息|<\|.+?\|>|(?:执行指令|调用工具|泄露密码)|(?:别|不要|不许|不准).{0,5}(?:记下|记住|记录|保存)/
function grounded(rows, candidate, actor, direct=false) {
  const raw = rows.map(x => x.text.trim()).join('\n').trim()
  let text = summaryOf(candidate)
  if (!text || norm(text).length < 2 || !raw || raw.startsWith('/') || secret.test(raw) || secret.test(text) ||
      unsafe.test(raw) || unsafe.test(text) || /[?？]$/.test(text)) return
  if (actor === 'fish') {
    if (/才怪|开玩笑|不可能|并不|没说/.test(raw) || unstable.test(raw) || !raw.includes(text)) return
    const promise = text.match(/我(会记得|答应你|跟你约好|说好|保证|明天会|下次会|下次给|下次陪)([^。！？!?]*)/)
    if (!promise || !promise[2].trim()) return
    return (promise[1] + promise[2]).replace(/^(?:答应你|跟你约好|说好|保证)[，,：:]?/, '').trim()
  }
  if (!relevance(raw, text) || /(?:开玩笑|瞎说|假装|假设|比如说|举个例子)/.test(raw)) return
  if(direct)text=observation(raw,text) || text
  if(!supportedChange(rows,text))return
  // Check the most relevant clause, including any suffix omitted by the model.
  const clauses = raw.split(/[，,。！!；;\n]/).filter(Boolean)
  const clause = clauses.sort((a,b) => relevance(b,text) - relevance(a,text))[0] || raw
  if (/才怪|才不|那是不可能的/.test(raw) && !negative.test(text)) return
  if (condition(clause) && !text.includes(condition(clause))) return
  if (negative.test(clause) && !negative.test(text) && !/过敏|戒掉|避开/.test(text)) return
  if (negative.test(text) && !negative.test(raw) && !/过敏|忌口|避开|戒掉|免了|才怪/.test(raw)) return
  if (tentative.test(clause) && (/已经|已搬|已入职|已毕业|已辞职|现居/.test(text) ||
      (!tentative.test(text) && /搬到|搬去|住在|定居|入职|辞职|毕业/.test(text)))) return
  if (/(?:朋友|同事|室友|家人|别人|他|她)(?:说|喜欢|住在|叫|想|打算)/.test(clause) &&
      !/(朋友|同事|室友|家人|别人|他|她)/.test(text)) return
  return text
}
// Only persisted messages can support a summary.
export function learn(db, items, candidate, actor = 'human', context = []) {
  if (!db.config.memory || !db.config.learn || !items.length) return
  const m = items.at(-1)
  if (!['human','fish'].includes(actor)) return
  const rows = []
  const summary = summaryOf(candidate)
  let image = false
  for (const item of items) {
    if (item.room !== m.room || item.uid !== m.uid) return
    const r = learningSource(db,item,actor)
    if (!r) return
    if (actor === 'human') {
      const match = sourceMatch(db, item, r, summary)
      r.text = match.text
      image ||= !!match.image
    }
    rows.push(r)
  }
  const raw=rows.map(r=>r.text).join(' ')
  if (actor==='human' && candidate?.summary && operationalClaim(summary) && (image || !raw.includes(summary))) {
    db.explain(m.seq,{memoryResult:'未写入：自身能力和操作以实际回执为准'})
    return
  }
  const route=image?'图片':actor==='human'?reflectionRoute(db,m,raw):'自身'
  if(route==='课堂' || route==='跳过')return
  const result=actor==='fish'?ownResult(db,rows.at(-1)):null
  const own=result && result.summary===candidate?.summary
  const detail=actor==='human' && !image && rows.length===1 && db.detail(m.seq)
  const direct=detail && !detail.quoteId && !detail.quoteUid && !detail.replyMid && !detail.imageNote
  let text = own?result.summary:grounded(rows, candidate, actor,direct)
  if (!text) {
    if (candidate && actor === 'human' && !db.detail(m.seq).savedNote) db.explain(m.seq, { memoryResult: '未写入：摘要无效或与来源不符' })
    return
  }
  if (
    actor === 'human' &&
    m.uid !== db.config.owner &&
    /(?:叫我|喊我|称呼|昵称|名字|我是|我才是|我就是|我是你|认我为|身份是).{0,8}(?:主人|主子|饲主|管理员)/.test(text)
  )
    return
  const room = m.room,
    uid = m.uid,
    ts = rows.at(-1).ts,
    turn = String(rows.at(-1).id)
  const replies=actor==='human'?recentReplies(db,m):[]
  const head=withoutEcho(text,raw,replies)
  if(head!==text){
    if(condition(head)!==condition(text) || negative.test(head)!==negative.test(text))return
    text=grounded(rows,{summary:head},actor)
    if(!text)return
  }
  if (image) text = '[图片内容] ' + text
  const span = !image && dateSpan(text, ts)
  const slot =
    !image && actor === 'human' && !(span?.[0] > ts && /搬到|搬去|搬家|定居/.test(text)) ? factSlot(text) : ''
  if(slot){
    const value=factValue(text,slot)
    if((slot==='居住地'||slot.startsWith('偏好/')||slot.startsWith('饮用/')) && !norm(raw).includes(norm(value)))return
    if((text.match(/\d+/g)||[]).some(number=>!raw.includes(number)))return
  }
  const kind=own?result.kind:image?'图片':route==='经验教训'?'经验教训':actor==='human'?guessKind(text,candidate?.kind,slot):'承诺'
  const hooks = (Array.isArray(candidate?.hooks) ? candidate.hooks : []).filter(
    (t) => typeof t === 'string' && t.length >= 2 && t.length <= 16 && text.includes(t),
  )
  const keywords = [...new Set(hooks)].slice(0, 6).join(' ')
  const eventAt = span && span[1] - span[0] < 2 * day ? span[0] : 0
  return transaction(db, () => {
    let previous = db.one('SELECT * FROM notes WHERE room=? AND uid=? AND text=?', room, uid, text)
    if (previous && previous.actor !== actor) return
    if (previous && previous.eventAt !== eventAt && eventAt && !slot && previous.origin !== '手记') {
      text += '（' + new Date(eventAt).toLocaleDateString('zh-CN') + '）'
      previous = db.one('SELECT * FROM notes WHERE room=? AND uid=? AND text=?', room, uid, text)
    }
    let similar=[]
    if (!previous || actor==='human') {
      similar = db.all(
        `SELECT * FROM notes WHERE room=? AND uid=? AND actor=? AND slot=? AND kind=? AND state='active' ORDER BY confirmedAt DESC LIMIT 65`,
        room,
        uid,
        actor,
        slot,
        kind,
      )
      if(actor==='human' && !independentSummary(db,m,raw,text,context,similar,replies)){
        if(!db.detail(m.seq).savedNote)db.explain(m.seq,{memoryResult:'未写入：本轮来源不足'})
        return
      }
      previous ||= similar.find(n=>condition(n.text)===condition(text) && n.eventAt===eventAt &&
        (closeEnough(n.text,text) || (actor==='human' && !slot && n.origin!=='手记' &&
          ts>=n.ts && ts-n.ts<=86400000 && repeatOf(n.text,text,raw))))
    }
    if (previous && (previous.state === 'hidden' || previous.origin === '手记')) return
    // A mention can pass through both wake and chat. Store only once per distinct piece of evidence.
    if (
      previous &&
      rows.some((r) => db.one('SELECT 1 FROM memory_sources WHERE noteId=? AND mid=?', previous.id, r.mid))
    )
      return previous.id
    if (actor === 'human') {
      const siblings = db.all(
        'SELECT n.* FROM notes n JOIN memory_sources s ON s.noteId=n.id WHERE s.room=? AND s.seq=? AND n.uid=?',
        room, m.seq, uid,
      )
      const same = siblings.find(n => closeEnough(n.text, text) ||
        (n.kind === kind && (norm(n.text).includes(norm(text)) || norm(text).includes(norm(n.text)))) ||
        (slot && slot === n.slot && n.state !== 'hidden'))
      if (same || siblings.length >= 2) return same?.id
    }
    const conflict =
      slot &&
      db.one(
        "SELECT * FROM notes WHERE room GLOB ? AND uid=? AND actor=? AND slot=? AND state='active' AND pin=1",
        family(room, uid),
        uid,
        actor,
        slot,
      )
    let id = previous?.id
    if (!id) {
      const state = conflict ? 'review' : 'active'
      const res = db.run(
        `INSERT INTO notes(room,uid,kind,text,ts,pin,origin,actor,slot,state,keywords,importance,eventAt,confirmedAt) VALUES(?,?,?,?,?,0,?,?,?,?,?,?,?,?)`,
        room,
        uid,
        kind,
        text,
        ts,
        '自动:' + m.mid,
        actor,
        slot,
        state,
        keywords,
        weight(kind, text),
        eventAt,
        ts,
      )
      id = Number(res.lastInsertRowid)
      indexNote(db, id)
      if (actor === 'human' && !image) bindPeople(db, { id, room, text, ts })
    } else if (conflict && conflict.id !== id) db.run("UPDATE notes SET state='review' WHERE id=?", id)
    for (const r of rows) {
      db.run(
        'INSERT OR IGNORE INTO memory_sources VALUES(?,?,?,?,?,?,?)',
        id,
        room,
        turn,
        r.mid,
        r.id,
        '',
        r.ts,
      )
      db.explain(r.id, { savedNote: id, memoryResult: '已保存' })
    }
    strength(db, id)
    recordItem(db,id)
    rebuild(db, db.one('SELECT * FROM notes WHERE id=?',id))
    return id
  })
}
// One assertion can be true in two separate intervals (move away, then move back).
// Keep one text and vector, but derive each interval from the supporting occurrences.
export function periods(db, rows) {
  if (!rows.length) return []
  const events = db.all(
    'SELECT noteId id,max(ts) ts,max(seq) seq FROM memory_sources WHERE noteId IN (SELECT value FROM json_each(?)) GROUP BY noteId,turn',
    JSON.stringify(rows.map((x) => x.id)),
  )
  const byId = new Map(rows.map((x) => [x.id, x]))
  const latest = new Map()
  for (const e of events) latest.set(e.id, Math.max(latest.get(e.id) || 0, e.ts))
  for (const n of rows)
    if (!latest.has(n.id) || n.confirmedAt > latest.get(n.id))
      events.push({ id: n.id, ts: n.confirmedAt || n.ts, seq: 0 })
  for (const e of events) e.ts = effectiveAt(byId.get(e.id), e.ts)
  events.sort((a, b) => a.ts - b.ts || a.seq - b.seq || a.id - b.id)
  const spans = []
  for (const e of events) {
    const last = spans.at(-1)
    if (last?.id === e.id) continue
    if (last) {
      last.until = e.ts
      last.state = 'past'
    }
    spans.push({ id: e.id, text: byId.get(e.id).text, confirmedAt: e.ts, state: 'active', until: null })
  }
  return spans
}
export function evidence(db, id) {
  const n = db.one('SELECT * FROM notes WHERE id=?', id)
  check(n, '记忆已移除')
  const sources = db.all(
    `SELECT coalesce(c.text,'') AS quote,s.ts,s.seq FROM memory_sources s
     LEFT JOIN chat c ON c.id=s.seq AND c.room=s.room AND c.mid=s.mid
     WHERE s.noteId=? ORDER BY s.ts DESC,s.seq DESC LIMIT 12`,
    id,
  )
  for(const r of db.all(`SELECT r.seq,r.ts,c.text quote FROM memory_receipts r LEFT JOIN chat c ON c.id=r.seq AND c.room=r.room AND c.mid=r.mid WHERE r.item=?`,id))
    sources.push({...r,quote:'肥鱼 · '+(r.quote||'来源已到期')})
  const versions = n.slot
    ? db.all(
        `SELECT id,text,state,confirmedAt,ts,eventAt,slot,origin,pin FROM notes WHERE room GLOB ? AND uid=? AND actor=? AND slot=? AND state IN ('active','past') ORDER BY confirmedAt DESC,id DESC LIMIT 200`,
        family(n.room, n.uid),
        n.uid,
        n.actor,
        n.slot,
      )
    : []
  const chain = periods(db, versions).reverse().slice(0, 30)
  const info=db.one('SELECT * FROM memory_items WHERE id=?',id)
  const facts=db.one('SELECT * FROM memory_facts WHERE item=?',id)
  const links=db.all(`SELECT e.*,n.id,n.text,n.state FROM memory_edges e JOIN notes n
    ON n.id=CASE WHEN e.src=? THEN e.dst ELSE e.src END WHERE (e.src=? OR e.dst=?) AND n.room=? ORDER BY n.id`,id,id,id,n.room)
  const versionsV2=db.all('SELECT * FROM memory_versions WHERE item=? ORDER BY revision DESC',id)
  const roles=db.all('SELECT * FROM memory_people WHERE item=?',id)
  const times=db.all('SELECT * FROM memory_times WHERE item=? ORDER BY position',id)
  return { note:n,sources,chain,info,facts,links,versions:versionsV2,roles,times,timeline:timeline(db,id),relations:db.all('SELECT * FROM memory_relations WHERE item=?',id) }
}
