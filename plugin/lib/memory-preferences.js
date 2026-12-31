import {norm,unstable} from './cues.js'

// A taste is different from consumption. Keep the object intact, including
// any suffix: "乌龙茶味汽水" and "乌龙茶" are two different things.
export const reportedTaste=/(?:姐姐?|妹妹?|哥哥?|弟弟?|爸爸?|妈妈?|父母|同学|邻居|朋友|同事|室友|家人|别人|[他她])(?:自己|说|现在|其实|最近|已经|都|也|还|并|从来|很|不再|不怎么|不太|不|没那么)*(?:喜欢|偏爱|爱吃|爱喝|讨厌|吃|喝)/
const times=/(?:早上|晚上|周末|工作日|[春夏秋冬]天|生病时|星期[一二三四五六日天]|周[一二三四五六日天])/
function taste(text){
  if(reportedTaste.test(text) || unstable.test(text))return
  const s=norm(text)
  const match=/(喜欢|偏爱|爱(?=吃|喝)|讨厌)(?:吃|喝)?(.{2,24}?)(?:了|啦|哦|呀|呢)?$/.exec(s)
  if(!match || /但是|不过|而且|还是|以前|从前|当年|曾经|那时|小时候|过去/.test(s))return
  const prefix=s.slice(0,match.index)
  const when=(s.match(times)||[])[0]||''
  const limited=/仅限|仅在|只有|只在|只会|仅当/.test(prefix)
  return {object:match[2],when,limited,negative:match[1]==='讨厌'||/不|没那么|没以前/.test(prefix)}
}
function overrides(old,next){
  if(!next || !old || next.object!==old.object)return false
  if(old.when && next.when && old.when!==next.when && !next.limited)return false
  return (next.limited && (!old.limited || old.when!==next.when)) ||
    (next.negative!==old.negative && (!next.when || old.when===next.when))
}
export function revisedTaste(previous,text){
  const old=taste(previous)
  return old?overrides(old,taste(text)):undefined
}

// Work only with the caller's already visible versions. Do not change the
// ledger: withdrawal, an earlier date and a question about the past need it.
export function currentPreferences(rows){
  const newer=new Map(),retired=new Set()
  for(const n of rows){
    if(n.state!=='active' || n.actor!=='human' || n.pin || !n.origin?.startsWith('自动:') ||
      n.nature!=='自述' || n.subject!==n.uid || n.category!=='人物事实' || n.kind!=='偏好')continue
    if(reportedTaste.test(n.text)){retired.add(n.id);continue}
    const item=taste(n.text)
    if(!item)continue
    const key=JSON.stringify([n.room,n.uid,item.object])
    const previous=newer.get(key)||[]
    if(previous.some(x=>overrides(item,x)))retired.add(n.id)
    previous.push(item)
    newer.set(key,previous)
  }
  return retired.size?rows.filter(n=>!retired.has(n.id)):rows
}
