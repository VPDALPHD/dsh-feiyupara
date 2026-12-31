import { roomContextAction } from './room-context.js'
import { monitorReload } from './reload-state.js'
import { pruneShares } from './share-media.js'
import { voiceKit } from './voice_tools.js'
import { voiceAction } from './voice.js'
import { artBatch } from './art-batch.js'
import { installFanart } from './fanart.js'
import { saveCategory, removeCategory, categories, autoNames } from './art-categories.js'
import { importArt, savePack, removePack, clearPackSemantics, moveArt } from './art-packs.js'
import { presentNote } from './note-people.js'
import { openBiliReply } from './bili-locate.js'
import { readPicture, prunePictures } from './chat-images.js'
import { installWorkGuard } from './work-context.js'
import { errorStart, errorPage, recordError, cancelled, reportFailure, reportFallback } from './errors.js'
import { usagePage } from './usage.js'
import { VideoKit } from './video_tools.js'
import { changeNote, evidence, transaction } from './ledger.js'
import { termsPage, saveTerm, termEvidence, explainTerm } from './slang.js'
import { profile, editProfileNote, checkProfileSubject } from './profiles.js'
import { setAgent, releaseContext } from './agent-guard.js'
import { queryFor } from './recall.js'
import { frequency, setFrequencies } from './frequency.js'
import { endpoint } from './service.js'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { artHasMeaning, sources } from './catalog.js'
import { signature, artSignature } from './vectors.js'
import { Store, mediaType } from './store.js'
import { Fish } from './fish.js'
import { allowed, configure, publicConfig, snowConnections, check, clean, qq } from './config.js'
import { lessonAction } from './conversations.js'
import { clearSession } from './session.js'
import { commentPage, clearDouyinPause } from './bili-comment-log.js'
import { rhythm } from './model.js'
import { mainPersonaText, mainPersonaSuffix } from './context.js'
import { identify, sites } from './video.js'
import { qqBytes } from './media.js'
import { webSearch as testWebSearch } from './web-search.js'
import {shareFact} from './memory-v2.js'
export const name = 'dsh-feiyupara'
export const version = '1.0.0-beta'
export const inject = [
  'webServer',
  'llm',
  'agentDefaultModel',
  'attachments',
  'sessionController',
  'agents',
  'workspaceRegistry',
  'systemPrompt',
]
const PERSONA_SECTION = 'dsh-feiyupara:persona'
const PERSONA_SUFFIX_SECTION = 'dsh-feiyupara:persona-suffix'
const imgData = (a) => 'data:' + a.type + ';base64,' + Buffer.from(a.bytes).toString('base64')
import { dreamAction, dreamPage } from './dream-store.js'
import { historyBatch } from './dream.js'
import { syncPanel } from './panel-sync.js'
import { sleepPlan } from './body-clock.js'

// The panel needs the clock boundaries only. Keep the fish's internal state private.
function panelConfig(c) {
  const settings = publicConfig(c)
  const plan = sleepPlan(c)
  if (plan) settings.sleepWindows = plan.map(({ start, end }) => [start, end])
  return settings
}

export async function handle(fish, p, signal) {
  if (p.op === 'panelSync' || (p.panel === true && ['status','messages','conversations'].includes(p.op)))
    return syncPanel(fish, p, request => handle(fish, request, signal), signal)
  const { db, bridge, model, roam, semantic } = fish,
    c = db.config
  const id = Number(p.id || 0)
  switch (p.op) {
    case 'roomFeature': {
      const room = fish.conversations.room(p)
      if (!p.bot || typeof p.enabled !== 'boolean') throw Error('会话设置无效')
      if (p.feature === 'shareParser') {
        db.set('shareParser:' + room, p.enabled)
        return p.enabled
      }
      if (p.feature === 'drawing') return fish.drawing.toggle(room, p.enabled)
      if (p.feature !== 'stickers') throw Error('未知的会话设置')
      db.set('stickers:' + room, p.enabled)
      return p.enabled
    }
    case 'voiceTools':
    case 'voiceStatus':
    case 'voiceCompare':
    case 'voiceTune':
    case 'voiceSave':
    case 'voicePreview':
    case 'voiceSend':
      return voiceAction(fish,p,signal)
    case 'sendQQ': {
      const room = fish.conversations.room(p)
      check(p.bot && p.bot === bridge.self && room === bridge.self + ':' + p.target, 'QQ 离线或账号已切换')
      const text = typeof p.text === 'string' ? p.text.trim() : ''
      check(text && text.length <= 1800, '消息应为 1 到 1800 字')
      return fish.send(p.target, text, '手动发送', '', null, signal)
    }
    case 'drawHistory':
    case 'drawHistoryImage':
    case 'drawHistoryDelete':
    case 'drawStatus':
    case 'drawThumb':
    case 'drawRemove':
    case 'drawRef':
    case 'drawSave':
    case 'drawModels':
    case 'drawTest':
      fish.panelDrawing = (fish.panelDrawing || 0) + 1
      try { return await fish.drawing.handle(p, signal, p.target ? fish.conversations.room(p) : undefined) }
      finally { fish.panelDrawing-- }
    case 'errors':
      return { ...errorPage(db, p), environment: { version, platform: process.platform, arch: process.arch, node: process.version } }
    case 'usage':
      return usagePage(db, p.before, p)
    case 'status':
      return {
        version,
        config: panelConfig(c),
        bridge: fish.conversations.pondStatus(p.knownAvatar),
        model: model.selection(),
        rhythm: rhythm(),
        stats: db.stats(),
        memory: fish.memory.status(),
        dream: fish.dreams?.status(),
        missingVectors: {
          ...fish.speech.missingVectors(),
          stickers: semantic.vectorCounts().missingVector,
        },
        roam: roam.status(),
        queue:
          fish.pending.size +
          fish.jobs.size +
          fish.wake.pending.size +
          fish.wake.active.size +
          fish.work.jobs.size,
        errorCount: db.one('SELECT count(*) n FROM error_log WHERE ts>=?', errorStart()).n,
        events: db.all('SELECT * FROM events ORDER BY id DESC LIMIT 50'),
        people: db.peopleList(),
        rooms: db.all(
          `SELECT r.room, max(r.ts) ts,
                  coalesce(
                    nullif(c.name, ''),
                    (SELECT p.nick FROM people p WHERE p.room=r.room AND r.room LIKE '%:p:%' AND p.nick<>'' ORDER BY p.ts DESC LIMIT 1),
                    ''
                  ) name
           FROM (
             SELECT room, max(ts) ts FROM chat GROUP BY room
             UNION ALL
             SELECT room, max(ts) ts FROM people GROUP BY room
             UNION ALL
             SELECT room, max(ts) ts FROM notes WHERE room NOT IN ('desk','public') GROUP BY room
             UNION ALL
             SELECT (bot||':'||target) room, ts FROM contacts
           ) r
           LEFT JOIN contacts c ON (c.bot||':'||c.target)=r.room
           GROUP BY r.room
           ORDER BY ts DESC LIMIT 200`,
        ),
        last: db.all("SELECT * FROM watches WHERE source<>'QQ' ORDER BY id DESC LIMIT 1")[0],
        hours: db.all(
          "SELECT strftime('%H',ts/1000,'unixepoch','localtime') h,count(*) n FROM chat WHERE ts>=? GROUP BY h",
          new Date().setHours(0, 0, 0, 0),
        ),
      }
    case 'setRoomGreeting': {
      const room = fish.conversations.room(p)
      check(typeof p.enabled === 'boolean', '无效的问候开关')
      db.set('sleepGreeting:' + room, p.enabled)
      if (!p.enabled) {
        const job = fish.jobs.get(room)
        if (job?.b.greeting) {
          if (!job.controller.signal.aborted) job.cancelReason = '早晚安设置已变更'
          job.controller.abort()
        }
      }
      return p.enabled
    }
    case 'memoryOrganize': {
      const room=fish.conversations.room(p)
      check(typeof p.enabled==='boolean','请选择整理权限')
      db.set('memoryOrganize:'+room,p.enabled)
      if(!p.enabled)fish.dreams.controller?.abort()
      return p.enabled
    }
    case 'setRoomMemory': {
      const room = fish.conversations.room(p)
      check(['on','read','off'].includes(p.mode), '无效的记忆模式')
      if (db.memoryMode(room) !== p.mode) {
        fish.cancelRoom(room, { keepWork: true })
        db.set('memoryMode:' + room, p.mode)
        clearSession(db, room, '记忆模式变更')
        if(db.config.sharedGroups.includes(room.split(':')[2])) db.run("DELETE FROM chat_sessions WHERE room GLOB '*:[gp]:*'")
        fish.speech.resetConversation(room)
      }
      return db.memoryMode(room)
    }
    case 'roomContext':
    case 'setRoomContextLimit':
    case 'compactRoom':
      return roomContextAction(fish, p, signal)
    case 'conversations':
      return fish.conversations.list(p.refresh)
    case 'chatPicture': {
      const room = fish.conversations.room(p)
      const slot = p.slot ?? 0
      check(Number.isSafeInteger(id) && id>0 && Number.isSafeInteger(slot) && slot>=0, '图片编号无效')
      const img = readPicture(db,room,id,slot)
      check(img, '未能取回图片，可能已过期或撤回')
      return imgData(img)
    }
    case 'messages':
      return fish.conversations.messages(p)
    case 'lessonSeed':
    case 'lessonScene':
    case 'lessonTest':
      return lessonAction(fish,p,signal)
    case 'decision':
      return fish.conversations.detail(p)
    case 'setAgent': {
      const room = fish.conversations.room(p)
      const uid = String(p.uid || '')
      check(p.bot && room.startsWith(p.bot + ':'), '登录账号已变化，请重新打开画像')
      checkProfileSubject(db, room, uid)
      const result = setAgent(db, room, uid, p.agent)
      if (result.agent) fish.pauseAgents(room)
      return result
    }
    case 'profile': {
      const room = fish.conversations.room(p), bot = room.split(':')[0]
      if (qq(bot) && String(p.uid) === bot)
        return { uid: bot, nick: c.name, self: true, agent: true }
      return profile(db, room, p)
    }
    case 'saveProfile':
      return profile(db, fish.conversations.room(p), p, true)
    case 'updatePortrait': {
      const room = fish.conversations.room(p)
      return transaction(db, () => {
        if (p.profile) profile(db, room, p, true)
        check(Array.isArray(p.notes) && p.notes.length <= 60, '单次可修改 60 条记忆')
        for (const note of p.notes) editProfileNote(db, room, { uid: p.uid, note })
        return profile(db, room, p)
      })
    }
    case 'profileNote':
      return editProfileNote(db, fish.conversations.room(p), p)
    case 'pondAvatar':
      return fish.conversations.pondAvatar(p, signal)
    case 'avatar':
      return fish.conversations.avatar(p, signal)
    case 'frequency':
      return frequency(fish, p)
    case 'rateMembers':
      return fish.conversations.rateMembers(p)
    case 'setFrequencies':
      return setFrequencies(fish, p)
    case 'scope':
      return fish.conversations.scope()
    case 'directory':
      return fish.conversations.directory(p)
    case 'removeConversation': {
      const { bot, target, action, deleteMemory } = p
      check(bot && ['pause', 'delete'].includes(action), '请选择会话操作')
      const room = fish.conversations.room(p)
      const id = target.slice(2), group = target.startsWith('g:')
      const next = configure(c, group
        ? { groups: c.groups.filter(x => x !== id) }
        : { friends: c.friends.filter(x => x !== id), ownerPaused: c.ownerPaused || id === c.owner })
      if (action === 'delete') {
        check(typeof deleteMemory === 'boolean', '请选择是否删除相关记忆')
        check(!db.one('SELECT 1 FROM work WHERE room=? AND ended=0',room), '请先结束这个会话中的工作任务')
        if (group) next.sharedGroups = next.sharedGroups.filter(x => x !== id)
        transaction(db, () => {
          // Chat and note triggers release dependent snapshots, media links and indexes.
          db.run('DELETE FROM chat_sessions WHERE room=? OR room LIKE ?',room,'aux:%:' + room)
          for (const table of ['chat','initiative','participation','reunions',
            'qq_agent_holds','qq_room_agents','work','usage','slang_turns'])
            db.run('DELETE FROM ' + table + ' WHERE room=?', room)
          for (const table of ['contacts','avatar_cache','cadence'])
            db.run('DELETE FROM ' + table + ' WHERE bot=? AND target=?',bot,target)
          for (const key of ['contextStart','sessionLimits','groupHours','listen','memoryMode','memoryOrganize','mute','proactive','sleepGreeting','早安','晚安',
            'withdrawn','recallEvents','wakeRecallEvents','selfCard','selfRole'])
            db.run('DELETE FROM prefs WHERE k=?', key + ':' + room)
          if (deleteMemory) {
            for (const table of ['notes','slang','people','profile_names'])
              db.run('DELETE FROM ' + table + ' WHERE room=?',room)
          }
          fish.configure(next)
        })
        prunePictures(db, 0, Number.MAX_SAFE_INTEGER)
      } else fish.configure(next)
      return panelConfig(db.config)
    }
    case 'saveScope': {
      const { owner, bot, revision } = fish.conversations.scope()
      check(p.bot === bot && p.revision === revision, '登录或生效会话已经变更，请重新打开')
      check([p.groups, p.friends, p.blocked].every(Array.isArray), '请选择有效的会话')
      const blocked = p.blocked.filter((x) => x !== owner)
      const friends = p.friends.filter((x) => x !== owner && !blocked.includes(x))
      const modes = { ...c.modes }
      if (Array.isArray(p.muted)) {
        for (const id of p.groups) {
          if (p.muted.includes(id)) modes[id] = 'mute'
          else if (modes[id] === 'mute') delete modes[id]
        }
      }
      const next = configure(c, { groups: p.groups, friends, blocked, modes, ownerPaused: p.ownerPaused ?? c.ownerPaused })
      check(!next.friends.includes(bot), '不能勾选机器人自己')
      fish.configure(next)
      db.log(
        '设置',
        '生效会话已更新 · ' +
          next.groups.length +
          ' 群 · ' +
          (next.friends.length + Number(!!owner && !next.ownerPaused)) +
          ' 位好友',
      )
      return panelConfig(db.config)
    }
    case 'saveQuiet': {
      const fields = ['quietStart','quietEnd','napEnabled','napStart','napEnd']
      const next = configure(c, Object.fromEntries(fields.filter(k => Object.hasOwn(p,k)).map(k => [k,p[k]])))
      fish.configure(next)
      db.log('设置', next.quietStart === next.quietEnd && !next.napEnabled ? '已关闭睡眠时段' : '睡眠时段已更新')
      return panelConfig(db.config)
    }
    case 'setFrequency':
      return frequency(fish, p, true)
    case 'wakePreview':
      return fish.wake.preview(signal)
    case 'webSearchTest': {
      const q = clean(p.q, 96) || 'DeepSeek'
      const provider = ['auto', 'deepseek', 'bing'].includes(p.provider)
        ? p.provider
        : c.webSearchProvider || 'auto'
      const started = Date.now()
      const res = await testWebSearch(q, {
        db, provider,
        maxResults: 3,
        selfNames: [c.name, ...(c.aliases || [])],
        signal,
      })
      return {
        query: res.query,
        provider: res.provider,
        hits: res.results.length,
        ms: Date.now() - started,
        fallbackFrom: res.fallbackFrom || '',
        note: res.note || '',
        sample: res.results[0]
          ? { title: res.results[0].title, snippet: clean(res.results[0].snippet || '', 120) }
          : null,
      }
    }
    case 'workspaces':
      return fish.work.workspaces()
    case 'models':
      return model.list()
    case 'save': {
      const input = { ...p.config }
      if (!input.token && !p.clear) delete input.token
      if (p.clear) input.token = ''
      if (p.snow != null) {
        const row = snowConnections()[Number(p.snow)]
        check(row, '请刷新 SnowLuma 列表')
        Object.assign(input, row, { enabled: false, reply: false })
      }
      const service = endpoint(
        { base: c.wakeBase, key: c.wakeKey, model: c.wakeModel },
        { base: input.wakeBase, key: input.wakeKey, model: input.wakeModel, clear: input.clearWake },
        'wake',
      )
      Object.assign(input, { wakeBase: service.base, wakeKey: service.key, wakeModel: service.model })
      const next = configure(c, input)
      check(!next.wakeEnabled || next.wakeKind !== 'api' || (next.wakeBase && next.wakeModel), '请填写预判模型名和 API Base URL')
      fish.configure(next)
      db.log('设置', next.reply ? '插件总开关已开启' : next.enabled ? '插件总开关已关闭（已停止工作）' : '插件已停用')
      return panelConfig(db.config)
    }
    case 'retry':
      bridge.start()
      return true
    case 'snow':
      return snowConnections().map(publicConfig)
    case 'contacts':
      return bridge.contacts(!!p.group)
    case 'notes': {
      const q = clean(p.q, 90),
        room = clean(p.room, 80)
      const state = clean(p.state, 14)
      const archive=state==='archive'
      const area=archive?"origin LIKE '导入%' AND pin=0":"(coalesce(origin,'') NOT LIKE '导入%' OR pin=1)"
      const where =
        " WHERE "+area+" AND (?='' OR room=?) AND (?='' OR state=?) AND (instr(text,?)>0 OR instr(kind,?)>0 OR instr(uid,?)>0 OR EXISTS(SELECT 1 FROM note_people r LEFT JOIN people p ON p.uid=r.uid AND p.room=notes.room WHERE r.noteId=notes.id AND (instr(r.uid,?)>0 OR instr(p.nick,?)>0)) OR EXISTS(SELECT 1 FROM people p WHERE p.room=notes.room AND p.uid=notes.uid AND instr(p.nick,?)>0) OR EXISTS(SELECT 1 FROM profile_names a WHERE a.room=notes.room AND instr(a.name,?)>0 AND (a.uid=notes.uid OR EXISTS(SELECT 1 FROM note_people r WHERE r.noteId=notes.id AND r.uid=a.uid))))"
      const params = [room, room, archive?'':state, state, q, q, q, q, q, q, q]
      const pageSize = 5
      return {
        pageSize,
        total: db.one('SELECT count(*) n FROM notes' + where, ...params).n,
        items: db.all(
          'SELECT * FROM notes' + where + ' ORDER BY pin DESC,ts DESC,id DESC LIMIT ? OFFSET ?',
          ...params, pageSize,
          Math.max(0, Math.trunc(Number(p.page) || 0)) * pageSize,
        ).map(n => {
          const info=db.one('SELECT category,nature,audience,subject FROM memory_items WHERE id=?',n.id)
          return {...presentNote(db,n),...info}
        }),
      }
    }
    case 'dreams':
      return {...dreamPage(db,p),...fish.dreams.status()}
    case 'dreamAction':
      return dreamAction(db,p)
    case 'dreamHistory':
      return historyBatch(db)
    case 'fillMemoryVectors': {
      check(c.memory && fish.memory.route(), '请先开启记忆召回并配置向量模型')
      const status = fish.memory.status()
      if (status.running || !status.missing) return status
      fish.memory.backfill('手动补齐')
      return fish.memory.status()
    }
    case 'recall': {
      check(p.room && p.q, '先选好会话，再输入要回忆的话题')
      const uid = p.uid || (p.room.includes(':p:') ? p.room.split(':')[2] : '')
      check(!uid || qq(uid), '请填有效的 QQ 号')
      const query = queryFor(clean(p.q, 450), db.history(p.room), uid)
      return fish.memory.search(p.room, uid, query, { signal, preview: true })
    }
    case 'note':
      return db.note({ ...p, origin: '手记' })
    case 'forget':
      return changeNote(db, id, 'delete')
    case 'noteStatus':
      return changeNote(db, id, p.action)
    case 'shareFact':
      check(typeof p.share==='boolean','请选择共享范围')
      return shareFact(db,id,p.revision,p.share)
    case 'noteEvidence': {
      const data=evidence(db,id)
      const {note:n,info}=data
      const groups=c.groups.filter(g=>g!==n.room.split(':')[2] && allowed(c,'g:'+g) && db.canRead(n.room.split(':')[0]+':g:'+g))
      const shareable=!!(n.uid && n.room.includes(':g:') && info?.category==='人物事实' && n.state==='active' && db.canLearn(n.room) &&
        !db.one('SELECT 1 FROM note_people WHERE noteId=? AND uid<>?',id,n.uid))
      return {...data,shareable,groups,organize:db.get('memoryOrganize:'+n.room,true)}
    }
    case 'terms':
      return termsPage(db, p)
    case 'term':
      return saveTerm(db, p)
    case 'termEvidence':
      return termEvidence(db, id)
    case 'termDraft':
      return explainTerm(fish, id, signal)
    case 'forgetRoom': {
      check(/^\d+:[gp]:\d+$/.test(p.room), '选择一个会话')
      const active = fish.jobs?.get(p.room)
      if (active) active.forgotten = true
      fish.cancelRoom(p.room)
      fish.speech?.resetConversation?.(p.room)
      return transaction(db, () => {
        releaseContext(db, p.room)
        clearSession(db, p.room, '清除本会话和记忆')
        for (const table of [
          'chat',
          'notes',
          'people',
          'initiative',
          'participation',
          'work',
          'slang',
          'slang_sources',
          'slang_turns',
          'memory_sources',
          'profile_names',
        ])
          db.run('DELETE FROM ' + table + ' WHERE room=?', p.room)
        return true
      })
    }
    case 'history':
      return db.all('SELECT * FROM chat WHERE room=? ORDER BY id DESC LIMIT 60', String(p.room)).reverse()
    case 'art':
      return db.artList(semantic.config.provider === 'off' ? null : artSignature(semantic.config), signature(semantic.config))
    case 'sources':
      return sources(db, id)
    case 'artThumbs': {
      check(Array.isArray(p.ids) && p.ids.length > 0 && p.ids.length <= 24 &&
        p.ids.every(id => Number.isSafeInteger(id) && id > 0), '无效的缩略图编号')
      const marks = p.ids.map(() => '?').join(',')
      const rows = db.all('SELECT id,thumbnail FROM art WHERE id IN (' + marks + ') AND length(thumbnail) BETWEEN 1 AND 270000', ...p.ids)
      return Object.fromEntries(rows.map(row => [row.id, imgData({type:'image/jpeg',bytes:row.thumbnail})]))
    }
    case 'image': {
      const t = p.thumb ? db.one('SELECT thumbnail FROM art WHERE id=?', id)?.thumbnail : null
      return imgData(t ? { type: 'image/jpeg', bytes: t } : db.art(id))
    }
    case 'artBatch':
      return artBatch(fish, p)
    case 'saveCategory':
    case 'removeCategory':
      check(!semantic.job.active, '请先停止语义任务')
      return p.op === 'saveCategory' ? saveCategory(db,p) : removeCategory(db,p)
    case 'savePack':
    case 'clearPackSemantics':
    case 'removePack':
    case 'moveArt':
      check(!semantic.job.active, '请先停止语义任务')
      if (p.op === 'savePack') return savePack(db,p)
      if (p.op === 'moveArt') return moveArt(db,p)
      if (p.op === 'clearPackSemantics') return clearPackSemantics(db,p)
      return removePack(db,p)
    case 'importArt':
    case 'addArt': {
      const result = importArt(db, Buffer.from(p.bytes, 'base64'), p)
      const added = result.status === 'added'
      if (added) {
        const id = result.id
        if (typeof p.thumb === 'string' && p.thumb.length < 180000) {
          const thumb = Buffer.from(p.thumb, 'base64')
          if (mediaType(thumb) === 'image/jpeg') db.run('UPDATE art SET thumbnail=? WHERE id=?', thumb, id)
        }
        semantic.edited(id)
      }
      return p.op === 'importArt' ? result : added
    }
    case 'editArt': {
      if (p.category) check(categories(db).some(x=>x.name===p.category), '分类已变更，请刷新后再试')
      const updated = db.editArt(
        p,
        p.modelLabel ? (semantic.config.visionKind === 'api' ? '图像 API' : 'DSH 视觉模型') : '手动', true,
      )
      if (updated && p.liveEdit) {
        const info = db.one('SELECT revision,changeOrder,semanticSource,score,auto,vectorDeferred FROM art WHERE id=?', id)
        info.auto = autoNames(db).get(info.auto) || ''
        return info
      }
      return updated
    }
    case 'removeArt':
      return db.removeArt(id)
    case 'tag':
      return semantic.label(id, p.feedback, signal)
    case 'vectorOne': {
      check(!semantic.job.active, '已有批次运行中')
      if (semantic.config.provider === 'off') return { vectorized: false }
      if (p.revision != null) {
        const row = db.one(`SELECT revision,${artHasMeaning} AS labeled FROM art WHERE id=?`, id)
        check(row && row.revision === +p.revision, '表情已更新，请重新打开后再试')
        check(row.labeled, '请先填写名称、标签、描述或图中文字')
      } else db.run("UPDATE art SET signature='',vector=NULL,score=0 WHERE id=?", id)
      const job = { done: 0, vectors: 0, skipped: 0 }
      await semantic.classify(job, signal, false, '', new Set([id]))
      return { vectorized: job.vectors > 0 }
    }
    case 'rebuildArt': {
      check(!semantic.job.active, '已有批次运行中')
      const k = await semantic.label(id, p.feedback, signal)
      const updated = db.editArt(
        { ...p, ...k, id },
        semantic.config.visionKind === 'api' ? '图像 API' : 'DSH 视觉模型',
      )
      check(updated, '表情已更新，请重新打开后重试')
      let vectorized = false
      if (semantic.config.provider !== 'off') {
        db.run("UPDATE art SET signature='',vector=NULL,score=0 WHERE id=?", id)
        const job = { done: 0, vectors: 0, skipped: 0 }
        await semantic.classify(job, signal, false, '', new Set([id]))
        vectorized = job.vectors > 0
      }
      return { frames: k.frames, vectorized }
    }
    case 'semantic':
      return semantic.status()
    case 'saveSemantic':
      return semantic.save(p.config)
    case 'vectorTest': {
      const [sample] = await semantic.vectors.embed(semantic.config, ['中文表情语义测试'], signal)
      return { dimension: sample.length }
    }
    case 'semanticStart':
      return semantic.start(p)
    case 'semanticStop':
      semantic.stop()
      return true
    case 'semanticSearch':
      return semantic.search(p.q, signal)
    case 'agentExport':
      return semantic.export(p.scope, p.pack)
    case 'agentImport':
      return semantic.import(p.batch, p.results, p.classify)
    case 'favorites': {
      const rows = await bridge.action('fetch_custom_face', { count: 24, return_type: 'url' })
      check(Array.isArray(rows), '协议端没有返回收藏表情列表')
      let added = 0, failed = 0, first
      const batch = rows.slice(0, 24)
      for (const row of batch) {
        signal.throwIfAborted()
        try {
          const b = await qqBytes({ url: typeof row === 'string' ? row : row.url }, signal)
          if (db.addArt(b, clean(row.desc, 24) || 'QQ 收藏', '', '收藏', true)) {
            added++
            semantic.edited(db.one('SELECT last_insert_rowid() id').id)
          }
        } catch (error) {
          signal.throwIfAborted()
          failed++
          first ??= error
        }
      }
      if (failed) {
        const report = failed === batch.length ? reportFailure : reportFallback
        report(db, '表情', 'QQ 收藏导入有 ' + failed + ' 项失败', first, signal)
      }
      return { added, total: rows.length }
    }
    case 'biliQrStart':
      return roam.startBiliQr(p.attempt)
    case 'biliQrPoll':
      return roam.pollBiliQr(p.attempt)
    case 'biliQrCancel':
      return roam.endBiliQr(p.attempt)
    case 'douyinQrStart':
      return roam.startDouyinQr(p.attempt)
    case 'douyinQrPoll':
      return roam.pollDouyinQr(p.attempt)
    case 'douyinQrCancel':
      return roam.endDouyinQr(p.attempt)
    case 'openBiliReply':
      return openBiliReply(roam, db, id, signal)
    case 'roamLogout':
      return roam.logout(p.site)
    case 'login':
      return roam.login(p.site)
    case 'stop':
      check(Object.hasOwn(sites, p.site), '平台无效')
      return roam.stop(p.site)
    case 'watch': {
      const link = p.url ? identify(p.url) : null
      check(!p.url || link, '无法识别视频链接')
      return roam.watch({
        site: p.site,
        ...link,
        signal,
        current: !!p.current,
        force: p.force === true,
        advance: !!p.advance,
        query: clean(p.query, 60),
      })
    }
    case 'preview': {
      const x = roam.preview
      if (x?.id !== id) return []
      return [x.sheet, x.crop].filter(Boolean).map((s) => 'data:image/jpeg;base64,' + s)
    }
    case 'videoTools':
      return fish.videoKit.action(p)
    case 'watched': {
      if (p.site == null) return db.all('SELECT * FROM watches ORDER BY id DESC LIMIT 100')
      check(p.site === 'bili' || p.site === 'douyin', '平台无效')
      const size = 5
      const count = db.one('SELECT count(*) n FROM watches WHERE site=?', p.site).n
      const pages = Math.max(1, Math.ceil(count / size))
      const page = Math.min(pages, Math.max(1, Math.trunc(Number(p.page)) || 1))
      const items = db.all('SELECT * FROM watches WHERE site=? ORDER BY id DESC LIMIT ? OFFSET ?', p.site, size, (page - 1) * size)
      return { items, page, pages, count }
    }
    case 'clearDouyinCommentPause':
      check(roam.busy !== 'douyin', '请等本轮观看结束再核对')
      return clearDouyinPause(db)
    case 'biliComments':
      return commentPage(db,p)
    case 'forgetWatch':
      if (roam.preview?.id === id) roam.preview = null
      return db.run('DELETE FROM watches WHERE id=?', id).changes
    default:
      throw Error('未知操作')
  }
}
const PANEL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'panel')
const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
}

function isLocalOwner(req, peer) {
  return (
    peer?.principal?.kind === 'owner' &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
  )
}

function serveSpeechAsset(res, relPath) {
  const full = join(PANEL_DIR, relPath)
  if (!existsSync(full)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Not found')
    return
  }
  const ext = extname(full).toLowerCase()
  const data = readFileSync(full)
  res.writeHead(200, {
    'Content-Type': STATIC_MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.ttf' ? 'public, max-age=86400' : 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
  })
  res.end(data)
}

function respond(res, status, obj) {
  if (res.writableEnded || res.destroyed) return
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(JSON.stringify(obj))
}
export function apply(ctx) {
  const home = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'qq-fish')
  ctx.effect(() => {
    const db = new Store(home),
      fish = new Fish(ctx, db),
      lifetime = new AbortController()
    const cleanupShares = () => pruneShares(db).catch(e => { reportFailure(db, '视频', '清理分享缓存失败', e, lifetime.signal) })
    cleanupShares()
    const shareTimer = setInterval(cleanupShares, 3600000)
    shareTimer.unref()
    try {
      installFanart(db)
    } catch (err) {
      reportFailure(db, '表情', '内置表情包导入失败，下次启动重试', err)
    }
    fish.drawing.installDefault()
    const offGuard=installWorkGuard(ctx,fish.work,db)
    fish.videoKit = new VideoKit(home, db)
    const prefixOrder =
      typeof ctx.systemPrompt?.getSectionOrder === 'function'
        ? ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') + 1
        : 1
    const suffixOrder =
      typeof ctx.systemPrompt?.getSectionOrder === 'function'
        ? ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX') + 1
        : 10201
    const offPersona = ctx.systemPrompt?.section?.({
      name: PERSONA_SECTION,
      order: prefixOrder,
      text: (context) => mainPersonaText(db.config, context),
      interpolate: false,
    })
    const offPersonaSuffix = ctx.systemPrompt?.section?.({
      name: PERSONA_SUFFIX_SECTION,
      order: suffixOrder,
      text: (context) => mainPersonaSuffix(db.config, context),
      interpolate: false,
    })
    const off = ctx.webServer.register({
      kind: 'exact',
      path: '/qq-fish/api',
      auth: 'required',
      handler: async (req, res, peer) => {
        if (
          peer?.principal?.kind !== 'owner' ||
          !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
        )
          return respond(res, 403, { error: '仅限本机 DSH' })
        if (
          req.method !== 'POST' ||
          req.headers['x-qq-fish'] !== '1' ||
          !/^application\/json\b/i.test(req.headers['content-type'] || '')
        )
          return respond(res, 400, { error: '请求格式不符' })
        let operation = '面板'
        const cancel = new AbortController()
        res.once('close', () => cancel.abort())
        try {
          let size = 0
          const chunks = []
          for await (const b of req) {
            size += b.length
            check(size <= 18 * 1024 * 1024, '请求过大')
            chunks.push(b)
          }
          const obj = JSON.parse(Buffer.concat(chunks).toString())
          if (typeof obj?.op === 'string' && /^[a-zA-Z]{1,48}$/.test(obj.op)) operation += ' · ' + obj.op
          const value = await handle(fish, obj, AbortSignal.any([lifetime.signal, cancel.signal]))
          respond(res, 200, { ok: true, value: value ?? true })
        } catch (e) {
          const message =
            e instanceof SyntaxError || e instanceof TypeError
              ? '请求格式错误'
              : e.code?.startsWith?.('ERR_SQLITE')
                ? '数据保存失败，请检查是否重复'
                : clean(e.message, 180)
          if (!cancel.signal.aborted && !lifetime.signal.aborted && !cancelled(e) && db.db.isOpen) {
            try { recordError(db, operation, message, Date.now(), e) } catch { /* Keep the original response on storage failure. */ }
          }
          respond(res, 400, { error: message })
        }
      },
    })
    const offSpeechApi = ctx.webServer.register({
      kind: 'exact',
      path: '/qq-fish/speech/api',
      auth: 'required',
      handler: async (req, res, peer) => {
        if (!isLocalOwner(req, peer)) return respond(res, 403, { ok: false, message: '仅限本机 DSH' })
        if (
          req.method !== 'POST' ||
          req.headers['x-qq-fish'] !== '1' ||
          !/^application\/json\b/i.test(req.headers['content-type'] || '')
        ) {
          return respond(res, 400, { ok: false, message: '请求格式不符' })
        }
        try {
          let size = 0
          const chunks = []
          for await (const b of req) {
            size += b.length
            check(size <= 4 * 1024 * 1024, '请求过大')
            chunks.push(b)
          }
          const payload = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
          const result = await fish.speech.handleApi(
            payload.method || 'GET',
            payload.path || '',
            payload.query || {},
            payload.body || {},
          )
          const status = result.status || 200
          // 4xx is normally field validation, a stale selection or an edit conflict.
          if (!res.destroyed && (status >= 500 || (status < 400 && result.body?.ok === false))) {
            const step = payload.path === 'embedding/test' ? '向量测试' : '课堂操作'
            reportFailure(db, '课堂面板', step + '失败', undefined, lifetime.signal)
          }
          respond(res, status, result.body || { ok: true })
        } catch (err) {
          if (!res.destroyed) reportFailure(db, '课堂面板', '处理课堂请求失败', err, lifetime.signal)
          respond(res, 400, { ok: false, message: clean(err?.message || err, 180) || '请求失败' })
        }
      },
    })
    const offSpeechAssets = [
      ['/qq-fish/speech/panel', 'index.html'],
      ['/qq-fish/speech/panel/', 'index.html'],
      ['/qq-fish/speech/panel/index.html', 'index.html'],
      ['/qq-fish/speech/panel/bridge.js', 'bridge.js'],
      ['/qq-fish/speech/panel/style.css', 'style.css'],
      ['/qq-fish/speech/panel/font/hanyixiawucha.ttf', join('font', 'hanyixiawucha.ttf')],
      ['/qq-fish/speech/panel/app.v5402.js', 'app.v5402.js'],
      ['/qq-fish/speech/panel/negative-examples.js', join('..', 'lib', 'speech', 'negative-examples.js')],
    ].map(([routePath, relFile]) =>
      ctx.webServer.register({
        kind: 'exact',
        path: routePath,
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!isLocalOwner(req, peer)) {
            res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
            res.end('Forbidden')
            return
          }
          serveSpeechAsset(res, relFile)
        },
      }),
    )
    const started = Date.now()
    db.set('runtime', { version, pid: process.pid, started, reloadProbe: 1 })
    const stopMonitor = monitorReload(fish, started)
    return async () => {
      for (const unreg of offSpeechAssets) unreg?.()
      offSpeechApi?.()
      offGuard()
      offPersonaSuffix?.()
      offPersona?.()
      off()
      stopMonitor()
      clearInterval(shareTimer)
      lifetime.abort()
      await Promise.all([fish.close(), fish.videoKit.close(), voiceKit(db).close()])
      db.close()
    }
  }, 'qq-fish: runtime')
}
