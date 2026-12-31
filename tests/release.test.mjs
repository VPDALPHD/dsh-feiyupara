import test from 'node:test'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Store} from '../plugin/lib/store.js'
import {configure, defaults} from '../plugin/lib/config.js'
import {Drawing} from '../plugin/lib/drawing.js'
import {version} from '../plugin/lib/index.js'
import {dimensions} from '../plugin/lib/sight.js'
import {CardStore} from '../plugin/lib/speech/store.js'
import {addressed, mainPersonaText} from '../plugin/lib/context.js'

const read = path => readFileSync(new URL('../plugin/'+path,import.meta.url))

test('版本和接入页与发布包一致', () => {
  assert.equal(version, JSON.parse(read('package.json')).version)
  const ui = read('lib/client.js').toString()
  assert.equal(JSON.parse(read('locale/zh.json')).meta.title, '大肥鱼小窝')
  assert.ok(ui.includes('label:()=>"大肥鱼小窝"'))
  assert.ok(ui.includes('alt:""})),"大肥鱼小窝"'))
  assert.ok(ui.includes('反向 WebSocket（推荐）') && ui.includes('正向 WebSocket'))
  const font = 'panel/font/hanyixiawucha.ttf'
  assert.equal(createHash('sha256').update(read(font)).digest('hex'), '728f689a0cceb75aeb9204c08e21ec27a5c0cb1785e1e67980e79d906e6c27fb')
  for (const file of ['panel/style.css','lib/index.js']) assert.ok(read(file).includes('/qq-fish/speech/'+font))
  assert.ok(WebAssembly.validate(read('lib/vendor/silk-wasm/silk.wasm')))
})

test('全新安装没有个人信息，可先保存 QQ 连接，填好人设再开始回复', () => {
  for (const key of ['name','persona','owner','bot','token','model','wakeKey','workspace']) assert.equal(defaults[key],'')
  for (const key of ['aliases','friends','groups','interestWords']) assert.deepEqual(defaults[key],[])
  for (const key of ['reply','enabled','syncMainPersona','proactive','biliComment','douyinComment']) assert.equal(defaults[key],false)
  assert.equal(defaults.connection,'reverse')
  const setup = configure(defaults,{enabled:true,token:'local-test',owner:'10001'})
  assert.equal(addressed(setup,{text:'大家好'}),false)
  assert.throws(()=>configure(setup,{reply:true}),/陪伴/)
  const ready = configure(setup,{name:'蓝蓝',aliases:'小蓝，小伙伴',persona:'简洁',reply:true})
  assert.equal(addressed(ready,{text:'小蓝，在吗'}),true)
  assert.equal(mainPersonaText(ready,{}),'')
  assert.equal(configure(ready,{port:6178}).persona,'简洁')
})

test('新库仅有一张 1 号自设，四人对照仅在识图时提供，重启保留用户选择',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'feiyu-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}))
  const db=new Store(dir)
  try {
    const d=new Drawing(db)
    d.installDefault()
    assert.equal(d.selfId,1)
    assert.deepEqual(d.refs().map(r=>[r.id,r.self,r.who,r.outfit]),[[1,true,'DeepSeek、大肥鱼','常服、女仆装']])
    assert.deepEqual(d.image(1).bytes,read('self.png'))
    assert.equal(await d.reference([],''),undefined)
    const ref=await d.reference([read('icon.png')],'合照')
    assert.ok(ref.family)
    assert.deepEqual(ref.bytes,read('lib/recognition.jpg'))
    assert.deepEqual(dimensions(ref.bytes,'image/jpeg'),[580,724])
    assert.match(ref.hint,/左上.*DeepSeek.*右上.*Gemini.*左下.*GPT.*右下Claude/)
    assert.ok(!JSON.stringify(d.status()).includes('Claude'))
    db.run("UPDATE drawing_refs SET who='自定义' WHERE id=1")
    db.set('config',{name:'新名字',aliases:['新称呼'],persona:'新性格'})
  } finally { db.close() }
  const next=new Store(dir)
  try {
    const d=new Drawing(next)
    d.installDefault()
    assert.equal(d.refs().length,1)
    assert.equal(d.refs()[0].who,'自定义')
    assert.equal(next.config.name,'新名字')
    assert.deepEqual(next.config.aliases,['新称呼'])
    assert.equal(next.config.persona,'新性格')
  } finally { next.close() }
})

test('课堂初始仅含两张有效内置卡，无授课人或历史记录', t=>{
  const s=new CardStore(':memory:')
  t.after(()=>s.close())
  assert.deepEqual(s.db.prepare('SELECT id,source,status FROM cards ORDER BY id').all().map(r=>Object.values(r)),
    [[1,'bundled','active'],[2,'bundled','active']])
})
