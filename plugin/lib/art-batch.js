import { categories } from './art-categories.js'
import { clearArtSemantics, removeArtFiles } from './art-packs.js'
import { check } from './config.js'
import { transaction } from './ledger.js'

export function artBatch({ db, semantic }, { action, items, from = '', target, confirm }) {
  check(!semantic.job.active, '请先停止当前语义任务')
  check(confirm === true && Array.isArray(items) && items.length, '请确认所选表情')
  const byId = new Map(items.map(item => [item?.id, item]))
  check(byId.size === items.length && items.every(x => Number.isSafeInteger(x?.id) && x.id > 0), '选择的表情编号无效')
  const ids = JSON.stringify([...byId.keys()])
  const files = []
  const result = transaction(db, () => {
    const rows = db.all(`SELECT id,hash,type,revision,
      (SELECT json_group_array(DISTINCT pack) FROM art_sources WHERE hash=a.hash) packs
      FROM art a WHERE id IN (SELECT value FROM json_each(?))`, ids)
    const stale = '所选表情或来源已变化，请刷新后重新选择'
    check(rows.length === items.length, stale)
    for (const row of rows) {
      const item = byId.get(row.id), packs = JSON.parse(row.packs)
      check(item.revision === row.revision && Array.isArray(item.packList) &&
        item.packList.length === packs.length && packs.every(p => item.packList.includes(p)), stale)
      if (from) check(packs.includes(from), stale)
    }
    switch (action) {
      case 'clear':
        return { count: clearArtSemantics(db, ids) }
      case 'rebuild':
        check(semantic.config.provider !== 'off', '请先在「语义与向量」中启用向量模型')
        return { count: rows.length }
      case 'pack': {
        check(typeof from === 'string' && typeof target === 'string' && target && target !== from &&
          db.one('SELECT 1 FROM art_packs WHERE pack=?', target), '请选择有效的目标来源')
        // A filtered move changes just that membership. In the all-sources view the user confirms consolidation.
        const changed = db.all(`UPDATE art_sources SET pack=? WHERE pack<>? AND (?='' OR pack=?)
          AND hash IN (SELECT hash FROM art WHERE id IN (SELECT value FROM json_each(?))) RETURNING hash`,
          target, target, from, from, ids)
        return { count: new Set(changed.map(x => x.hash)).size }
      }
      case 'category': {
        check(target === '' || categories(db).some(x => x.name === target), '分类已变化，请重新选择')
        const count = db.run(`UPDATE art SET category=?,noCategory=?,auto='',score=0,revision=revision+1,
          signature='',vector=NULL,vectorDeferred=1 WHERE category<>? AND id IN (SELECT value FROM json_each(?))`,
          target, +!target, target, ids).changes
        return { count }
      }
      case 'delete':
        for (const row of rows) files.push(db.file(row))
        db.run('DELETE FROM art_sources WHERE hash IN (SELECT hash FROM art WHERE id IN (SELECT value FROM json_each(?)))', ids)
        db.run('DELETE FROM art WHERE id IN (SELECT value FROM json_each(?))', ids)
        return { count: rows.length }
      default:
        throw Error('未知的表情批量操作')
    }
  })
  if (action === 'rebuild') {
    semantic.start({ mode: 'both', scope: 'all', force: true }, new Set(byId.keys()))
  }
  if (action === 'clear' || action === 'delete') {
    for (const id of byId.keys()) semantic.queued?.delete(id)
  }
  return { ...result, failed: removeArtFiles(db, files) }
}
