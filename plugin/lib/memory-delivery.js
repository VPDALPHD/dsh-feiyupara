import {asksPast,requestedSlot} from './cues.js'

export function modeFor(q){
 const s=q.split('\n')[0]
 if(/来龙去脉|详细回忆|前因后果|全过程|时间线|后来怎样|仔细回想/.test(s))return 'deep'
 return asksPast(s)||requestedSlot(s)||/记得|回忆|想起|还记|上次|之前|曾经|说过|哪[个里]|我喜欢什么|我爱喝什么/.test(s)?'explicit':'natural'
}
export const profileSources=Symbol('profileSources')
export const keyOf=n=>n.id?[n.id,n.revision||0,n.part||0].join('/'):n.seq?'m/'+n.seq:''
export function delivered(lines,userText){
 const out={}
 for(const [key,line,mode] of lines||[]) if(key && line && userText?.includes(line))out[key]=mode
 return out
}
export function recentWrites(db,room,session){
 if(!session?.lastSeq || session.isFresh || session.seen?.resume?.recent)return {}
 const from=Math.max(0,session.lastSeq-200)
 const rows=db.all(`SELECT DISTINCT n.id,n.revision FROM notes n JOIN memory_sources s ON s.noteId=n.id
   WHERE s.room=? AND s.seq>? AND s.seq<=? AND s.ts>=? AND n.revision=0
   AND s.seq IN (SELECT id FROM chat WHERE room=? AND id<=? ORDER BY id DESC LIMIT 10)`,
   room,from,session.lastSeq,session.createdAt||0,room,session.lastSeq)
 return Object.fromEntries(rows.map(n=>[keyOf(n),'written']))
}
