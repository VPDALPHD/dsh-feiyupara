import {presentNote} from './note-people.js'

// An unresolved request must not fall through to a plausible old vector.
// This is a transient annotation without note ID or a fabricated witness.
export const uncertain=text=>[{
  state:'unresolved',kind:'待核实',text,memoryMode:'explicit',basis:['事件待核实']
}]
const askedState={取消:'取消',改期:'改期',推迟:'改期',延期:'改期',恢复:'恢复',不去:'拒绝',结束:'完成'}
const date=ts=>new Date(ts).toLocaleDateString('zh-CN')
const status=s=>s==='拒绝'?'本人拒绝':s
function entry(db,n,indexed,timeline){
  const {id,revision,uid,nick,room,ts,eventAt,actor,state,nature,category,confirmations}=n
  const qualifier=timeline?(n.isLast?'最后记录':'当时记录'):category
  return {id,revision,uid,nick,room,ts,eventAt,actor,state,nature,category,confirmations,
    text:presentNote(db,n,room).resolvedText, progress:n.status,thread:n.thread,
    kind:qualifier+'·'+status(n.status),basis:[indexed?'夜间复习事件进展':'日间核验事件进展'],
    memoryMode:timeline?'deep':'explicit'}
}

export function presentEvent(db,path,{timeline,reason},limit,indexed){
  const last=path.at(-1)
  if(!timeline){
    const row=entry(db,last,indexed,false)
    if(reason){
      // A reason is scoped to a change, not the whole episode.
      const step=path.findLast(n=>n.status===askedState[reason])
      if(!step)row.kind=status(last.status)+'·所问变化未核实'
      else {
        const stated=/(?:因为|由于|受.+影响|(?<!原)因(?!此|素))[^。；，]{1,36}/.test(step.text) &&
          !/不知|不清楚|未知|原因不明|什么原因|因为什么|可能是/.test(step.text)
        if(step===last)row.kind=status(step.status)+(stated?'·本人说明':'·原因未说明')
        else {
          row.kind='先前变化与现状'
          row.text=date(step.ts)+' '+step.text+(stated?'':'（原因未说明）')+' → '+date(last.ts)+' '+row.text
          row.eventSources=[step.id,last.id]
        }
      }
    }
    return [row]
  }
  const rows=path.map(n=>entry(db,n,indexed,true))
  if(rows.length<=limit)return rows
  // One event can occupy a single retrieval slot. Keep entire statements,
  // preserve both ends when possible, and explicitly mark any omitted steps.
  const lastRow=rows.at(-1)
  const lines=rows.map(n=>date(n.ts)+' '+n.text)
  const kept=[lines.at(-1)],ids=[last.id]
  for(let i=0;i<lines.length-1;i++){
    if(kept.join(' → ').length+lines[i].length>268){
      kept.splice(-1,0,'…中间有省略…')
      break
    }
    kept.splice(-1,0,lines[i])
    ids.splice(-1,0,rows[i].id)
  }
  return [{...lastRow,kind:'事件经过·'+status(last.status),text:kept.join(' → '),eventSources:ids}]
}
