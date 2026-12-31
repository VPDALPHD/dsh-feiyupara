import { clean, qq, check } from './config.js'

const label = value => clean(String(value || '').replace(/\p{Cf}/gu, ''), 48)
const key = value => label(value).normalize('NFKC').toLowerCase()

// Keep the original summary immutable. References use the sender's account namespace
// and the exact spelling chosen at capture time, never a later nickname lookup.
export function bindPeople(db, note) {
  const {id,room,text,ts} = note
  if (!/^\d+:[gp]:\d+$/.test(room)) return
  const bot = room.split(':')[0]
  const aliases = new Map()
  function add(value, uid) {
    const name = key(value)
    if (!qq(uid) || uid === bot || name.length < 2 || /^\d+$/.test(name) ||
        /^(朋友|群友|自己|对方|主人|老大|大家|用户|管理员|群主|猫猫)$/.test(name)) return
    if (!aliases.has(name)) aliases.set(name, new Set())
    aliases.get(name).add(uid)
  }
  const rows = db.all(
    "SELECT DISTINCT uid,nick FROM chat WHERE room=? AND mine=0 AND ts<=? AND nick<>'' UNION SELECT uid,nick FROM people WHERE room=?",
    room,ts,room)
  for (const {uid,nick} of rows) {
    const name = label(nick)
    add(name,uid)
    const stem = name.split(/的?[~～·丨|（(【\[]/u)[0]
    if (stem.length >= 3) add(stem,uid)
  }
  for (const {uid,alias} of db.all("SELECT uid,alias FROM qq_profiles WHERE bot=? AND alias<>''",bot)) {
    if (rows.some(r => r.uid === uid)) add(alias,uid)
  }
  const owner = db.config.owner
  if (qq(owner) && rows.some(r => r.uid === owner)) aliases.set('主人',new Set([owner]))
  const matches = []
  const normalized = keyLong(text)
  if (normalized.length !== text.length) return
  for (const [name, ids] of aliases) {
    if (ids.size !== 1) continue
    const uid = [...ids][0]
    for (let i=normalized.indexOf(name); i>=0; i=normalized.indexOf(name,i+name.length)) {
      if (/^[a-z0-9]/i.test(name) && /[a-z0-9]/i.test(text[i-1] || '')) continue
      if (/[a-z0-9]$/i.test(name) && /[a-z0-9]/i.test(text[i+name.length] || '')) continue
      matches.push({start:i, end:i+name.length,uid})
    }
  }
  let end=0
  for (const m of matches.sort((a,b)=>a.start-b.start || b.end-a.end)) {
    if (m.start < end) continue
    db.run('INSERT OR IGNORE INTO note_people(noteId,start,stop,uid) VALUES(?,?,?,?)',id,m.start,m.end,m.uid)
    end=m.end
  }
  applyRoomNames(db, note)
}

// Editable spellings never displace identity links captured from QQ.
function applyRoomNames(db, note, names = null) {
  const list = names ?? db.all('SELECT * FROM profile_names WHERE room=?', note.room)
  if (!list.length) return
  const body = keyLong(note.text)
  if (body.length !== note.text.length) return
  const used = db.all('SELECT start,stop FROM note_people WHERE noteId=?',note.id)
  for (const {normalized:name,uid} of list.slice().sort((a,b)=>b.normalized.length-a.normalized.length)) {
    if (db.config.blocked.includes(uid)) continue
    for (let start=body.indexOf(name); start>=0; start=body.indexOf(name,start+name.length)) {
      const stop=start+name.length
      if (used.some(r=>r.start<stop && r.stop>start)) continue
      if (/^[a-z0-9]/.test(name) && /[a-z0-9]/.test(body[start-1]||'')) continue
      if (/[a-z0-9]$/.test(name) && /[a-z0-9]/.test(body[stop]||'')) continue
      db.run('INSERT INTO note_people(noteId,start,stop,uid,custom) VALUES(?,?,?,?,1)',note.id,start,stop,uid)
      used.push({start,stop})
    }
  }
}

export function saveRoomNames(db,room,uid,input) {
  check(typeof input === 'string' && input.length<=240,'请用顿号分隔称呼')
  const names = new Map()
  for (const part of input.split(/[、,，;；\n]/)) {
    const name=label(part).trim(), normalized=key(name)
    if (!name) continue
    check(name.length>=2 && name.length<=24 && /[\p{L}]/u.test(normalized) &&
      !/^(主人|我|对方|大家|群主|管理员|朋友|用户|群友|自己)$/.test(normalized) &&
      !/[【】<>]/.test(name),'别称需为 2 至 24 字，不能使用纯数字或身份标签')
    names.set(normalized,name)
  }
  check(names.size<=12,'每人每个会话最多 12 个别称')
  const prev=db.all('SELECT name FROM profile_names WHERE room=? AND uid=? ORDER BY rowid',room,uid)
  if (JSON.stringify(prev.map(r=>r.name))===JSON.stringify([...names.values()])) return
  const others=db.all("SELECT uid,nick FROM people WHERE room=? AND uid<>? UNION SELECT DISTINCT uid,nick FROM chat WHERE room=? AND uid<>? AND mine=0",room,uid,room,uid)
  for(const [normalized,name] of names) {
    check(!others.some(p=>key(p.nick)===normalized) &&
      !db.one('SELECT 1 FROM profile_names WHERE room=? AND normalized=? AND uid<>?',room,normalized,uid),
      '「'+name+'」在本会话已被其他人使用')
  }
  db.run('DELETE FROM profile_names WHERE room=? AND uid=?',room,uid)
  for(const [normalized,name] of names) db.run('INSERT INTO profile_names VALUES(?,?,?,?)',room,uid,name,normalized)
  const list=db.all('SELECT * FROM profile_names WHERE room=?',room)
  db.run('DELETE FROM note_people WHERE custom=1 AND noteId IN (SELECT id FROM notes WHERE room=?)',room)
  db.run('DELETE FROM note_people WHERE custom=1 AND noteId IN (SELECT -p.id FROM dream_parts p JOIN dreams d ON d.id=p.dream WHERE d.room=?)',room)
  if(list.length) for(const part of db.all("SELECT -p.id id,d.room,p.text FROM dream_parts p JOIN dreams d ON d.id=p.dream WHERE d.room=? AND d.kind<>'history'",room))applyRoomNames(db,part,list)
  if (list.length) for (const note of db.all("SELECT id,room,text FROM notes WHERE room=? AND actor='human' AND uid<>''",room)) {
    applyRoomNames(db,note,list)
  }
}
const keyLong = text => text.normalize('NFKC').toLowerCase()

export function initNotePeople(db) {
  db.db.exec('CREATE TABLE IF NOT EXISTS note_people(noteId INTEGER,start INTEGER,stop INTEGER,uid TEXT,PRIMARY KEY(noteId,start));'+
    'CREATE INDEX IF NOT EXISTS note_person_uid ON note_people(uid,noteId);'+
    'CREATE TRIGGER IF NOT EXISTS note_people_delete AFTER DELETE ON notes BEGIN DELETE FROM note_people WHERE noteId=old.id; END;'+
    'CREATE TRIGGER IF NOT EXISTS note_people_edit AFTER UPDATE OF text ON notes WHEN old.text<>new.text BEGIN DELETE FROM note_people WHERE noteId=old.id; END;')
  if (!db.all('PRAGMA table_info(note_people)').some(c=>c.name==='custom'))
    db.db.exec('ALTER TABLE note_people ADD COLUMN custom INTEGER NOT NULL DEFAULT 0')
  if (db.get('notePeopleV1',false)) return
  for (const note of db.all("SELECT * FROM notes WHERE actor='human' AND origin LIKE '自动:%' AND EXISTS(SELECT 1 FROM memory_sources WHERE noteId=notes.id)")) bindPeople(db,note)
  db.set('notePeopleV1',true)
}

export function presentNote(db,n,target=n.room) {
  if (!n.id || !n.text) return n
  const refs=db.all('SELECT * FROM note_people WHERE noteId=? ORDER BY start DESC',n.id)
  const participants = new Map()
  let displayText=n.text, resolvedText=n.text
  const visible = refs.filter(r=>target===n.room || r.uid===n.uid)
  for (const [i,{start,stop,uid}] of visible.entries()) {
    const left=visible[i+1]
    if (left?.uid===uid && /^[”」]?[(（]$/.test(n.text.slice(left.stop,start)) && /[）)]/.test(n.text[stop]||'')) {
      // Avoid repeating an account when the model supplied both alias and card.
      displayText=displayText.slice(0,start-1)+displayText.slice(stop+1)
      resolvedText=resolvedText.slice(0,start-1)+resolvedText.slice(stop+1)
      continue
    }
    const nick = room => label(db.one("SELECT nick FROM people WHERE room=? AND uid=?",room,uid)?.nick ||
      db.one("SELECT nick FROM chat WHERE room=? AND uid=? AND mine=0 ORDER BY id DESC LIMIT 1",room,uid)?.nick)
    const original=n.text.slice(start,stop)
    const name = original==='主人' && uid===db.config.owner ? original :
      nick(target) || (target===n.room ? '' : nick(n.room)) || original
    participants.set(uid,{uid,name})
    displayText=displayText.slice(0,start)+name+'【'+uid+'】'+displayText.slice(stop)
    resolvedText=resolvedText.slice(0,start)+name+resolvedText.slice(stop)
  }
  return {...n,displayText,resolvedText,participants:[...participants.values()]}
}

