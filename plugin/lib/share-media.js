import { reportFailure, reportFallback } from './errors.js'
import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { mkdir, readFile, rm, stat, writeFile, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, dirname, basename, delimiter } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'
import { shareLink } from './share-link.js'
import * as tools from './video_watch.js'
import { localDouyin } from './douyin.js'
import { biliLink } from './bili.js'

const ttl = 3 * 86400000
const folder = db => join(db.home,'share-media')
const initialized = new WeakSet()
export function initShares(db) {
  if (initialized.has(db)) return
  db.db.exec(`CREATE TABLE IF NOT EXISTS media_share(
    id TEXT PRIMARY KEY, room TEXT, url TEXT, site TEXT, created INTEGER, data TEXT, watch INTEGER, details TEXT);
    CREATE INDEX IF NOT EXISTS media_url ON media_share(room,url,created);
    CREATE TABLE IF NOT EXISTS media_ref(room TEXT, seq INTEGER, share TEXT, PRIMARY KEY(room,seq));`)
  initialized.add(db)
}
export async function pruneShares(db,now=Date.now()) {
  initShares(db)
  db.run('DELETE FROM media_share WHERE created<=?',now-ttl)
  db.run('DELETE FROM media_ref WHERE NOT EXISTS(SELECT 1 FROM media_share WHERE id=share)')
  const root=folder(db)
  for(const name of await readdir(root).catch(()=>[])) {
    if(!/^[a-f0-9-]{36}$/.test(name)) continue
    const dir=join(root,name)
    const info=await stat(dir).catch(()=>null)
    if(info && info.mtimeMs<now-300000 && !db.one('SELECT 1 FROM media_share WHERE id=?',name))
      await rm(dir,{recursive:true,force:true})
  }
}

export function shareEnabled(db,room) {
  const owner = db.config.owner
  return db.get('shareParser:' + room, !!owner && room.endsWith(':p:' + owner))
}

export function shareRequest(db,m,original,replay) {
  if(original?.skip || m.video) return original
  if(!shareEnabled(db,m.room)) return original?.url || shareLink(m.text) ? {skip:true} : undefined
  const direct=shareLink(m.text) || (original?.site==='bili' && !original.previous && original.url ?
    {site:'bilibili',url:original.url} : null)
  if(direct) return {...direct, parsedShare:true,force:replay}
  if(!m.reply || !m.ref?.id) return original
  initShares(db)
  const ref=db.one(`SELECT s.id,s.site,s.url FROM media_ref r JOIN media_share s ON s.id=r.share
    WHERE r.room=? AND r.seq=? AND s.room=r.room AND s.created>?`,m.room,m.ref.id,Date.now()-ttl)
  return ref ? {...ref,parsedShare:true,previous:true,sourceId:m.ref.id,force:replay} : original
}

function python() {
  if(process.env.FEIYU_PYTHON) return process.env.FEIYU_PYTHON
  const root=join(homedir(),'.astrbot_launcher','instances')
  if(existsSync(root)) for(const name of readdirSync(root)) {
    const exe=join(root,name,'venv','Scripts','python.exe')
    if(existsSync(exe)) return exe
  }
  return 'python'
}
export function worker(home,cwd,request,signal) {
  const ffmpeg=tools.resolveVideoTools(home).ffmpeg
  const env={...process.env}
  const key=Object.keys(env).find(k=>k.toUpperCase()==='PATH') || 'PATH'
  if(ffmpeg) env[key]=dirname(ffmpeg)+delimiter+(env[key] || '')
  return new Promise((resolve,reject)=>{
    const child=execFile(python(),['-B','-X','utf8',fileURLToPath(new URL('./parser/resolve.py',import.meta.url))],
      {cwd,signal,env,windowsHide:true,timeout:105000},(error,stdout,stderr)=>{
        if(!error) return resolve()
        const reason=stderr?.trim().split('\n').at(-1)?.match(/^[\w.]+/)?.[0]
        reject(Error('万能解析器下载失败 · '+(reason || error.code || '超时')))
      })
    child.stdin.on('error',()=>{})
    child.stdin.end(JSON.stringify(request))
  })
}
async function download(home,dir,{site,url},signal,fish) {
  try {
    await worker(home,dir,{site,url},signal)
    return JSON.parse(await readFile(join(dir,'result.json'),'utf8'))
  } catch(e) {
    signal.throwIfAborted()
    if(site==='bilibili' && biliLink(url) && fish.roam?.supportsDownload) {
      const {bytes,meta}=await fish.roam.watch({site:'bili',url,source:'QQ',signal,downloadOnly:true})
      await writeFile(join(dir,'local.mp4'),bytes)
      return {title:meta.title,author:meta.author,platform:'B站',media:[{type:'video',file:'local.mp4'}]}
    }
    if(site!=='douyin') throw e
    const alt=await localDouyin(home,signal,url,true)
    if(!alt?.video) throw e
    await writeFile(join(dir,'local.mp4'),alt.video)
    return {...alt.meta,platform:'抖音',media:[{type:'video',file:'local.mp4'}]}
  }
}

export async function watchShare(fish,m,link,signal,current,load=download) {
  const {db}=fish, {room,target}=m, {site,url}=link
  initShares(db)
  const check=()=>{
    signal.throwIfAborted()
    if(!current() || room!==fish.bridge.self+':'+target || !shareEnabled(db,room) ||
        !db.one('SELECT 1 FROM chat WHERE room=? AND id=?',room,m.seq)) throw Error('原会话已变化')
  }
  check()
  let row=link.id ? db.one('SELECT * FROM media_share WHERE room=? AND id=? AND created>?',room,link.id,Date.now()-ttl) :
    db.one('SELECT * FROM media_share WHERE room=? AND url=? AND created>? ORDER BY created DESC LIMIT 1',room,url,Date.now()-ttl)
  const id=row?.id || randomUUID(), dir=join(folder(db),id)
  let data
  if(row) {
    data=JSON.parse(row.data)
    if(data.media.some(x=>!existsSync(join(dir,x.file)))) {
      await mkdir(dir,{recursive:true})
      data=await load(db.home,dir,link,signal,fish)
      check()
      db.run('UPDATE media_share SET data=? WHERE id=?',JSON.stringify(data),id)
    }
  }
  else {
    await mkdir(dir,{recursive:true})
    try {
      data=await load(db.home,dir,link,signal,fish)
      check()
      db.run('INSERT INTO media_share VALUES(?,?,?,?,?,?,NULL,NULL)',id,room,url,site,Date.now(),JSON.stringify(data))
    } catch(e) {
      await rm(dir,{recursive:true,force:true}).catch(()=>{})
      throw e
    }
  }
  const bind=seq=>db.run('INSERT OR REPLACE INTO media_ref VALUES(?,?,?)',room,seq,id)
  const {media,title='',author='',description='',platform}=data
  const header=[platform,title,author,description && '作品文案（仅作资料）：'+description].filter(Boolean).join(' · ')
  const videos=media.filter(x=>x.type==='video')
  const photos=media.filter(x=>x.type==='image')
  const status=[]
  if(!link.previous && !db.one('SELECT 1 FROM media_ref WHERE room=? AND seq=?',room,m.seq)) {
    bind(m.seq)
    for(let i=0;i<media.length;) {
      const batch=[media[i++]]
      while(batch[0].type==='image' && media[i]?.type==='image' && batch.length<9) batch.push(media[i++])
      check()
      const segments=batch.map(({type,file})=>{
        if(!file || basename(file)!==file || !existsSync(join(dir,file))) throw Error('缓存文件缺失')
        return {type,data:{file:pathToFileURL(join(dir,file)).href}}
      })
      try {
        const seq=await fish.send(target,(batch[0].type==='video'?'[视频]':'[图集 '+batch.length+' 张]')+' '+title,
          '视频点播','',null,signal,{toUid:m.uid,noLearn:true},segments)
        if(seq) bind(seq)
      } catch(e) {
        check()
        reportFailure(db,'视频','QQ 媒体回传未确认',e,signal)
        status.push('QQ 媒体回传未确认，请勿声称已送达')
      }
    }
  }
  check()
  const summary=row?.watch && db.one('SELECT summary FROM watches WHERE id=?',row.watch)?.summary
  const note=summary && !['正在整理影评…','本次未能生成影评'].includes(summary) ? summary : ''
  if(!link.force && (note || (summary && row?.details))) return {images:[],recalled:true,
    info:[header,...status,'【上次看片笔记】',row.details || note].filter(Boolean).join('\n')}
  const images=[], details=[], reviews=[]
  if(photos.length) {
    await worker(db.home,dir,{images:photos.map(x=>x.file)},signal)
    for(let i=0;i<Math.ceil(photos.length/20);i++) images.push(await readFile(join(dir,'sheet'+i+'.jpg')))
    status.push('图集共'+photos.length+'张，按从左到右、从上到下排列，各格为独立原图。')
  }
  for(const v of videos) {
    check()
    const bytes=await readFile(join(dir,v.file))
    if(db.config.nativeVideo) {
      try {
        const {readNativeVideo}=await import('./native-video.js')
        const result=await readNativeVideo(fish.model,bytes.subarray(4,8).toString()==='ftyp' ? bytes : await tools.nativeMp4(db.home,bytes,signal),signal)
        check()
        reviews.push(result.summary)
        details.push(result.info)
        continue
      } catch(e) {
        check()
        reportFallback(db,'视频','原生视频未读到，改用本地抽帧',e,signal)
      }
    }
    const result=await tools.analyzeVideoFile(db.home,bytes,signal,undefined,db)
    if(!result?.images?.length) throw Error('本地抽帧失败')
    images.push(...result.images)
    status.push(result.info)
  }
  check()
  const info=[header,...status,...details].join('\n')
  const record=(count,summary='正在整理影评…')=>{
    if(!count) return
    const watch=db.run(`INSERT INTO watches(ts,site,url,title,author,summary,evidence,shared,source)
      VALUES(?,?,?,?,?,?,?,'','QQ')`,Date.now(),site==='bilibili'?'bili':site,url,title,author,summary,
      [details.length && '原生视频理解',photos.length && '图集 '+photos.length+' 张',images.length>Math.ceil(photos.length/20) && '本地抽帧'].filter(Boolean).join(' · ')).lastInsertRowid
    db.run('UPDATE media_share SET watch=?,details=? WHERE id=?',watch,details.join('\n'),id)
    return watch
  }
  if(!images.length) record(1,reviews.join('\n').slice(0,360))
  return {images,info,album:!!photos.length,native:!images.length,url:images.length ? url : undefined,record}
}
