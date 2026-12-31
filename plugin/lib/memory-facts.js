import { norm, polarity, subjectSlot } from './cues.js'
import {replacement,correctionReason} from './memory-corrections.js'

export function initFacts(db) {
  db.db.exec(`CREATE TABLE IF NOT EXISTS memory_facts(
    item INTEGER PRIMARY KEY,subject TEXT,attribute TEXT,value TEXT,negative INTEGER,
    condition TEXT,validFrom INTEGER,validUntil INTEGER,confidence TEXT);
    CREATE INDEX IF NOT EXISTS fact_by_subject ON memory_facts(subject,attribute);
    CREATE TRIGGER IF NOT EXISTS v2_fact_remove AFTER DELETE ON notes BEGIN
      DELETE FROM memory_facts WHERE item=old.id;
    END;`)
}

const denied=/从未|从来没|根本没|并没|没住过|没有住过/
export const correction=/记错|搞错|认错|更正|纠正|看串|看错|说错|误会|口误|从未|从来没|没住过/
const changed=/搬到|搬去|搬来|搬家|改名|改叫|改成|改为|换成|换了|后来|如今|不再|现在|目前|已经|以后/
export const condition=s=>s.match(/(?:如果|只有|除非|每逢|仅在|只在|仅当)[^，。；,]{1,24}|(?:早上|晚上|周末|工作日|冬天|夏天|生病时)/)?.[0]||''
const city=s=>s.match(/(?:住(?:在|过|到)?|现居|搬(?:家)?[到来去]|定居)([\p{L}]{2,12}?)(?:了|生活|工作|[，。！；,\s]|$)/u)?.[1]
export function factSlot(s){
  if(denied.test(s) && city(s))return ''
  const drink=s.match(/(?:不再|从不|不|每天|经常)喝([^，。]+?)(?:了|啦|。|$)/)
  const key=drink?'饮用/'+drink[1]:subjectSlot(s)
  return key && condition(s)?key+'@'+condition(s):key
}
export function edge(db,src,dst,relation,reason){
  if(src && dst && src!==dst)db.run('INSERT OR REPLACE INTO memory_edges VALUES(?,?,?,?)',src,dst,relation,reason)
}
export function factValue(s,key){
  if(key==='居住地')return city(s)||s
  if(key.includes('/'))return key.split('/')[1].split('@')[0]
  return norm(s).replace(/^(?:我|本人)?(?:现在|目前|的)?(?:生日是|职业是|我叫|叫我|昵称是|叫|名字是)/,'')
}

export function registerFact(db,n,a,rows){
  db.run('DELETE FROM memory_facts WHERE item=?',n.id)
  db.run("DELETE FROM memory_edges WHERE src=? AND relation IN ('纠正','矛盾','确认')",n.id)
  if(a.category==='往事档案'||n.state==='hidden')return
  const raw=rows.map(r=>r.text).join(' ')
  const key=a.category==='人物事实'?n.slot:''
  const value=factValue(n.text,key)
  if(key){
    const negative=+polarity(n.text)
    const prior=db.one(`SELECT n.*,f.value,f.negative FROM notes n JOIN memory_facts f ON f.item=n.id
      WHERE n.room=? AND n.uid=? AND n.slot=? AND n.state='active' AND n.id<>?
      ORDER BY n.confirmedAt DESC,n.id DESC LIMIT 1`,n.room,n.uid,key,n.id)
    const conflict=prior && (prior.value!==value || prior.negative!==negative)
    const review=conflict && !n.pin && n.origin!=='手记' && (prior.pin || prior.origin==='手记' ||
      (!changed.test(n.text+raw) && !correction.test(n.text+raw)))
    if(review){
      edge(db,n.id,prior.id,'矛盾','没有明确变化依据或存在人工保护')
      db.run("UPDATE notes SET state='review' WHERE id=?",n.id)
    }else if(conflict && correction.test(raw+n.text))edge(db,n.id,prior.id,'纠正','本人明确纠错')
    else if(prior && !conflict)edge(db,n.id,prior.id,'确认','同一属性与取值')
    db.run('INSERT INTO memory_facts VALUES(?,?,?,?,?,?,?,?,?)',n.id,a.subject,key,value,negative,condition(n.text),n.ts,null,review?'待核实':a.nature)
  }
  db.run('DELETE FROM memory_receipts WHERE item=?',n.id)
  const receipt=correction.test(raw+n.text) && rows.length && db.one(`SELECT c.* FROM chat c JOIN dialogue d ON c.id=d.id
    WHERE c.room=? AND c.mine=1 AND c.ts BETWEEN ? AND ? AND json_extract(d.data,'$.source') IN (SELECT value FROM json_each(?))
    AND coalesce(json_extract(d.data,'$.memoryHidden'),0)=0 AND coalesce(json_extract(d.data,'$.noLearn'),0)=0
    ORDER BY c.id LIMIT 1`,n.room,n.ts,n.ts+180000,JSON.stringify(rows.map(r=>r.seq)))
  const acknowledged=receipt && /我.{0,6}(看串|认错|看错|记错|弄错|搞错|说错)/.test(receipt.text)
  if(acknowledged)db.run('INSERT OR IGNORE INTO memory_receipts VALUES(?,?,?,?,?)',n.id,n.room,receipt.mid,receipt.id,receipt.ts)
  if(!acknowledged && !['自述','手记','亲历','经历'].includes(a.nature) || n.state==='review')return
  const location=city(n.text)
  if(location && (denied.test(n.text)||key==='居住地')){
    for(const old of db.all(`SELECT n.id,n.text,i.nature FROM notes n JOIN memory_items i ON i.id=n.id
      WHERE n.room=? AND i.subject=? AND n.id<? AND n.state IN ('active','past')
      AND n.pin=0 AND n.origin<>'手记' AND i.category<>'往事档案'`,n.room,n.uid,n.id)){
      if(city(old.text)!==location || denied.test(old.text))continue
      if(denied.test(n.text))edge(db,n.id,old.id,'纠正','本人否认旧住址')
      else if(old.nature==='转述')edge(db,n.id,old.id,'确认','本人确认转述')
    }
  }
  // Only correct a linked misunderstanding. Time adjacency alone is insufficient.
  const match=replacement(db,n)
  if(match){
    if(match.id)edge(db,n.id,match.id,'纠正',correctionReason)
    return
  }
  if(correction.test(n.text+raw)){
    const topic=(n.text+' '+raw).match(/头像|群名片|昵称|生日|职业|住址|胸针|广告|显卡|异色瞳/)?.[0]
    if(!topic)return
    const old=db.one(`SELECT n.id FROM notes n JOIN memory_items i ON i.id=n.id
      WHERE n.room=? AND n.id<? AND n.state='active' AND n.pin=0 AND n.origin LIKE '自动:%'
      AND instr(n.text,?)>0 AND (n.uid=? OR i.subject=?) AND n.ts>=? ORDER BY n.id DESC LIMIT 1`,
      n.room,n.id,topic,n.uid,n.uid,n.ts-86400000)
    if(old)edge(db,n.id,old.id,'纠正',acknowledged?'肥鱼实际承认误会':'同一人物与话题的明确纠正')
  }
}

export function syncPeriods(db,rows){
  for(const [i,r] of rows.entries()){
    const next=rows[i-1]
    db.run("DELETE FROM memory_edges WHERE dst=? AND relation='替代'",r.id)
    db.run('UPDATE memory_facts SET validFrom=?,validUntil=? WHERE item=?',r.effective||r.confirmedAt,next?.effective||next?.confirmedAt||null,r.id)
    if(next && !db.one("SELECT 1 FROM memory_edges WHERE src=? AND dst=? AND relation IN ('纠正','确认')",next.id,r.id))
      edge(db,next.id,r.id,'替代','明确变化，旧值仅用于历史')
  }
}

export const unrefuted=`NOT EXISTS(SELECT 1 FROM memory_edges e JOIN notes proof ON e.src=proof.id
  WHERE e.dst=n.id AND e.relation='纠正' AND proof.state IN ('active','past'))`
