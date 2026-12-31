import { readFileSync, existsSync, unlinkSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { transaction } from './ledger.js'
import { autoNames } from './art-categories.js'
import { check } from './config.js'

const pack = 'DeepSeek 二创表情包'
const installed = 'builtInDeepSeekFanartV1'
const assets = new URL('../assets/deepseek-fanart/', import.meta.url)
const types = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' }

// The marker belongs to the library, so removing a sticker or its entire source is permanent.
export function installFanart(db) {
  if (db.get(installed, false)) return 0
  const items = JSON.parse(readFileSync(new URL('manifest.json', assets), 'utf8'))
  check(items.length === 155 && new Set(items.map(x => x.hash)).size === 155, '内置清单不完整')
  const created = []
  try {
    return transaction(db, () => {
      if (db.get(installed, false)) return 0
      const names = autoNames(db)
      let added = 0
      for (const item of items) {
        const { hash, file, name, tags, caption, visible_text, auto, category, vhash, thumbnail } = item
        check(/^[a-f0-9]{64}\.(jpg|png|gif|webp)$/.test(file) && file.startsWith(hash + '.'), '内置图片路径无效')
        if (db.one('SELECT 1 FROM art WHERE hash=?', hash)) continue
        const bytes = readFileSync(new URL(file, assets))
        check(createHash('sha256').update(bytes).digest('hex') === hash, '内置图片校验失败')
        const path = db.file({hash, type: types[file.split('.')[1]]})
        if (!existsSync(path)) created.push(path)
        check(db.addArt(bytes, name, tags, pack, true), '内置图片写入失败')
        const manual = names.get(category) || ''
        db.run(`UPDATE art SET caption=?,visible_text=?,auto=?,category=?,noCategory=?,vhash=?,
          thumbnail=?,semanticSource='内置',vectorDeferred=1 WHERE hash=?`,
          caption, visible_text, manual ? '' : auto, manual, +!manual, vhash,
          Buffer.from(thumbnail, 'base64'), hash)
        added++
      }
      db.set(installed, true)
      return added
    })
  } catch (error) {
    for (const path of created) {
      try { unlinkSync(path) } catch {}
    }
    throw error
  }
}
