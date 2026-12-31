import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'

const cwd=fileURLToPath(new URL('..',import.meta.url))
const name='dsh-feiyupara'
const host='@deepseek-ai/dsh-desktop-host'
const setups=[
  ['未安装过其他插件',null],
  ['空依赖',"lockfileVersion: '9.0'\r\nimporters:\r\n  .: {}\r\n"],
  ['已有插件',"lockfileVersion: '9.0'\nimporters:\n  .:\n    dependencies:\n      other:\n        specifier: 1.2.3\n        version: 1.2.3\n"],
]
for(const [label,lock] of setups) test('桌面安装、验证、更新、卸载 · '+label, t=>{
  const home=fs.mkdtempSync(join(tmpdir(),'feiyu test-'))
  t.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:4}))
  const dir=join(home,'profiles','desktop')
  const manifest=join(dir,'package.json')
  const lockPath=join(dir,'pnpm-lock.yaml')
  const saved=join(home,'qq-fish','pond.sqlite')
  const other=lock?.includes('other:')?{other:'1.2.3'}:{}
  const original={dependencies:other,dsh:{profile:{bundles:[host,...Object.keys(other)]}}}
  fs.mkdirSync(dir,{recursive:true})
  fs.mkdirSync(join(home,'qq-fish'))
  fs.writeFileSync(saved,'test-data')
  fs.writeFileSync(manifest,JSON.stringify(original))
  if(lock)fs.writeFileSync(lockPath,lock)
  const run=action=>execFileSync(process.execPath,['install.cjs',action],{
    cwd,env:{...process.env,DSH_HOME:home},windowsHide:true,stdio:'pipe',
  })
  run('install')
  run('verify')
  run('install')
  assert.deepEqual(JSON.parse(fs.readFileSync(manifest)).dsh.profile.bundles,[...original.dsh.profile.bundles,name])
  run('upgrade')
  const meta=join(home,'plugins',name,'package.json')
  const updated=JSON.parse(fs.readFileSync(meta))
  fs.writeFileSync(meta,JSON.stringify({...updated,version:'1.9.9'}))
  assert.throws(()=>run('upgrade'),/版本更高/)
  assert.equal(JSON.parse(fs.readFileSync(meta)).version,'1.9.9')
  run('unregister')
  assert.deepEqual(JSON.parse(fs.readFileSync(manifest)),original)
  assert.ok(!fs.readFileSync(lockPath,'utf8').includes(name))
  if ('other' in other) assert.equal(fs.readFileSync(lockPath,'utf8'),lock)
  assert.equal(fs.readFileSync(saved,'utf8'),'test-data')
})
