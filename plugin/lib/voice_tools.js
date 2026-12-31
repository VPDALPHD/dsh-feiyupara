import { reportFailure } from './errors.js'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, readFileSync, statfsSync } from 'node:fs'
import { mkdir, rename, rm, copyFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as wait } from 'node:timers/promises'
import { fetchVerified, valid, size, systemTool } from './video_tools.js'

const run = promisify(execFile)

// Each test worker and each plugin copy has its own VoiceKit. A separate SQLite
// reservation coordinates them without holding a transaction on the chat DB.
// No audio or text is stored here. Windows releases the lock on process exit.
export async function withVoiceEngine(signal, render) {
  signal?.throwIfAborted()
  const directory=join(process.env.LOCALAPPDATA || homedir(),'dsh-feiyupara')
  await mkdir(directory,{recursive:true})
  const slot=new DatabaseSync(join(directory,'voice-engine.sqlite'))
  try {
    const deadline=Date.now()+150000
    for (;;) {
      signal?.throwIfAborted()
      try {
        slot.exec('BEGIN IMMEDIATE')
        break
      } catch (error) {
        if (error.errcode!==5) throw error // SQLITE_BUSY
        if (Date.now()>=deadline) throw Error('等待其他鲸鲸语音任务超时，请稍后再试')
        await wait(100+Math.random()*80,undefined,{signal})
      }
    }
    return await render()
  } finally {
    slot.close()
  }
}

const prefix = 'breeze-tts-2-v0.1.7-windows-x64-vulkan'
const git = 'https://github.com/HoppouAI/Breeze-TTS-2.cpp/releases/download/v0.1.7/'+prefix+'.zip'
const voices = 'https://raw.githubusercontent.com/mynya/jingjing-voice/main/refs/'
const gh = url => [['GitHub',url],['GitHub 镜像','https://gh-proxy.com/'+url]]
const ref = (file,name,bytes,sha)=>({file,bytes,sha,sources:gh(voices+name)})
const model = (name,bytes,sha)=>{
  const path = '/HoppouAI/Breeze-TTS-2.cpp/resolve/e4fae6493ffb8bbeacc402d1b36f18dfa18fc8d5/breeze-tts-2-'+name+'.gguf'
  return {file:'model.gguf',bytes,sha,resume:true,sources:[['Hugging Face','https://huggingface.co'+path],['HF Mirror','https://hf-mirror.com'+path]]}
}
export const voiceCatalog = {
  engine:[{file:'engine.zip',bytes:72930161,sha:'63fb117e5c6b04e33ac513d6ca80c621d01bdbdebcf7a8486f872d181ae3c88f',sources:gh(git)}],
  sounds:[ref('ref.wav','ref_jing_xie_10s.wav',900018,'8e6eafe1cfd60c9d4e881a9f86257567ade86b258ed65a5601aac3e23b8f9ec1'),
    ref('daily.wav','ref_jing_10s.wav',922598,'5236b18fc36e52a571582592c012090a211020b72a06a0befd70ae3f9e71dc9e')],
  q4:[model('q4_k',2538909376,'483418fbbb438f5f1c08dbe2b017e42db0f1d126765cd3f772d8622a30a4915c')],
  q6:[model('q6_k',3069969664,'0eb51de6cbccd54b1c408198797254ac46b3cbd55ca1174c630eaac6d01064d3')],
  q8:[model('q8_0',3568844480,'a02bcc4b69b0601032727f8040c4942149b1b73aa0f69022fe5aaa6a8f0ef879')],
  f16:[model('f16',6279630784,'db740cd464d75f2635a891586f083c5b466fd63542bebd957fe7890324b04c35')],
}
const models = ['q4','q6','q8','f16']
const engineFiles = {'breeze-cli.exe':59535730,'libbreeze.dll':59491188}
const files = id => id==='engine' ? Object.entries(engineFiles) : voiceCatalog[id].map(x=>[x.file,x.bytes])
const intact = (id,dir)=>dir && files(id).every(([name,n])=>size(join(dir,name))===n)
const instances = new WeakMap()
export function voiceKit(db) {
  if (!instances.has(db)) instances.set(db,new VoiceKit(db))
  return instances.get(db)
}
export class VoiceKit {
  constructor(db) {
    this.db=db
    this.root=join(db.home,'voice-tools')
    this.external=process.env.FEIYU_VOICE_DIR
    const file=join(this.root,'external.txt')
    if (!this.external && existsSync(file)) this.external=readFileSync(file,'utf8').trim()
    this.device=db.get('voiceDevice','auto')
    this.selected=db.get('voiceModel','q4')
    if (!models.includes(this.selected)) this.selected='q4'
    this.last=''
    this.failure=''
  }
  dir(id) { return join(this.root,id) }
  runEngine(engine,args,signal) {
    return withVoiceEngine(signal,async ()=>{
      const task=run(join(engine,'breeze-cli.exe'),args,{cwd:engine,windowsHide:true,signal,timeout:150000})
      // Aborting execFile can reject before the child has actually exited.
      const closed=new Promise(resolve=>task.child.once('close',resolve))
      try { return await task }
      finally { await closed }
    })
  }
  partial(id,file) { return join(this.root,id+'-'+file+'.part') }
  locate(id) {
    if (intact(id,this.dir(id))) return this.dir(id)
    if (!this.external) return
    const path=id==='engine'?join(this.external,'bin',prefix):this.external
    if (intact(id,path)) return path
  }
  current() {
    const model=this.locate(this.selected) ? this.selected : models.find(id=>this.locate(id))
    const engine=this.locate('engine'),sounds=this.locate('sounds')
    return {model,device:this.device,ready:!!(model&&engine&&sounds),engine,sounds,
      weights:model && join(this.locate(model),'model.gguf')}
  }
  status() {
    const {model,device,ready}=this.current()
    const rows=Object.entries(voiceCatalog).map(([id,items])=>{
      const path=this.locate(id)
      const owned=existsSync(this.dir(id))
      const partial=items.reduce((n,x)=>n+size(this.partial(id,x.file)),0)
      return {id,owned,localBytes:files(id).reduce((n,[,bytes])=>n+bytes,0),installed:!!path,external:!!path&&path!==this.dir(id),active:id===model,partial,
        bytes:items.reduce((n,x)=>n+x.bytes,0),disk:partial+files(id).reduce((n,[file])=>n+size(join(this.dir(id),file)),0)}
    })
    return {model,device,ready,rows,comparing:this.comparing,last:this.last,task:this.task,failure:this.failure,using:!!this.using,
      available:process.platform==='win32'&&process.arch==='x64',directory:this.root}
  }
  async install(id,source,signal) {
    const items=voiceCatalog[id]
    const dest=this.dir(id), stage=dest+'.stage'
    await mkdir(this.root,{recursive:true})
    await rm(stage,{recursive:true,force:true})
    const disk=statfsSync(this.root)
    const need=items.reduce((n,x)=>n+Math.max(0,x.bytes-(source?0:size(this.partial(id,x.file)))),0)
    if (disk.bavail*disk.bsize<need+(id==='engine'?150:32)*1048576) throw Error('磁盘空间不足，请先清理空间')
    await mkdir(stage)
    try {
      let done=0
      for (const item of items) {
        const tmp=this.partial(id,item.file)
        const start=Date.now(),initial=size(tmp)
        const report=state=>{
          Object.assign(this.task,state)
          if ('loaded' in state) {
            this.task.loaded=done+state.loaded
            this.task.speed=Math.max(0,state.loaded-initial)*1000/Math.max(1,Date.now()-start)
          }
        }
        if (source) {
          report({phase:'check',loaded:0})
          if (!(await stat(source)).isFile() || size(source)!==item.bytes) throw Error('所选模型大小与版本不匹配')
          const target=join(stage,item.file)
          await copyFile(source,target)
          if (!await valid(target,item,signal)) throw Error('模型 SHA-256 校验失败')
        } else {
          await fetchVerified(item,tmp,signal,report)
          signal.throwIfAborted()
          report({phase:'install',loaded:item.bytes})
          if (id==='engine') {
            const names=[...Object.keys(engineFiles),'LICENSE','THIRD_PARTY_NOTICES.txt']
            await run(systemTool('tar'),['-xf',tmp,'-C',stage,'--strip-components','1',...names.map(n=>prefix+'/'+n)],{windowsHide:true,timeout:90000,signal})
            await rm(tmp)
          } else await rename(tmp,join(stage,item.file))
        }
        done+=item.bytes
      }
      signal.throwIfAborted()
      if (!intact(id,stage)) throw Error('组件不完整')
      await rename(stage,dest)
      if (source) await rm(this.partial(id,items[0].file),{force:true})
    } finally { await rm(stage,{recursive:true,force:true}) }
  }
  async action({action='status',id,path}) {
    if (action==='status') return this.status()
    if (action==='cancel') {
      this.controller?.abort()
      await this.pending
      return this.status()
    }
    if (this.task || this.using || this.removing) throw Error('正在安装或合成，请稍候')
    if (action==='device') {
      if (!['auto','cpu','vulkan'].includes(id)) throw Error('未知设备')
      this.db.set('voiceDevice',id)
      this.device=id
      this.last=''
      return this.status()
    }
    const state=this.status(),row=state.rows.find(x=>x.id===id)
    if (!row) throw Error('未知语音组件')
    const select=()=>{this.db.set('voiceModel',id);this.selected=id;this.last=''}
    this.failure=''
    if (action==='select' && models.includes(id) && row.installed) select()
    else if (action==='remove' && (row.owned||row.partial)) {
      this.removing=true
      try {
        if (row.owned) await rm(this.dir(id),{recursive:true,force:true})
        for (const item of voiceCatalog[id]) await rm(this.partial(id,item.file),{force:true})
      } finally { this.removing=false }
      this.last=''
    } else if (['install','import'].includes(action) && !row.installed && state.available) {
      const importing=action==='import'
      if (importing && (!models.includes(id)||typeof path!=='string'||!/^([a-z]:[\\/]).+\.gguf$/i.test(path))) throw Error('请填写本机 GGUF 文件的完整路径')
      const plan=(models.includes(id)&&!importing?['engine','sounds',id]:[id]).filter(n=>!this.locate(n))
      if (plan.some(n=>existsSync(this.dir(n)))) throw Error('请先清理不完整的组件')
      this.controller=new AbortController()
      const {signal}=this.controller
      this.pending=(async()=>{
        for (const part of plan) {
          signal.throwIfAborted()
          this.task={id:part,plan,phase:'probe',loaded:0}
          await this.install(part,importing?path:null,signal)
        }
        if (models.includes(id)) select()
      })().catch(e => {
        if (signal.aborted) return
        this.failure = e.code ? '安装失败，请检查路径、文件权限和剩余空间' : e.message
        reportFailure(this.db, '语音工具', (this.task?.id ?? id) + (importing ? ' 导入失败' : ' 安装失败'), e, signal)
      })
        .finally(()=>{this.task=null;this.controller=null})
    } else throw Error('组件状态已变化，请刷新后重试')
    return this.status()
  }
  async close(){this.controller?.abort();await this.pending}
}
