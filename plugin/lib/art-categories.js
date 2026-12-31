import { createHash } from 'node:crypto'
import { removeArtFiles } from './art-packs.js'
import { classes } from './catalog.js'
import { check } from './config.js'
import { transaction } from './ledger.js'

// Automatic predictions keep their original keys, even if a display name changes.
const pref='artCategories'
export function categories(db) {
  return db.get(pref, Object.keys(classes).map(name=>({name,auto:name})))
}
export function categoryLabels(db) {
  return Object.fromEntries(categories(db).map(x=>[x.name,classes[x.auto]||'']))
}
export function autoNames(db) {
  return new Map(categories(db).filter(x=>x.auto).map(x=>[x.auto,x.name]))
}
function current(list,name) {
  const item=list.find(x=>x.name===name)
  check(item,'分类已变更，请刷新后再试')
  return item
}
const invalidate="vector=NULL,signature='',score=0,vectorDeferred=1"
export function saveCategory(db,{from,category}) {
  const name=String(category??'').trim()
  check(name && name.length<=40 && !/[\x00-\x1f【】\[\]]/.test(name),'分类名称须为 1 到 40 字，不能包含方括号或换行')
  check(!['所有分类','无分类','跟随自动分类','待分类'].includes(name) && !Object.hasOwn(Object.prototype,name),'请换一个分类名称')
  return transaction(db,()=>{
    const list=categories(db)
    check(!list.some(x=>x.name===name && x.name!==from),'已有同名分类')
    if(from){
      const item=current(list,from)
      if(from===name)return name
      item.name=name
      db.run(`UPDATE art SET category=?,revision=revision+1,${invalidate} WHERE category=?`,name,from)
    } else list.push({name,auto:''})
    db.set(pref,list)
    return name
  })
}
export function removeCategory(db,{category,token,mode}) {
  const files=[]
  const result=transaction(db,()=>{
    const list=categories(db), item=current(list,category)
    const rows=db.all(`SELECT id,hash,type,revision,category,
      (SELECT count(DISTINCT pack) FROM art_sources s WHERE s.hash=a.hash) sources
      FROM art a WHERE category=? ORDER BY id`,category)
    const stamp=createHash('sha256').update(JSON.stringify([item,rows])).digest('hex')
    const summary={token:stamp,count:rows.length,shared:rows.filter(x=>x.sources>1).length}
    if(!token)return summary
    check(token===stamp,'分类内容已变化，请重新确认')
    check(mode==='keep'||mode==='images','请选择是否保留图片')
    if(mode==='images'){
      for(const row of rows){
        files.push(db.file(row))
        db.run('DELETE FROM art_sources WHERE hash=?',row.hash)
        db.run('DELETE FROM art WHERE id=?',row.id)
      }
    } else {
      db.run(`UPDATE art SET category='',auto='',noCategory=1,revision=revision+1,${invalidate} WHERE category=?`,category)

    }
    db.set(pref,list.filter(x=>x!==item))
    return summary
  })
  return {...result,failed:removeArtFiles(db,files)}
}
