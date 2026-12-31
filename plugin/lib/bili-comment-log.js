import { gzipSync, gunzipSync } from 'node:zlib'
import { check, clean, dayStart } from './config.js'
import { transaction } from './ledger.js'
import { biliNumber } from './bili-discussion.js'

export function initBiliComments(db) {
  initTable(db, 'bili')
  initTable(db, 'douyin')
}
// Both ledgers use mid/bvid for account key and video ID. Only the table
// selected here may enter SQL. Douyin stores a digest, never the login ID.
function ledger(site) {
  return site === 'douyin' ? 'douyin_comments' : 'bili_comments'
}
function initTable(db, site) {
  const table = ledger(site)
  db.db.exec(`CREATE TABLE IF NOT EXISTS ${table}(
    id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, watch INTEGER NOT NULL UNIQUE,
    mid TEXT NOT NULL, bvid TEXT NOT NULL, aid TEXT NOT NULL, part INTEGER NOT NULL,
    title TEXT NOT NULL, up TEXT NOT NULL, level INTEGER NOT NULL,
    target TEXT NOT NULL, root TEXT NOT NULL, name TEXT NOT NULL, original TEXT NOT NULL,
    body TEXT NOT NULL, state TEXT NOT NULL, note TEXT NOT NULL, own TEXT NOT NULL DEFAULT '',
    history TEXT NOT NULL, snapshot BLOB NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ${table}_day ON ${table}(ts,state);
  CREATE UNIQUE INDEX IF NOT EXISTS ${table}_once ON ${table}(mid,bvid)
    WHERE state IN ('sending','sent','unknown');`)
  transaction(db, () => {
    const note = '发布中断，结果未确认，不再自动重发'
    const result = db.run(`UPDATE ${table} SET state='unknown',note=? WHERE state='sending'`, note)
    if (site === 'douyin' && result.changes) pauseDouyin(db, note)
  })
}
export function pauseDouyin(db, note) {
  db.set('douyinComment:paused', note)
  db.set('douyinComment:last', { ts: Date.now(), status: 'unknown', note })
}
export function clearDouyinPause(db) {
  check(!db.one("SELECT 1 FROM douyin_comments WHERE state='sending'"), '正在发布，请稍后核对')
  db.set('douyinComment:paused', '')
  return true
}
function limit(db, site) {
  return site === 'douyin' ? db.config.douyinCommentLimit : db.config.budget
}
export function recentBodies(db, site, mid) {
  return db.all(`SELECT body FROM ${ledger(site)} WHERE mid=? AND state='sent' ORDER BY id DESC LIMIT 25`, mid)
}
export function remaining(db, now = dayStart(), site = 'bili') {
  const { n } = db.one(
    `SELECT count(*) n FROM ${ledger(site)} WHERE ts>=? AND state IN ('sending','sent','unknown')`,
    now,
  )
  return Math.max(0, limit(db, site) - n)
}
export function recorded(db, mid, bvid, site = 'bili') {
  return !!db.one(
    `SELECT 1 FROM ${ledger(site)} WHERE mid=? AND bvid=? AND state IN ('sent','sending','unknown')`,
    mid,
    bvid,
  )
}
export function reserve(db, entry, info, choice, request, history, blocked = '') {
  // These are the exact text-only requests after the video has been interpreted.
  // Unlike a QQ snapshot, a comment must survive deletion of the watch row.
  const snapshot = gzipSync(JSON.stringify(request), { level: 3 })
  const site = info.site || 'bili'
  const target = choice.target
  return transaction(db, () => {
    if (
      !remaining(db, dayStart(), site) ||
      (site === 'douyin' && db.get('douyinComment:paused')) ||
      recorded(db, info.mid, info.bvid, site) ||
      db.one(`SELECT 1 FROM ${ledger(site)} WHERE watch=?`, entry.id)
    )
      return 0
    const result = db.run(
      `INSERT INTO ${ledger(site)}
        (ts,watch,mid,bvid,aid,part,title,up,level,target,root,name,original,body,state,note,history,snapshot)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      Date.now(),
      entry.id,
      info.mid,
      info.bvid,
      info.aid || '',
      info.part || 1,
      clean(entry.title, 220),
      clean(entry.author, 80),
      (target?.level || 0) + 1,
      target?.id || '0',
      target?.root || '0',
      target?.name || '',
      target?.full || target?.text || '',
      choice.text,
      blocked ? 'blocked' : 'sending',
      blocked,
      JSON.stringify(history),
      snapshot,
    )
    return Number(result.lastInsertRowid)
  })
}
export function receipt(db, id, state, note = '', own = '', site = 'bili') {
  return transaction(db, () => updateReceipt(db, id, state, note, own, site))
}
function updateReceipt(db, id, state, note, own, site) {
  if (site === 'douyin' && state !== 'sent') pauseDouyin(db, note || '发布未确认，请人工核对')
  check(['sent', 'failed', 'unknown'].includes(state), '无效的发布结果')
  const row = db.run(
    `UPDATE ${ledger(site)} SET state=?,note=?,own=? WHERE id=? AND state='sending'`,
    state,
    clean(note, 180),
    biliNumber(own),
    id,
  )
  check(row.changes === 1, '发布记录已变化，请刷新查看')
}
export function commentPage(db, p = {}) {
  const site = p.site === 'douyin' ? 'douyin' : 'bili'
  const filters = {
    all: "state='sent'",
    root: "state='sent' AND level=1",
    reply: "state='sent' AND level>1",
    other: "state<>'sent'",
  }
  const filter = Object.hasOwn(filters, p.filter) ? filters[p.filter] : filters.all
  const query = clean(p.q, 120)
  const where =
    filter +
    " AND (?='' OR instr(lower(title||' '||up||' '||bvid||' '||name||' '||original||' '||body),lower(?))>0)"
  const stats = db.one(
    `SELECT count(*) FILTER(WHERE state='sent') AS total,
      count(*) FILTER(WHERE state='sent' AND ts>=?) AS today,
      count(*) FILTER(WHERE state='sent' AND level=1) AS root,
      count(*) FILTER(WHERE state='sent' AND level>1) AS reply,
      count(*) FILTER(WHERE state<>'sent') AS other,
      count(*) FILTER(WHERE state IN ('sending','unknown') AND ts>=?) AS reserved FROM ${ledger(site)}`,
    dayStart(),
    dayStart(),
  )
  const size = 15
  const count = db.one(`SELECT count(*) n FROM ${ledger(site)} WHERE ` + where, query, query).n
  const page = Math.max(1, Math.min(Math.ceil(count / size), Math.trunc(Number(p.page)) || 1))
  const items = db
    .all(
      `SELECT id,ts,mid,bvid,part,title,up,level,name,original,body,state,note,own,history
    FROM ${ledger(site)} WHERE ` +
        where +
        ' ORDER BY id DESC LIMIT ? OFFSET ?',
      query,
      query,
      size,
      (page - 1) * size,
    )
    .map(({ history, own, ...row }) => {
      const video = site === 'douyin' ? 'https://www.douyin.com/video/' + row.bvid : 'https://www.bilibili.com/video/' + row.bvid + (row.part > 1 ? '?p=' + row.part : '')
      const trace = JSON.parse(history)
      return {
        ...row,
        site,
        precise: !!own && site === 'bili',
        url: video + (own && site === 'bili' ? '#reply' + own : ''),
        classroomReturns: trace.returns,
        blockedHit: trace.blockedHit,
      }
    })
  return {
    stats,
    limit: limit(db, site),
    pausedReason: site === 'douyin' ? db.get('douyinComment:paused', '') : '',
    count,
    page,
    pages: Math.ceil(count / size),
    items,
    last: db.get(site + 'Comment:last', null),
  }
}
export function commentLesson(db, p) {
  const site = p.target === 'douyin:comment' ? 'douyin' : 'bili'
  const row = db.one(
    `SELECT id,body AS text,mid,title,level,name,original,snapshot FROM ${ledger(site)}
    WHERE id=? AND mid=? AND state<>'sending'`,
    Number(p.id),
    String(p.bot || ''),
  )
  check(row, '这条评论没有可用的课堂记录')
  const request = JSON.parse(gunzipSync(row.snapshot).toString('utf8'))
  check(request?.system && request?.input && !request.images?.length, '评论上下文不完整，无法按原场景测试')
  return { room: request.room || site + ':' + row.mid, row, request, exact: true, comment: true }
}
