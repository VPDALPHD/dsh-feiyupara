import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Store } from '../plugin/lib/store.js'
import { loadSettings, configure } from '../plugin/lib/config.js'
import { Fish } from '../plugin/lib/fish.js'
import { compactIdleRoom, roomContextAction, contextStatus } from '../plugin/lib/room-context.js'
import { RoomCompactions } from '../plugin/lib/session-flow.js'
import { sessionPolicy, prepareSession, prepareOrCompactSession, commitSessionTurn,
  evaluateRotation, loadSession, sessionCheckpoint } from '../plugin/lib/session.js'

const bot = '50101', group = bot + ':g:60101', dm = bot + ':p:50102'
const hour = 3_600_000
const limit = s => [s.maxTurnsPerConv, s.maxContextTokens, s.idleResetMinutes, s.idleMinTokens]

function setup(t) {
  const temp = mkdtempSync(join(tmpdir(), 'feiyu-session-'))
  const db = new Store(temp)
  const fish = new Fish({ agentDefaultModel: { currentSelection: () => ({provider:'test',model:'chat'}) } }, db)
  clearInterval(fish.timer)
  clearInterval(fish.trim)
  clearTimeout(fish.sleepTimer)
  Object.assign(db.config, {
    name:'小鲸',persona:'喜欢摄影',token:'local-test',enabled:true,reply:true,bot,owner:'50102',groups:['60101'],
    quietStart:0,quietEnd:0,napEnabled:false,proactive:false,learn:false,memory:false,
    wakeEnabled:false,replyCheck:false,stickers:false,
  })
  fish.bodyClock.sync()
  fish.sleeping = false
  const calls = []
  fish.bridge.self = bot
  fish.bridge.status = () => ({ online:true })
  fish.bridge.action = async () => assert.fail('不应调用 QQ')
  fish.model.compact = async ({room}) => {
    calls.push(room)
    return {summary:'周五拍日落', contextWindow:65536}
  }
  function turn(room, promptTokens, now) {
    const session = prepareSession(db, room, db.roomConfig(room), { route:'test/chat', now, skipRotation:true })
    return commitSessionTurn(db, session, {userText:'带相机',assistantText:'好',promptTokens,now})
  }
  function chat(room, ts) {
    return Number(db.run('INSERT INTO chat(room,ts,reason) VALUES(?,?,?)',room,ts,'旁听').lastInsertRowid)
  }
  t.after(async () => {
    await fish.close()
    db.close()
    rmSync(temp,{recursive:true,force:true,maxRetries:3})
  })
  return { db,fish,calls,turn,chat,now:Date.now() }
}

test('旧配置升级，私聊可单独调整和恢复，群聊历史覆盖值不再生效', async t => {
  const old = { sessionMaxTokens:300000, sessionPrivateMaxTokens:400000, sessionIdleMinutes:30, sessionIdleMinTokens:200000 }
  const c = loadSettings(old)
  assert.deepEqual(limit(sessionPolicy(c,dm)),[40,40000,60,20000])
  assert.deepEqual(limit(sessionPolicy(old,group)),[30,30000,60,15000])
  assert.equal(c.sessionIdleMinTokens,undefined)
  const { db,fish } = setup(t)
  const saved = configure(db.config,{sessionMaxTurns:190,sessionMaxTokens:800000,sessionIdleMinutes:20})
  assert.deepEqual([saved.sessionMaxTurns,saved.sessionMaxTokens,saved.sessionIdleMinutes],[30,30000,60])
  const set = (target,field,value) => roomContextAction(fish,{bot,target,op:'setRoomContextLimit',field,value})
  db.set('sessionLimits:'+group,{maxTurns:70,maxTokens:55000})
  for (const field of ['maxTurns','maxTokens']) await assert.rejects(set('g:60101',field,null),/固定/)
  assert.deepEqual(limit(sessionPolicy(c,group,db)),[30,30000,60,15000])
  assert.equal(contextStatus(fish,group).fixed,true)
  await set('p:50102','maxTurns',55)
  await set('p:50102','maxTokens',42001)
  assert.deepEqual(limit(sessionPolicy(c,dm,db)),[55,42001,60,21000.5])
  assert.equal(contextStatus(fish,dm).fixed,false)
  await set('p:50102','maxTokens',null)
  assert.deepEqual(limit(sessionPolicy(c,dm,db)),[55,40000,60,20000])
})

test('空闲一小时含等号，用量过半不含等号，满轮和超限仍独立判断', () => {
  const at = Date.now()
  for (const room of [dm,group]) {
    const policy = sessionPolicy({},room)
    const { idleMinTokens:half, maxContextTokens:cap, maxTurnsPerConv:turns } = policy
    const due = (tokens,elapsed,n=1) => evaluateRotation(
      {turns:n,promptTokens:tokens,lastTurnAt:at},policy,{now:at+elapsed}).compactable
    assert.equal(due(half,hour+1),false)
    assert.equal(due(half+1,hour-1),false)
    assert.equal(due(half+1,hour),true)
    assert.equal(due(half+1,hour,0),false)
    assert.equal(due(cap,0),false)
    assert.equal(due(cap+1,0),true)
    assert.equal(due(5000,0,turns),true)
  }
})

test('定时器在无人发言时启动，群里只旁听也重计空闲，摘要不重复压缩', async t => {
  const {db,fish,turn,chat,calls,now} = setup(t)
  turn(dm,20001,now-hour)
  turn(group,15001,now-hour)
  chat(group,now-20000)
  await fish.tick()
  assert.deepEqual(calls,[dm])
  assert.equal(sessionCheckpoint(db,dm),'周五拍日落')
  assert.equal(loadSession(db,group).turns,1)
  await compactIdleRoom(fish,now+hour-20001)
  assert.deepEqual(calls,[dm])
  await compactIdleRoom(fish,now+hour-20000)
  assert.deepEqual(calls,[dm,group])
  assert.equal(db.one('SELECT count(*) n FROM chat').n,1)
  assert.equal(loadSession(db,group).lastSeq,0)
  db.run('UPDATE chat_sessions SET promptTokens=22000')
  await compactIdleRoom(fish,now+hour*3)
  assert.equal(calls.length,2)
})

test('群聊活跃时不按最后一次回复误压；新消息到达时按之前的实际空档判断', async t => {
  const {db,fish,turn,chat,calls,now} = setup(t)
  turn(group,16000,now-2*hour)
  const wake = ts => prepareOrCompactSession(db,fish.model,group,db.roomConfig(group),{
    route:'test/chat', now:ts+3000, beforeSeq:chat(group,ts),
  })
  chat(group,now-hour+1)
  assert.ok(!(await wake(now)).compacted)
  assert.equal((await wake(now+hour)).compacted,true)
  assert.deepEqual(calls,[group])
})

test('首次不批量补压旧记录，重启能接住跨过一小时的会话，同秒到期逐间处理', async t => {
  const {db,fish,turn,calls,now} = setup(t)
  turn(group,16000,now-10*hour)
  turn(dm,22000,now-10*hour)
  await compactIdleRoom(fish,now)
  assert.deepEqual(calls,[])
  for (const key of [group,dm,'aux:wake:'+dm,'50202:p:50102']) turn(key,22000,now-hour+1)
  fish.compactions = new RoomCompactions()
  fish.compactions.startedAt = now+120000
  await compactIdleRoom(fish,now+120000)
  assert.deepEqual(calls,[group])
  fish.compactions = new RoomCompactions()
  await compactIdleRoom(fish,now+120001)
  assert.equal(calls.length,1)
  await compactIdleRoom(fish,now+150000)
  assert.deepEqual(calls,[group,dm])
  await compactIdleRoom(fish,now+2*hour)
  assert.deepEqual(calls,[group,dm])
  assert.equal(loadSession(db,'aux:wake:'+dm).turns,1)
})

test('空闲压缩期间收到新消息，整理完交还原有队列，重置后不写入迟到的摘要', async t => {
  const {db,fish,turn,now} = setup(t)
  turn(group,15001,now-hour)
  turn(dm,20001,now-hour)
  let gate = Promise.withResolvers()
  const resumed = []
  fish.model.compact = () => gate.promise
  fish.resumeAfterCompact = items => resumed.push(...items)
  const pending = compactIdleRoom(fish,now)
  assert.equal(fish.compactions.hold({room:group,seq:2}),true)
  assert.equal(fish.compactions.hold({room:dm,seq:3}),false)
  gate.resolve({summary:'结伴去海边'})
  assert.equal(await pending,true)
  assert.deepEqual(resumed,[{room:group,seq:2}])
  assert.equal(sessionCheckpoint(db,group),'结伴去海边')
  gate = Promise.withResolvers()
  const cancelled = compactIdleRoom(fish,now+30000)
  assert.ok(fish.compactions.has(dm))
  fish.cancelRoom(dm)
  db.resetContext(dm,4)
  gate.resolve({summary:'已经清空'})
  assert.equal(await cancelled,false)
  assert.equal(loadSession(db,dm),null)
})

test('后台压缩失败不反复调用模型，原话保留，可从面板手动重试', async t => {
  const {db,fish,turn,now} = setup(t)
  const old = turn(dm,20001,now-hour)
  const gate=Promise.withResolvers()
  let attempts=0
  fish.model.compact=async () => {
    if (++attempts===1) return gate.promise
    return {summary:'改到周六拍照',contextWindow:65536}
  }
  const pending=compactIdleRoom(fish,now)
  assert.equal(fish.compactions.has(dm),true)
  await compactIdleRoom(fish,now+60000)
  assert.equal(attempts,1)
  gate.reject(Error('测试失败'))
  assert.equal(await pending,false)
  assert.ok(contextStatus(fish,dm).retryAfter>now)
  await compactIdleRoom(fish,now+3*hour)
  assert.equal(attempts,1)
  assert.deepEqual(loadSession(db,dm).messages,old.messages)
  await roomContextAction(fish,{op:'compactRoom',bot,target:'p:50102',revision:contextStatus(fish,dm).revision})
  assert.equal(attempts,2)
  assert.equal(sessionCheckpoint(db,dm),'改到周六拍照')
})

test('停用、休眠、离线、记忆关闭和进行中的回复不触发后台压缩', async t => {
  const {db,fish,turn,calls,now} = setup(t)
  turn(group,16000,now-hour)
  turn(dm,20001,now-hour)
  for (const field of ['reply','enabled','persistentSession']) {
    db.config[field]=false
    await compactIdleRoom(fish,now)
    db.config[field]=true
  }
  fish.sleeping=true
  await compactIdleRoom(fish,now)
  fish.sleeping=false
  fish.bridge.status=()=>({online:false})
  await compactIdleRoom(fish,now)
  fish.bridge.status=()=>({online:true})
  db.set('memoryMode:'+group,'off')
  fish.pending.set('test',{room:dm})
  try { await compactIdleRoom(fish,now) } finally { fish.pending.delete('test') }
  assert.deepEqual(calls,[])
})
