import { reportFailure, reportFallback } from './errors.js'
import { tuning, sameTuning, saveTuning, tuneAudio } from './voice-tuning.js'
import { randomUUID } from 'node:crypto'
import { voiceKit } from './voice_tools.js'
import { tmpdir } from 'node:os'
import { readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'

const refs = {
  tease: ['ref.wav', '现在真来了，你又不乐意了？现在的观众就爱看这个！我又不是故意偷看的。好想你能天天陪着我。'],
  daily: ['daily.wav', '好想你能天天陪着我。现在真来了，你又不乐意了？我又不是故意偷看的。怎么能想这么危险的事呢？'],
}
export function voiceSettings(db, room) {
  const cfg = db.get('jingVoice:' + room, {})
  const style = cfg.style === 'daily' ? 'daily' : 'tease'
  return { style, master:cfg.master!==false, ...tuning(db), enabled: cfg.enabled === true, probability:cfg.probability ?? 0, voiceTool:cfg.voiceTool!==false, ready:voiceKit(db).current().ready }
}
export function declinesVoice(text) {
  return /(?:别|不要|不用|拒绝|不想|不方便|取消|关闭|不要再|别再).{0,8}(?:语音|声音|听)|(?:打字|文字|文本)(?:回|说|发)|只发文字/.test(text)
}
export function autoVoice(text, probability, random=Math.random) {
  if (!(probability>0) || declinesVoice(text)) return false
  return random()*100 < probability
}
// Called once on the final OneBot payload. No model prompt or history contains the roll.
export function voiceAtSend(db,room,message,context) {
  if (!context) return
  const text=message.find(x=>x.type==='text')?.data.text?.trim()
  if (!text || text.length>120 || /https?:\/\/|[\x60]|www\.|\[CQ:/i.test(text)) return
  const cfg=voiceSettings(db,room)
  if (!cfg.master || !cfg.ready) return
  if (context.requested && cfg.enabled) return {mode:'点播',cfg,text}
  if (context.direct && cfg.voiceTool) return {mode:'工具',cfg,text}
  if (context.direct || context.requested || message.length!==1 || /[\n@]/.test(text) || !context.ordinary) return
  if (autoVoice(context.incoming,cfg.probability,context.roll)) return {mode:'概率转换',cfg,text}
}
export function stillVoiced(db,room,{mode,cfg}) {
  const latest=voiceSettings(db,room)
  return latest.master && latest.ready && latest.style===cfg.style && sameTuning(latest,cfg) &&
    (mode==='点播' ? latest.enabled : mode==='工具' ? latest.voiceTool : latest.probability===cfg.probability)
}
export function wantsVoice(text) {
  if (/(?:不要|别|不用|不想|不许|取消|关闭|怎么|如何|为什么|不能|能否安装)/.test(text)) return false
  return /用语音条?(?:说|回|讲|读|念|答)|发(?:给我|来|一下)?(?:一?小?[条段个])?(?:你的|短)?语音|想听听?你(?:的声音|说话)|^语音[：:]/.test(text)
}
export async function synthesize(text, cfg, signal, db) {
  const raw = await renderVoice(text,cfg.style,signal,db)
  return tuneAudio(db,raw,cfg,signal)
}
async function renderVoice(text, style, signal, db) {
  if (!text || text.length > 120 || !Object.hasOwn(refs,style)) throw Error('请填写 1 到 120 字的语音内容')
  const kit=voiceKit(db)
  if (kit.using || kit.removing) throw Error('语音组件正忙，请稍后再试')
  const runtime=kit.current()
  if (!runtime.ready) throw Error('请先到语音工具安装合成引擎、声音包和模型')
  signal?.throwIfAborted()
  kit.using=true
  try {
    return await renderOnDevice(kit,text,style,signal,runtime,backend=>{kit.last=backend})
  } finally { kit.using=false }
}
async function renderOnDevice(kit,text,style,signal,runtime,onBackend) {
  const out=join(tmpdir(),'jing-'+randomUUID()+'.wav')
  const [ref,transcript]=refs[style]
  const render=async cpu=>{
    const {stdout,stderr}=await kit.runEngine(runtime.engine,
      [runtime.weights,...(cpu?['--cpu']:[]),'--ref-audio',join(runtime.sounds,ref),
      '--ref-text',transcript,'--text',text,'--seed','42','--max-new','600','--output',out],
      signal)
    const log=stdout+stderr
    const gpu=/backend: Vulkan/i.test(log)
    if (runtime.device==='vulkan' && !gpu) throw Error('Vulkan 不可用，请改用自动或 CPU')
    const wav=await readFile(out)
    if (wav.length<9600 || wav.length>=2400000 || wav.toString('ascii',0,4)!=='RIFF' ||
        wav.toString('ascii',8,12)!=='WAVE') throw Error('生成音频无效或超长，请缩短内容')
    onBackend(gpu?'Vulkan · '+(log.match(/ggml_vulkan: 0 = ([^|\n]+)/)?.[1].trim()||'GPU'):'CPU')
    return wav.toString('base64')
  }
  try {
    try { return await render(runtime.device==='cpu') }
    catch(err) {
      signal?.throwIfAborted()
      if(runtime.device!=='auto'||err.killed||!err.code) throw err
      await unlink(out).catch(()=>{})
      const wav = await render(true)
      reportFallback(kit.db, '语音', '语音引擎首次合成失败，已改用 CPU 合成', err, signal)
      return wav
    }
  } catch (err) {
    signal?.throwIfAborted()
    if(!err.code && !err.killed) throw err
    throw Error(err.killed?'语音合成超时，请缩短内容':'鲸鲸合成失败，请检查本机组件、运算设备和可用内存')
  } finally {
    await unlink(out).catch(()=>{})
  }
}
async function compareVoice(db,room,text,signal) {
  const kit=voiceKit(db)
  const cfg=voiceSettings(db,room)
  const runtime=kit.current()
  if (!text || text.length>80) throw Error('测试文本应为 1 到 80 字')
  if (!runtime.ready || kit.using || kit.removing || kit.task) throw Error('请确认语音组件已就绪且空闲')
  signal?.throwIfAborted()
  kit.using=true
  kit.comparing='正在生成 CPU 预览'
  const sample=async device=>{
    const start=Date.now()
    try {
      signal?.throwIfAborted()
      let backend
      const raw=await renderOnDevice(kit,text,cfg.style,signal,{...runtime,device},name=>{backend=name})
      const audio=await tuneAudio(db,raw,cfg,signal)
      return {device,backend,audio,seconds:((Date.now()-start)/1000).toFixed(1)}
    } catch(e) {
      reportFailure(db, '语音', device + ' 语音对比测试失败', e, signal)
      return {device,error:e.code||e.killed?'生成失败，请检查设备驱动和可用内存':e.message}
    }
  }
  try {
    const cpu=await sample('cpu')
    signal?.throwIfAborted()
    kit.comparing='CPU 测试结束，正在生成 Vulkan 预览'
    const clips=[cpu,await sample('vulkan')]
    signal?.throwIfAborted()
    return {parallel:false,clips,model:runtime.model,style:cfg.style,pitch:cfg.pitch,speed:cfg.speed}
  } finally {
    kit.comparing=''
    kit.using=false
  }
}
const previews = new Map()
export async function voiceAction(fish,p,signal) {
  const { db,bridge } = fish
  if (p.op==='voiceTools') return voiceKit(db).action(p)
  const room = fish.conversations.room(p)
  if (!p.bot || p.bot !== bridge.self || room !== bridge.self+':'+p.target) throw Error('QQ 离线或账号已切换')
  if (p.op === 'voiceCompare') return compareVoice(db,room,String(p.text||'').trim(),signal)
  if (p.op === 'voiceSave') {
    if (!Object.hasOwn(refs,p.style) || typeof p.enabled !== 'boolean') throw Error('语音设置无效')
    const probability=p.probability ?? voiceSettings(db,room).probability
    if (!Number.isInteger(probability)||probability<0||probability>100) throw Error('概率应为 0 到 100 的整数')
    const voiceTool=p.voiceTool ?? voiceSettings(db,room).voiceTool
    if(typeof voiceTool!=='boolean')throw Error('语音工具设置无效')
    const master=p.master ?? voiceSettings(db,room).master
    if(typeof master!=='boolean')throw Error('会话语音总开关无效')
    db.set('jingVoice:'+room,{style:p.style,enabled:p.enabled,probability,voiceTool,master})
  }
  if (p.op === 'voiceTune') {
    const value = saveTuning(db,p)
    const saved = previews.get(p.id)
    if (!saved || saved.room!==room || saved.style!==voiceSettings(db,room).style) return {value}
    const audio = await tuneAudio(db,saved.raw,value,signal)
    if (!sameTuning(tuning(db),value) || previews.get(p.id)!==saved) return {value:tuning(db)}
    Object.assign(saved,value,{audio})
    return {value,audio}
  }
  const cfg = voiceSettings(db,room)
  if (p.op === 'voicePreview') {
    const text = String(p.text || '').trim()
    const start = Date.now()
    const raw = await renderVoice(text,cfg.style,signal,db)
    const audio = await tuneAudio(db,raw,cfg,signal)
    if (!sameTuning(cfg,tuning(db))) throw Error('全局调音已改变，请重新试听')
    signal?.throwIfAborted()
    const id = randomUUID()
    const timer = setTimeout(()=>previews.delete(id),300000)
    timer.unref()
    if (previews.size >= 6) previews.delete(previews.keys().next().value)
    previews.set(id,{ room,text,raw,audio,style:cfg.style,pitch:cfg.pitch,speed:cfg.speed })
    return { id, audio, device:voiceKit(db).last, seconds: Math.round((Date.now()-start)/100)/10 }
  }
  if (p.op === 'voiceSend') {
    if (!cfg.master) throw Error('当前会话已关闭语音发送')
    const saved = previews.get(p.id)
    if (!saved || saved.room !== room || saved.style !== cfg.style || !sameTuning(saved,cfg) || saved.text !== p.text?.trim())
      throw Error('试听已失效，请重新合成')
    const segment = await record(saved.audio)
    signal?.throwIfAborted()
    const current = voiceSettings(db,room)
    if (previews.get(p.id)!==saved || !current.master || current.style!==saved.style ||
        !sameTuning(current,cfg) || bridge.self!==p.bot) throw Error('试听已失效，请重新合成')
    previews.delete(p.id)
    return fish.send(p.target,saved.text,'手动发送','',null,signal,{voice:saved.style},segment)
  }
  return cfg
}
// SnowLuma uploads NT SILK unchanged. Keep WAV for local preview and tuning.
export async function record(audio) {
  const { encode } = await import('./vendor/silk-wasm/index.mjs')
  const { data } = await encode(Buffer.from(audio,'base64'),0)
  const silk = Buffer.from(data)
  if (silk.length<=10 || silk[0]!==2 || silk.toString('ascii',1,10)!=='#!SILK_V3')
    throw Error('QQ 语音编码失败')
  return {type:'record',data:{file:'base64://'+silk.toString('base64')}}
}
