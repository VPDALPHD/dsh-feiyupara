import { createHash } from 'node:crypto'

// Reuse the stored observation, never an old comment, send or interaction.
// Do not cache identifiers inferred from a title, redirect or feed position.
export function initWatchCache(db) {
  db.db.exec(`CREATE TABLE IF NOT EXISTS fish_watch_keys(
    watch INTEGER PRIMARY KEY, material TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS fish_watch_material ON fish_watch_keys(material);
    CREATE TRIGGER IF NOT EXISTS fish_watch_trim AFTER DELETE ON watches
      BEGIN DELETE FROM fish_watch_keys WHERE watch=old.id; END;`)
}

export function materialKey({ site, link, meta, data, mode, config, vision, selection }) {
  if (!data.sheet || !data.times?.length) return
  const match =
    site === 'bili'
      ? /^https:\/\/www\.bilibili\.com\/video\/(BV[a-zA-Z0-9]{10}|av\d{1,16})(?:\?p=(\d+))?$/.exec(link)
      : /^https:\/\/www\.douyin\.com\/video\/(\d{12,22})$/.exec(link)
  if (!match) return
  const stamp = [
    1,
    site,
    match[1],
    Number(match[2] || 1),
    mode,
    meta.title,
    meta.author,
    meta.desc,
    meta.duration,
    data.info,
    data.subtitle,
    data.times,
    data.cropTimes,
    data.local,
    selection?.provider,
    selection?.model,
    config.model,
    config.effort,
    config.images,
    config.videoVision,
    config.videoVision ? [vision?.visionKind, vision?.vision, vision?.imageBase, vision?.imageModel] : null,
    mode === 'digest' ? null : [config.name, config.persona],
  ]
  // Compare the actual visual input including zoom, not a rotating stream URL or access token.
  const hash = createHash('sha256').update(JSON.stringify(stamp))
  hash
    .update('\0')
    .update(data.sheet)
    .update('\0')
    .update(data.crop || '')
  return hash.digest('hex')
}
export function watchHit(db, key) {
  if (!key) return
  return db.one(
    `SELECT w.* FROM fish_watch_keys k JOIN watches w ON w.id=k.watch
    WHERE k.material=? AND w.ts>? AND w.summary<>'' ORDER BY w.id DESC LIMIT 1`,
    key,
    Date.now() - 21 * 86400_000,
  )
}
export function rememberWatch(db, key, id) {
  if (!key) return
  try {
    db.run('INSERT OR REPLACE INTO fish_watch_keys(watch,material) VALUES(?,?)', id, key)
  } catch {
    db.log('漫游', '本次视频记录已保留，未建立复用索引')
  }
}
