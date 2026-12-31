import {detect} from './speech/judge.js'
import {correction} from './memory-facts.js'
import {secret} from './cues.js'

// Classroom already consumes the owner's teaching through onIncoming.
// The journal reads authorised observations from pond; never copy the transcript here.
export function reflectionRoute(db,m,raw){
 if(!db.config.memory || !db.config.learn || !db.canLearn(m.room) ||
    db.config.blocked.includes(m.uid)||!raw||secret.test(raw))return '跳过'
 if(correction.test(raw) && /居住|住过|搬到|生日|头像|昵称|职业/.test(raw))return '纠正'
 if(m.uid===db.config.owner && m.room.includes(':p:') && detect(raw,{minConfidence:.8})==='strong')return '课堂'
 if(/这次|刚才|刚刚/.test(raw) && /弄错|搞错|你应该|下次先|这样就对了|这样就好了|成功解决/.test(raw))return '经验教训'
 return '笔记'
}
export function ownResult(db,row) {
 if(!row?.mine || secret.test(row.text))return
 const detail=db.detail(row.id)
 // 纯图片回执的 text 是素材名称，只有图文同发才有肥鱼说的正文。
 if(detail.artName && !detail.combined)return
 if(/(?:我|肥鱼|刚才).{0,12}(?:看串|认错|看错|弄错|搞错|记错)/.test(row.text)){
   const topic=row.text.match(/头像|群名片|昵称|生日|职业|住址|胸针|广告|显卡/)?.[0]
   if(topic)return {kind:'自我记忆',summary:'我承认之前弄错了'+topic}
 }
}
export function saveReceipt(db,seq,peer,learn) {
 if(!seq||!peer||!db.config.memory||!db.config.learn)return
 const row=db.one('SELECT * FROM chat WHERE id=? AND mine=1',seq)
 const result=ownResult(db,row)
 if(result)return learn(db,[{room:row.room,mid:row.mid,seq,uid:peer}],result,'fish')
}
