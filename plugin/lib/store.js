import { initViewing, pruneViewing } from './viewing.js'
import { autoNames } from './art-categories.js'
import { initV2 } from './memory-v2.js'
import { initDreams } from './dream-store.js'
import { initMethods } from './method-store.js'
import { initArtOrder } from './art-order.js'
import { initPacks } from './art-packs.js'
import { errorStart, scheduleErrorReset, initErrors, logEvent } from './errors.js'
import { initActions } from './actions.js'
import { initNotePeople } from './note-people.js'
import { initPictures, prunePictures } from './chat-images.js'
import { initSessions, clearSession } from './session.js'
import { initWatchCache } from './watch-cache.js'
import { initUsage } from './usage.js'
import { initLessonCache, trimLessonCache } from './lesson-cache.js'
import { initBiliComments } from './bili-comment-log.js'
import { initAvatarCache } from './avatar-cache.js'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { clean, loadSettings, check, dayStart } from './config.js'
import { artHasMeaning, splitStickerTags } from './catalog.js'

import { words } from './cues.js'
import { initMemory, saveNote, transaction, retractMemory } from './ledger.js'
import { recall } from './recall.js'
import { initProfiles } from './profiles.js'
import { initAgents, releaseContext } from './agent-guard.js'
import { initReunions } from './reunion.js'
import { initSlang } from './slang.js'
export function rank(rows, query, limit, now = Date.now()) {
  const terms = new Set(words(query)),
    docs = rows.map((row) => ({ ...row, terms: words(row.text) }))
  const length = docs.reduce((n, d) => n + d.terms.length, 0) / (docs.length || 1) || 1
  const counts = new Map()
  for (const d of docs)
    for (const t of new Set(d.terms)) if (terms.has(t)) counts.set(t, (counts.get(t) || 0) + 1)
  for (const d of docs) {
    const tf = new Map()
    for (const t of d.terms) if (terms.has(t)) tf.set(t, 1 + (tf.get(t) || 0))
    let score = 0
    for (const [t, n] of tf) {
      const df = counts.get(t)
      score +=
        (Math.log(1 + (docs.length - df + 0.5) / (df + 0.5)) * n * 2.2) /
        (n + 1.2 * (0.25 + (0.75 * d.terms.length) / length))
    }
    const fresh = Math.exp(-Math.max(0, now - d.ts) / 2592000000)
    d.score =
      score * (0.65 + 0.35 * fresh) +
      (d.pin ? 1000 : 0) +
      (d.kind === '偏好' && fresh > 0.4 ? 0.12 * fresh : 0)
  }
  return docs
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score || b.ts - a.ts)
    .slice(0, limit)
    .map(({ terms, score, ...d }) => d)
}
export function mediaType(b) {
  if (b.length < 16) return ''
  if (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png'
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image/jpeg'
  if (/^GIF8[79]a/.test(b.toString('ascii', 0, 6))) return 'image/gif'
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  return ''
}
const limitAffinity = value => Math.max(-20, Math.min(100, value))

export class Store {
  constructor(home) {
    mkdirSync(home, { recursive: true, mode: 0o700 })
    this.home = home
    this.db = new DatabaseSync(join(home, 'pond.sqlite'))
    const legacy = !this.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='initiative'")
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=2000; PRAGMA secure_delete=ON;
   CREATE TABLE IF NOT EXISTS prefs(k TEXT PRIMARY KEY,v TEXT);
   CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,ts INT,category TEXT,detail TEXT);
   CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY AUTOINCREMENT,ts INT,room TEXT,uid TEXT,nick TEXT,mid TEXT,text TEXT,mine INT,reason TEXT,UNIQUE(room,mid));
   CREATE INDEX IF NOT EXISTS chat_day ON chat(ts);
   CREATE INDEX IF NOT EXISTS chat_scope ON chat(room,ts);
   CREATE INDEX IF NOT EXISTS chat_recent ON chat(room,id DESC);
   CREATE TABLE IF NOT EXISTS dialogue(id INTEGER PRIMARY KEY,data TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS lesson_requests(round TEXT PRIMARY KEY,source INTEGER,payload BLOB NOT NULL);
   CREATE INDEX IF NOT EXISTS lesson_by_source ON lesson_requests(source);
   CREATE TRIGGER IF NOT EXISTS drop_lesson_source AFTER DELETE ON chat BEGIN
    DELETE FROM lesson_requests WHERE source=old.id;
   END;
   CREATE TRIGGER IF NOT EXISTS drop_lesson_reply AFTER DELETE ON dialogue BEGIN
    DELETE FROM lesson_requests WHERE round=json_extract(old.data,'$.round');
   END;
   CREATE TRIGGER IF NOT EXISTS hide_lesson AFTER UPDATE OF data ON dialogue WHEN json_extract(new.data,'$.memoryHidden')=1 BEGIN
    DELETE FROM lesson_requests WHERE source=new.id OR round=json_extract(new.data,'$.round');
   END;
   CREATE TRIGGER IF NOT EXISTS drop_dialogue AFTER DELETE ON chat BEGIN DELETE FROM dialogue WHERE id=old.id; END;
   CREATE TABLE IF NOT EXISTS cadence(bot TEXT,target TEXT,uid TEXT,daily INT,passive INT,PRIMARY KEY(bot,target,uid));
   CREATE TABLE IF NOT EXISTS participation(room TEXT,uid TEXT,percent INT,credit REAL,PRIMARY KEY(room,uid));
   CREATE TABLE IF NOT EXISTS initiative(room TEXT,uid TEXT,attempt INT DEFAULT 0,last INT DEFAULT 0,day INT DEFAULT 0,n INT DEFAULT 0,PRIMARY KEY(room,uid));
   CREATE TABLE IF NOT EXISTS contacts(bot TEXT,target TEXT,name TEXT,ts INT,PRIMARY KEY(bot,target));
   CREATE TABLE IF NOT EXISTS work(id INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT,owner TEXT,mid TEXT,session TEXT DEFAULT '',status TEXT,started INT,ended INT DEFAULT 0);
   CREATE INDEX IF NOT EXISTS work_room ON work(room,owner,id DESC);
   CREATE TABLE IF NOT EXISTS people(room TEXT,uid TEXT,nick TEXT,ts INT,affinity REAL,mood REAL,turns INT,PRIMARY KEY(room,uid));
   CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT,uid TEXT,kind TEXT,text TEXT,ts INT,pin INT DEFAULT 0,origin TEXT,UNIQUE(room,uid,text));
   CREATE INDEX IF NOT EXISTS person_history ON chat(room,uid,ts);
   CREATE INDEX IF NOT EXISTS note_scope ON notes(room,uid);
   CREATE TABLE IF NOT EXISTS art(id INTEGER PRIMARY KEY AUTOINCREMENT,hash TEXT UNIQUE,name TEXT,tags TEXT,type TEXT,bytes BLOB,enabled INT,origin TEXT,uses INT DEFAULT 0,last INT DEFAULT 0);
   CREATE TABLE IF NOT EXISTS watches(id INTEGER PRIMARY KEY AUTOINCREMENT,ts INT,site TEXT,url TEXT,title TEXT,author TEXT,summary TEXT,evidence TEXT,shared TEXT,source TEXT);
   CREATE INDEX IF NOT EXISTS watch_url ON watches(url);
   CREATE TABLE IF NOT EXISTS usage(ts INT,room TEXT,kind TEXT,ms INT,tokens INT);
   CREATE INDEX IF NOT EXISTS usage_time ON usage(ts);`)
    const peopleCols = new Set(this.all('PRAGMA table_info(people)').map((row) => row.name))
    if (!peopleCols.has('role')) this.db.exec("ALTER TABLE people ADD COLUMN role TEXT DEFAULT ''")
    const fields = new Set(this.all('PRAGMA table_info(art)').map((row) => row.name))
    const extra = {
      caption: "TEXT DEFAULT ''",
      visible_text: "TEXT DEFAULT ''",
      noCategory: "INTEGER NOT NULL DEFAULT 1",
      category: "TEXT DEFAULT ''",
      auto: "TEXT DEFAULT ''",
      score: 'REAL DEFAULT 0',
      vector: 'BLOB',
      vectorDeferred: 'INTEGER NOT NULL DEFAULT 0',
      signature: "TEXT DEFAULT ''",
      fit: "TEXT DEFAULT ''",
      review: "TEXT DEFAULT ''",
      suggested: "TEXT DEFAULT ''",
      semanticSource: "TEXT DEFAULT ''",
      revision: 'INTEGER DEFAULT 0',
      bytesCount: 'INTEGER DEFAULT 0',
      thumbnail: 'BLOB',
      vhash: "TEXT DEFAULT ''",
    }
    for (const [k, type] of Object.entries(extra))
      if (!fields.has(k)) this.db.exec('ALTER TABLE art ADD COLUMN ' + k + ' ' + type)
    this.db
      .exec(`CREATE TABLE IF NOT EXISTS art_sources(hash TEXT, path TEXT, pack TEXT, folder TEXT, description TEXT, PRIMARY KEY(hash,path));
      CREATE INDEX IF NOT EXISTS art_files ON art_sources(hash);
      CREATE INDEX IF NOT EXISTS art_queue ON art(enabled,last);
      DELETE FROM art WHERE origin='鱼塘';
      UPDATE art SET fit='', review='', suggested='' WHERE fit<>'' OR review<>'' OR suggested<>'';`)
    transaction(this, () => {
      initPacks(this)
      initArtOrder(this)
      this.run("UPDATE art SET noCategory=(category='') WHERE noCategory<>(category='')")
      // A confirmed category supersedes the suggestion without changing embedding input.
      this.run("UPDATE art SET auto='',score=0 WHERE category<>'' AND auto<>''")
      // Only manual categories change the embedding input. Preserve all other vectors.
      if (!this.get('artManualCategoryVectorV1', false)) {
        this.run("UPDATE art SET vector=NULL,signature='',score=0,vectorDeferred=1 WHERE trim(category)<>'' AND vector IS NOT NULL")
        this.set('artManualCategoryVectorV1', true)
      }
    })
    this.library = join(home, 'library')
    mkdirSync(this.library, { recursive: true })
    this.config = { ...loadSettings(this.get('config', {})), images: true }
    delete this.config.frames // Retire the legacy video frame setting without rewriting stored preferences.
    this.config.blocked = this.config.blocked.filter((uid) => uid !== this.config.owner)
    // Keep the existing day's allowance when upgrading from 1.1. A stored counter is never reset on reload.
    if (legacy)
      this.run(
        `INSERT OR IGNORE INTO initiative(room,uid,last,day,n)
        SELECT room,'',max(ts),?,count(*) FROM chat WHERE mine=1 AND reason='主动' AND ts>=?
        GROUP BY room`,
        dayStart(),
        dayStart(),
      )
    initMemory(this)
    initActions(this)
    initProfiles(this)
    transaction(this, () => initNotePeople(this))
    initDreams(this)
    initMethods(this)
    initAgents(this)
    initReunions(this)
    initSlang(this)
    transaction(this, () => initErrors(this))
    initUsage(this)
    initWatchCache(this)
    initLessonCache(this)
    initBiliComments(this)
    this.db.exec(`CREATE TABLE IF NOT EXISTS watch_vectors(watch INTEGER PRIMARY KEY,revision TEXT,signature TEXT,data BLOB);
      CREATE TRIGGER IF NOT EXISTS clear_watch_vector AFTER DELETE ON watches
      BEGIN DELETE FROM watch_vectors WHERE watch=old.id; END;`)
    initAvatarCache(this)
    initPictures(this)
    initViewing(this)
    initSessions(this)
    transaction(this,()=>initV2(this))
    this.trim()
    scheduleErrorReset(this)
  }
  all(sql, ...args) {
    return this.db.prepare(sql).all(...args)
  }
  one(sql, ...args) {
    return this.db.prepare(sql).get(...args)
  }
  run(sql, ...args) {
    return this.db.prepare(sql).run(...args)
  }
  get(k, fallback) {
    const row = this.one('SELECT v FROM prefs WHERE k=?', k)
    return row ? JSON.parse(row.v) : fallback
  }
  set(k, v) {
    this.run('INSERT OR REPLACE INTO prefs VALUES(?,?)', k, JSON.stringify(v))
  }
  save(c) {
    c = { ...c, images: true }
    // Turning sharing off is final for queued videos. Re-enabling it later
    // must never release an old batch into QQ.
    const keepBili = c.learn && c.memory && c.roamB && c.share === 'auto'
    const keepDouyin = c.learn && c.memory && c.roamD && c.dyShare === 'auto'
    if (!keepBili || !keepDouyin) {
      this.run(
        `UPDATE reunions SET state='cancelled',revision=revision+1
        WHERE state='open' AND watch IN (SELECT id FROM watches
        WHERE (site='bili' AND ?=0) OR (site='douyin' AND ?=0))`,
        Number(!!keepBili),
        Number(!!keepDouyin),
      )
    }
    this.set('config', c)
    this.config = c
  }
  log(category, detail, failed, error) {
    logEvent(this, category, detail, failed, error)
  }
  trim() {
    this.run('DELETE FROM error_log WHERE ts<?', errorStart())
    pruneViewing(this)
    trimLessonCache(this)
    this.run('DELETE FROM reunions WHERE expires<=?', Date.now())
    this.run('DELETE FROM chat WHERE ts<?', Date.now() - this.config.retention * 86400000)
    this.run(`DELETE FROM qq_agent_holds WHERE NOT EXISTS (
      SELECT 1 FROM chat WHERE room=qq_agent_holds.room AND id BETWEEN firstId AND lastId)`)
    prunePictures(this)
    this.run('DELETE FROM work WHERE ended>0 AND ended<?', Date.now() - this.config.retention * 86400000)
    this.run('DELETE FROM slang_turns WHERE ts<?', Date.now() - 86400000)
    this.run('DELETE FROM fish_embed_usage WHERE ts<?',Date.now() - 31 * 86400000)
    this.run('DELETE FROM usage WHERE ts<?', Date.now() - 31 * 86400000)
    this.db.exec(
      'DELETE FROM events WHERE id<=(SELECT max(id)-400 FROM events); DELETE FROM watches WHERE id<=(SELECT max(id)-500 FROM watches)',
    )
  }
  memoryMode(room) {
    return this.get('memoryMode:' + room, 'on')
  }
  canRead(room) { return this.memoryMode(room) !== 'off' }
  canLearn(room) { return this.memoryMode(room) === 'on' }
  roomConfig(room) {
    const mode = this.memoryMode(room)
    const config = this.get('stickers:' + room, true)
      ? this.config : { ...this.config, stickers: false, collect: false }
    if (mode === 'on') return config
    return { ...config, memory: mode !== 'off' && config.memory, learn: false, slangLearn: false }
  }
  chat(m, reason, mine = 0) {
    const r = this.run(
      'INSERT OR IGNORE INTO chat(ts,room,uid,nick,mid,text,mine,reason) VALUES(?,?,?,?,?,?,?,?)',
      Date.now(),
      m.room,
      m.uid,
      m.nick,
      m.mid,
      clean(m.text, 1800),
      mine,
      reason,
    )
    if (r.changes && !this.canLearn(m.room)) this.explain(Number(r.lastInsertRowid), { noLearn: true })
    return r.changes ? Number(r.lastInsertRowid) : 0
  }
  explain(id, patch) {
    if (!id || !this.db.isOpen) return
    if (patch.noLearn === true) {
      const row = this.one('SELECT room,mid FROM chat WHERE id=?', id)
      const previous = this.detail(id)
      if (row && (previous.savedNote || this.one('SELECT 1 FROM memory_sources WHERE seq=? UNION ALL SELECT 1 FROM memory_receipts WHERE seq=? LIMIT 1',id,id)))
        retractMemory(this,row.room,row.mid)
      if (previous.memoryAudit) patch = {...patch, memoryAudit:null}
    }
    this.run(
      `INSERT INTO dialogue(id,data) SELECT id,? FROM chat WHERE id=?
       ON CONFLICT(id) DO UPDATE SET data=json_patch(data,excluded.data)`,
      JSON.stringify(patch),
      id,
    )
  }
  detail(id) {
    return JSON.parse(this.one('SELECT data FROM dialogue WHERE id=?', id)?.data || '{}')
  }
  contextStart(room) {
    return this.get('contextStart:' + room, 0)
  }
  resetContext(room, seq) {
    releaseContext(this, room)
    clearSession(this, room, '清空上下文')
    this.set('contextStart:' + room, seq)
    this.run(
      `DELETE FROM reunions WHERE sent=0 AND ((room=? AND (source<=? OR clue<=?))
      OR edited IN (SELECT id FROM chat WHERE room=? AND id<=?))`,
      room,
      seq,
      seq,
      room,
      seq,
    )
  }
  setRole(room, uid, role, nick = '') {
    if (!room || !uid || !this.db.isOpen) return
    const cleanRole = ['owner', 'admin'].includes(role) ? role : ''
    const existing = this.one('SELECT 1 FROM people WHERE room=? AND uid=?', room, uid)
    if (existing) {
      if (nick) this.run('UPDATE people SET role=?, nick=? WHERE room=? AND uid=?', cleanRole, clean(nick, 48), room, uid)
      else this.run('UPDATE people SET role=? WHERE room=? AND uid=?', cleanRole, room, uid)
    } else if (cleanRole || nick) {
      this.run(
        'INSERT OR IGNORE INTO people(room,uid,nick,ts,affinity,mood,turns,role) VALUES(?,?,?,0,0,0,0,?)',
        room,
        uid,
        clean(nick, 48),
        cleanRole,
      )
    }
  }
  roomRoles(room, bridge) {
    const map = new Map()
    if (!room || !this.db.isOpen) return map
    for (const row of this.all("SELECT uid, role FROM people WHERE room=? AND role IN ('owner','admin')", room)) {
      if (row?.uid && row?.role) map.set(String(row.uid), row.role)
    }
    const bot = String(room).split(':')[0]
    const botRole = this.selfGroupRole(room, bridge)
    if (bot && botRole) map.set(bot, botRole)
    return map
  }
  roomAgents(room) {
    const set = new Set()
    if (!room || !this.db.isOpen) return set
    try {
      for (const row of this.all('SELECT uid FROM qq_room_agents WHERE room=?', room)) {
        if (row?.uid) set.add(String(row.uid))
      }
    } catch {}
    return set
  }
  selfGroupRole(room, bridge) {
    if (!room || !String(room).includes(':g:')) return ''
    return bridge?.selfGroupRole?.(room) || this.get('selfRole:' + room, '') || ''
  }
  selfDisplayName(room, bridge) {
    const bot = String(room || '').split(':')[0] || bridge?.self || ''
    const isGroup = String(room || '').includes(':g:')
    const groupCard = isGroup ? bridge?.selfGroupCard?.(room) || this.get('selfCard:' + room, '') : ''
    const qqNick = (bridge?.self === bot ? bridge?.nickname : '') || (bot ? this.get('selfNickname:' + bot, '') : '')
    return clean(groupCard || qqNick || this.config?.name || '我', 48)
  }
  setContactName(bot, target, name) {
    if (!bot || !target || !this.db.isOpen) return
    const cleaned = clean(name, 50)
    if (!cleaned) return
    try {
      this.run(
        'INSERT OR REPLACE INTO contacts(bot,target,name,ts) VALUES(?,?,?,?)',
        String(bot),
        String(target),
        cleaned,
        Date.now(),
      )
    } catch {}
  }
  updateNick(room, uid, nick) {
    if (!room || !uid || !this.db.isOpen) return
    const cleaned = clean(nick, 48)
    if (!cleaned) return
    try {
      this.run("INSERT INTO people(room,uid,nick,ts,affinity,mood,turns,role) VALUES(?,?,?,0,0,0,0,'') ON CONFLICT(room,uid) DO UPDATE SET nick=excluded.nick", room, String(uid), cleaned)
    } catch {}
  }
  roomTitle(room, bridge, fallback = '') {
    if (!room) return clean(fallback, 50)
    const parts = String(room).split(':')
    const bot = parts[0] || bridge?.self || ''
    const target = parts.slice(1).join(':')
    const isGroup = target.startsWith('g:')
    const id = target.slice(2)
    if (isGroup) {
      const live = bridge?.groupName?.(room)
      if (live) return clean(live, 50)
    }
    if (bot && target && this.db.isOpen) {
      try {
        const cached = this.one('SELECT name FROM contacts WHERE bot=? AND target=?', bot, target)?.name
        if (cached) return clean(cached, 50)
      } catch {}
    }
    if (!isGroup && id && this.db.isOpen) {
      try {
        const pNick = this.one("SELECT nick FROM people WHERE room=? AND uid=? AND nick<>''", room, id)?.nick
        if (pNick) return clean(pNick, 50)
        const cNick = this.one(
          "SELECT nick FROM chat WHERE room=? AND uid=? AND mine=0 AND nick<>'' ORDER BY id DESC LIMIT 1",
          room,
          id,
        )?.nick
        if (cNick) return clean(cNick, 50)
      } catch {}
    }
    return clean(fallback || id, 50)
  }
  // All QQ prompts use the same bounded transcript. New turns and explicit
  // references have their own fields, so they never consume slots twice.
  history(
    room,
    until = Number.MAX_SAFE_INTEGER,
    { exclude = [], limit, now = Date.now(), priority = [], after = 0, cutoff, sentThrough = [], exactTail = false, keepInitiative = false } = {},
  ) {
    const c = this.config
    const max = limit != null ? Math.min(80, limit) : c.context
    if (!(max > 0)) return []
    const start = Math.max(this.contextStart(room), Number.isSafeInteger(after) && after > 0 ? after : 0)
    const since = Number.isFinite(cutoff) ? cutoff : 0
    const skip=new Set(exclude.flatMap(x=>[x?.seq ?? x?.id ?? x, x?.ref?.id]).filter(Number.isSafeInteger))
    const mids=new Set(exclude.flatMap(x=>[x?.mid,x?.ref?.mid,x?.reply])
      .filter(x=>(typeof x==='string'||typeof x==='number')&&x!==''&&x!==0).map(String))
    const hold=this.one('SELECT firstId,lastId FROM qq_agent_holds WHERE room=? AND lastId>? AND firstId<=?',room,start,until)
    const preferred=new Set(priority.filter(Number.isSafeInteger))
    const select=`SELECT c.*, json_extract(d.data,'$.at') AS at, json_extract(d.data,'$.other') AS other,
        json_extract(d.data,'$.all') AS 'all', json_extract(d.data,'$.audience') AS audience, json_extract(d.data,'$.toUid') AS toUid,
        json_extract(d.data,'$.senderRole') AS senderRole, json_extract(d.data,'$.qqTime') AS qqTime,
        json_extract(d.data,'$.atTargets') AS atTargets,
        json_extract(d.data,'$.forward.status') AS forwardStatus,
        json_extract(d.data,'$.photoCount') AS photoCount,
        (SELECT count(*) FROM chat_pics cp WHERE cp.seq=c.id AND cp.ts>?) AS validPics,
        json_extract(d.data,'$.geometry') AS geometry,json_extract(d.data,'$.quoteUid') AS quoteUid, json_extract(d.data,'$.quoteId') AS quoteId,
        json_extract(d.data,'$.quoteMine') AS quoteMine, json_extract(d.data,'$.mentions') AS mentioned
       FROM chat c LEFT JOIN dialogue d ON c.id=d.id
       WHERE c.room=? AND c.id>? AND (c.id<=? OR (c.mine=1 AND c.id IN (SELECT value FROM json_each(?)))) AND c.ts>=?
         AND c.reason NOT IN ('工作','管理')
         AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0
         AND c.uid NOT IN (SELECT value FROM json_each(?))
         AND c.id NOT IN (SELECT value FROM json_each(?))
         AND (c.mid IS NULL OR c.mid NOT IN (SELECT value FROM json_each(?)))`
    const args=[now - 30 * 86400000,room,start,until,JSON.stringify(sentThrough),since,JSON.stringify(c.blocked),JSON.stringify([...skip]),JSON.stringify([...mids])]
    const rows=this.all(select+' ORDER BY c.id DESC LIMIT ?', ...args,max)
    // Reserve slots within this same budget for a live reply anchor and the
    // latest held message. Never widen time or count to resume a conversation.
    if(hold && !exactTail)preferred.add(hold.lastId)
    // The main agent hasn't seen proactive sends yet. In a busy room keep
    // the last one within the ordinary row budget, under the same filters.
    if (keepInitiative && rows.length === max && !rows.some(x => x.mine && x.reason === '主动')) {
      const last = this.one(select + " AND c.mine=1 AND c.reason='主动' ORDER BY c.id DESC LIMIT 1", ...args)
      if (last) preferred.add(last.id)
    }
    const missing=[...preferred].filter(id=>!skip.has(id)&&!rows.some(x=>x.id===id))
    if(missing.length){
      rows.push(...this.all(select+' AND c.id IN (SELECT value FROM json_each(?))',...args, JSON.stringify(missing)))
      const rank=x=>priority.includes(x.id)?2:preferred.has(x.id)?1:0
      rows.sort((a,b)=>rank(b)-rank(a) || b.id-a.id)
      rows.length=Math.min(rows.length,max)
      rows.sort((a,b)=>b.id-a.id)
    }
    for(const x of rows){
      if(!x.forwardStatus)delete x.forwardStatus
      else if(x.text==='[其他消息]')x.text='[合并转发]'
      if(hold && x.id>=hold.firstId && x.id<=hold.lastId)x.agentContext=true
      // Older nested quotes can otherwise smuggle withdrawn or expired
      // content back in. Keep the direction, and refer only to in-window IDs.
      if(x.quoteUid && !c.blocked.includes(x.quoteUid)){
        const at=rows.findIndex(y=>y.id===x.quoteId)
        x.quote=at<0?'（仅指向）':'（历史第'+(rows.length-at)+'条）'
      }
    }
    return rows.reverse()
  }
  // Keep room contributions separate for room deletion. SQLite takes the
  // ungrouped fields (mood, nick) from the row with the single MAX(ts).
  personStats(room, uid) {
    const bot = /^([0-9]+):[gp]:/.exec(room)?.[1]
    const scope = bot ? "room GLOB ?" : "room=?"
    const row = this.one(
      `SELECT sum(affinity) total, sum(turns) turns, mood, max(ts) last
       FROM people WHERE uid=? AND ${scope}`, uid, bot ? bot + ':[gp]:*' : room,
    )
    return {
      total: row.total || 0, turns: row.turns || 0,
      mood: row.mood || 0, moodTs: row.last || 0,
    }
  }
  peopleList() {
    return this.all(
      `SELECT CASE WHEN room GLOB '[0-9]*:[gp]:*' THEN substr(room,1,instr(room,':')-1)
                   ELSE room END AS bot, uid, nick, max(ts) ts,
              sum(turns) turns, sum(affinity) affinity
       FROM people GROUP BY bot,uid ORDER BY ts DESC,bot,uid LIMIT 80`,
    ).map(row => ({ ...row, affinity: limitAffinity(row.affinity) }))
  }
  personMood(room, uid) {
    if (!uid) return { mood: 0, moodTs: 0 }
    const { mood, moodTs } = this.personStats(room, uid)
    return { mood, moodTs }
  }
  person(room, uid) {
    const local = this.one('SELECT nick, role, ts FROM people WHERE room=? AND uid=?', room, uid)
    const { total, ...stats } = this.personStats(room, uid)
    return { room, uid, ts: 0, ...local, ...stats, affinity: limitAffinity(total) }
  }
  touch(m, delta, affinityDelta = 0) {
    const local = this.one('SELECT * FROM people WHERE room=? AND uid=?', m.room, m.uid) || {
      affinity: 0,
      mood: 0,
      turns: 0,
      ts: 0,
    }
    const global = this.personStats(m.room, m.uid)
    const now = Date.now()
    const val = Math.max(-2, Math.min(2, Number(delta) || 0))
    const gap = Math.max(0, now - global.moodTs)
    const prevMood = global.mood * Math.exp(-gap / 7200000)
    const gain = Number.isInteger(affinityDelta) && Math.abs(affinityDelta) <= 2 ? affinityDelta : 0
    const current = limitAffinity(global.total)
    // Scale legacy totals over the cap proportionally. Otherwise a new room
    // would inherit the entire excess as a negative contribution.
    const scale = global.total === current ? 1 : current / global.total
    const nextAffinity = limitAffinity(current + gain)
    const score = local.affinity * scale + (nextAffinity - current)
    const nextMood = Math.max(-5, Math.min(5, prevMood + val))
    const nextRole = m.senderRole === 'owner' || m.senderRole === 'admin' ? m.senderRole : local.role || ''
    transaction(this, () => {
      this.run(
        'INSERT OR REPLACE INTO people(room,uid,nick,ts,affinity,mood,turns,role) VALUES(?,?,?,?,?,?,?,?)',
        m.room,
        m.uid,
        m.nick,
        now,
        score,
        nextMood,
        local.turns + 1,
        nextRole,
      )
      if (m.uid && /^\d+:[gp]:/.test(String(m.room || ''))) {
        const bot = String(m.room).split(':')[0]
        this.run(
          'UPDATE people SET mood=?, affinity=affinity*? WHERE uid=? AND room GLOB ? AND room<>?',
          nextMood, scale, m.uid, bot + ':[gp]:*', m.room,
        )
      }
    })
    const labelOf = (v) => (v > 1 ? '开心' : v < -1 ? '有点低落' : '平静')
    return {
      delta: val,
      affinity: {
        requested: gain,
        delta: Math.round((nextAffinity - current) * 100) / 100,
        before: Math.round(current * 100) / 100,
        after: Math.round(nextAffinity * 100) / 100,
      },
      before: Math.round(prevMood * 100) / 100,
      after: Math.round(nextMood * 100) / 100,
      beforeLabel: labelOf(prevMood),
      afterLabel: labelOf(nextMood),
      uid: m.uid || '',
      nick: m.nick || '',
      applied: true,
    }
  }
  note(input) {
    return saveNote(this, input)
  }
  recall(room, uid, query, options) {
    return recall(this, room, uid, query, options)
  }
  file(a) {
    check(/^[a-f0-9]{64}$/.test(a.hash), '表情指纹无效')
    const ext = { 'image/png': 'png', 'image/gif': 'gif', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[a.type]
    check(ext, '表情格式无效')
    return join(this.library, a.hash + '.' + ext)
  }
  ensureFile(a) {
    const file = this.file(a)
    if (!existsSync(file)) {
      check(a.bytes?.length, '找不到表情原图')
      writeFileSync(file, a.bytes, { flag: 'wx', mode: 0o600 })
    }
    return file
  }
  addArt(b, name, tags, origin = '导入', enabled = true) {
    const type = b && mediaType(b)
    check(type && b.length <= 12 * 1024 * 1024, '请选用 12 MB 以内的 PNG、JPEG、GIF 或 WebP')
    const hash = createHash('sha256').update(b).digest('hex')
    if (this.one('SELECT id FROM art WHERE hash=?', hash)) return false
    const { n, size } = this.one('SELECT count(*) n,sum(coalesce(length(bytes),bytesCount)) size FROM art')
    check(n < 10000 && (size || 0) + b.length < 4 * 1024 ** 3, '表情库已满，请清理后重试')
    this.ensureFile({ hash, type, bytes: b })
    this.run(
      'INSERT INTO art(hash,name,tags,type,bytesCount,enabled,origin) VALUES(?,?,?,?,?,?,?)',
      hash,
      clean(name, 42) || '未命名',
      clean(tags, 320),
      type,
      b.length,
      +!!enabled,
      clean(origin, 80),
    )
    return true
  }
  art(id) {
    const a = this.one('SELECT * FROM art WHERE id=?', +id)
    check(a, '表情不存在')
    if (!a.bytes) a.bytes = readFileSync(this.file(a))
    return a
  }
  artList(key = null, legacyKey = null) {
    const names=autoNames(this)
    return this.all(
      `SELECT id,name,tags,type,enabled,origin,uses,last,caption,visible_text,category,noCategory,auto,score,semanticSource,revision,${artHasMeaning} AS labeled,
      (vector IS NOT NULL AND (? IS NULL OR signature=?)) AS hasVector,(vector IS NOT NULL AND signature=?) AS legacyVector,coalesce((SELECT group_concat(DISTINCT pack) FROM art_sources s WHERE s.hash=art.hash),'') packs,(SELECT json_group_array(DISTINCT pack) FROM art_sources s WHERE s.hash=art.hash) packList,changeOrder FROM art ORDER BY changeOrder DESC,id DESC`,
      key,
      key,
      legacyKey,
    ).map(x=>({...x,auto:x.category?'':names.get(x.auto)||'',packList:JSON.parse(x.packList)}))
  }
  removeArt(id) {
    const row = this.one('SELECT hash,type FROM art WHERE id=?', +id)
    if (!row) return false
    const file = this.file(row)
    if (existsSync(file)) unlinkSync(file)
    this.run('DELETE FROM art_sources WHERE hash=?', row.hash)
    return this.run('DELETE FROM art WHERE id=?', +id).changes
  }
  editArt(input, source = '手动', defer = source === '手动') {
    const x = this.one(
      'SELECT name,tags,caption,visible_text,auto,enabled,category,noCategory,revision,semanticSource FROM art WHERE id=?',
      +input.id,
    )
    check(x, '表情不存在')
    check(input.revision == null || +input.revision === x.revision, '表情已更新，请重新打开后编辑')
    const v = { ...x, ...input }
    const tags = splitStickerTags(v.tags, 5).join(' ')
    const caption = clean(v.caption, 160),
      ocr = clean(v.visible_text, 80)
    const name = clean(v.name, 42) || '未命名'
    const category = clean(v.category, 40)
    const changed = name !== x.name || tags !== x.tags || caption !== x.caption || ocr !== x.visible_text
    const incomingAuto = source !== '手动' && typeof input.auto === 'string' ? clean(input.auto, 40) : ''
    const nextAuto = category ? '' : incomingAuto || (changed && !defer ? '' : x.auto)
    return this.run(
      `UPDATE art SET name=?,tags=?,enabled=?,caption=?,visible_text=?,auto=?,category=?,noCategory=?,semanticSource=?,revision=revision+1` +
        (changed || category !== x.category ? ",signature='',vector=NULL,score=0,vectorDeferred=" + Number(!!defer) : '') +
        ' WHERE id=? AND revision=?',
      name,
      tags,
      +!!v.enabled,
      caption,
      ocr,
      nextAuto,
      category,
      category ? 0 : 1,
      changed ? (caption || tags || ocr || (name !== '未命名' && (name !== x.name || x.semanticSource)) ? source : '') : x.semanticSource,
      +input.id,
      x.revision,
    ).changes
  }
  choices(q, limit = 12) {
    if (!this.config.stickers) return []
    const terms = [...new Set(words(q))]
    return this.all(
      `SELECT id,name,tags,last,uses,caption,visible_text,category FROM art WHERE enabled=1 AND last<? ORDER BY last`,
      Date.now() - 120000,
    )
      .map((x) => ({
        ...x,
        score:
          terms.reduce(
            (s, t) =>
              s +
              ((x.tags + ' ' + x.visible_text + ' ' + x.category).toLowerCase().includes(t)
                ? 3
                : (x.name + x.caption).toLowerCase().includes(t)
                  ? 1
                  : 0),
            0,
          ) + Math.random(),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
  }
  stats() {
    const t = dayStart(),
      count = (table, where = '', ...params) =>
        this.one('SELECT count(*) n FROM ' + table + ' ' + where, ...params).n
    return {
      incoming: count('chat', 'WHERE mine=0 AND ts>=?', t),
      sent: count('chat', 'WHERE mine=1 AND ts>=?', t),
      notes: count('notes'),
      art: count('art', 'WHERE enabled=1'),
      pending: count('art', 'WHERE enabled=0'),
      videos: count('watches', 'WHERE ts>=?', t),
      ...this.one(
        'SELECT count(*) calls,coalesce(sum(tokens),0) tokens,round(avg(ms)) avg FROM usage WHERE ts>=?',
        t,
      ),
    }
  }
  close() {
    clearTimeout(this.errorTimer)
    this.db.close()
  }
}
