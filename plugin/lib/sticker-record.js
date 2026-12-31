import { splitStickerTags } from './catalog.js'

const columns = 'id,hash,revision,name,caption,tags,visible_text,category'
const describe = r => '#' + r.id + '「' + r.name + '」' + r.caption +
  ' 标签 ' + r.tags + (r.visible_text ? ' 配字 ' + r.visible_text : '') + (r.category ? ' 分类 ' + r.category : '')

export function stickerRecord(db, inspected, key, value, choices) {
  const read = id => db.one('SELECT ' + columns + ' FROM art WHERE enabled=1 AND id=?', id)
  if (key === 'inspectSticker') {
    const q = value.trim()
    const rows = /^#?\d+$/.test(q) ? [read(Number(q.replace('#','')))].filter(Boolean) :
      db.all("SELECT " + columns + " FROM art WHERE enabled=1 AND instr(lower(name||' '||caption||' '||tags||' '||visible_text||' '||category),lower(?))>0 ORDER BY changeOrder DESC LIMIT 10", q)
    for (const r of rows) inspected.set(r.id, r)
    return rows.map(describe).join('\n') || '未找到匹配的登记，可换关键词或库存编号核对。'
  }
  const { id, caption, name, tags } = value
  const before = inspected.get(id)
  if (!before) throw Error('请先调用 inspect_sticker 核对这张表情')
  const row = read(id)
  if (!row || row.hash !== before.hash || row.revision !== before.revision)
    throw Error('登记已变化，请重新核对')
  if (tags !== undefined && (!splitStickerTags(tags).length || splitStickerTags(tags,6).length > 5))
    throw Error('请提供一到五个有效标签')
  if (!db.editArt({ id, revision: before.revision, caption, name: name ?? row.name, tags: tags ?? row.tags }, '手动', false))
    throw Error('未更新，请重新核对')
  const saved = read(id)
  inspected.delete(id)
  for (const r of choices) if (r.id === id) Object.assign(r, {name:saved.name,caption:saved.caption,tags:saved.tags})
  db.log('表情', '主人私聊纠正登记 #' + id)
  return '已更新 ' + describe(saved)
}
