import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveVideoTools, usingKit } from './video_tools.js'

const run = promisify(execFile)
const key = 'jingVoiceTuning'
export function tuning(db) {
  return db.get(key, {pitch:0, speed:1})
}
export function sameTuning(a,b) {
  return a.pitch===b.pitch && a.speed===b.speed
}
export function saveTuning(db,{pitch,speed}) {
  if (!Number.isFinite(pitch) || pitch < -6 || pitch > 6 ||
      !Number.isFinite(speed) || speed < 0.7 || speed > 1.5)
    throw Error('音高范围为 -6 到 +6 半音，语速范围为 0.70 到 1.50 倍')
  if ((pitch!==0 || speed!==1) && !resolveVideoTools(db.home).ffmpeg)
    throw Error('请先在漫游 → 视频工具安装 FFmpeg')
  const value = {pitch:Math.round(pitch*10)/10, speed:Math.round(speed*100)/100}
  db.set(key,value)
  return value
}
export async function tuneAudio(db,raw,{pitch,speed},signal) {
  signal?.throwIfAborted()
  if (pitch===0 && speed===1) return raw
  return usingKit(db.home,async()=>{
    const {ffmpeg}=resolveVideoTools(db.home)
    if (!ffmpeg) throw Error('请先在漫游 → 视频工具安装 FFmpeg')
    const folder=await mkdtemp(join(tmpdir(),'jing-tone-'))
    const input=join(folder,'original.wav'), output=join(folder,'voice.wav')
    try {
      await writeFile(input,Buffer.from(raw,'base64'),{signal})
      const factor=2**(pitch/12)
      const filter=af=>run(ffmpeg,['-nostdin','-v','error','-y','-i',input,'-af',af,
        '-ar','24000','-ac','1','-c:a','pcm_s16le',output],{windowsHide:true,signal,timeout:15000})
      try {
        if (pitch===0) await filter('atempo='+speed)
        else await filter('rubberband=pitch='+factor+':tempo='+speed+':formant=preserved:pitchq=quality')
      } catch(e) {
        signal?.throwIfAborted()
        if (!/No such filter|Filter not found/i.test(e.stderr||'')) throw e
        // Essentials builds may omit Rubber Band. Compensate for the rate change using atempo.
        const rate=Math.round(24000*factor)
        const tempo=Math.sqrt(speed*24000/rate)
        await filter('asetrate='+rate+',aresample=24000,atempo='+tempo+',atempo='+tempo)
      }
      const wav=await readFile(output,{signal})
      if (wav.length<1000 || wav.toString('ascii',0,4)!=='RIFF') throw Error('无效音频')
      return wav.toString('base64')
    } catch(e) {
      signal?.throwIfAborted()
      throw Error('音高或语速处理失败，请检查 FFmpeg 或恢复原声')
    } finally {
      await rm(folder,{recursive:true,force:true}).catch(()=>{})
    }
  })
}

