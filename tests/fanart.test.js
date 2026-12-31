import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { Store } from '../plugin/lib/store.js'
import { installFanart } from '../plugin/lib/fanart.js'
import { removePack } from '../plugin/lib/art-packs.js'
import { Semantics } from '../plugin/lib/semantics.js'
const pack='DeepSeek 二创表情包'
const assets=new URL('../plugin/assets/deepseek-fanart/',import.meta.url)
const items=JSON.parse(readFileSync(new URL('manifest.json',assets),'utf8'))
function library(t){
 const dir=mkdtempSync(join(tmpdir(),'fanart-'))
 const db=new Store(dir)
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})})
 return db
}
test('内置表情包首次安装，核验原图、标注、待分类与手动分类，删除后不回填',t=>{
 const db=library(t)
 assert.equal(installFanart(db),155)
 assert.equal(db.artList().length,155)
 assert.equal(db.one("SELECT count(*) n FROM art_sources WHERE pack=?",pack).n,155)
 const sem=new Semantics(db,null)
 try{
  assert.equal(sem.vectorCounts().labeled,155)
  assert.equal(sem.vectorCounts().readyVector,155)
 }finally{sem.close()}
 for(const item of items){
  const row=db.one('SELECT * FROM art WHERE hash=?',item.hash)
  for(const key of ['name','tags','caption','visible_text','category','vhash'])assert.equal(row[key],item[key])
  assert.equal(row.auto,item.category?'':item.auto)
  assert.equal(row.noCategory,+!item.category)
  assert.equal(createHash('sha256').update(db.art(row.id).bytes).digest('hex'),item.hash)
  assert.ok(row.thumbnail.length && row.tags.includes('DeepSeek娘'))
  assert.equal(row.vector,null)
  assert.equal(row.vectorDeferred,1)
 }
 db.removeArt(1)
 assert.equal(installFanart(db),0)
 assert.equal(db.artList().length,154)
 const {token}=removePack(db,{pack})
 assert.equal(removePack(db,{pack,token}).removed,154)
 assert.equal(installFanart(db),0)
 assert.equal(db.artList().length,0)
})
test('升级保留重复图片原有名称、来源、标注与启用状态',t=>{
 const db=library(t)
 db.addArt(readFileSync(new URL(items[0].file,assets)),'自定义','已标注','自建来源',false)
 const original=db.artList()[0]
 assert.equal(installFanart(db),154)
 assert.deepEqual(db.artList().find(r=>r.id===original.id),original)
 assert.equal(db.artList().length,155)
})
