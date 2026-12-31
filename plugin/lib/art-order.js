export function initArtOrder(db) {
  if (!db.all('PRAGMA table_info(art)').some(x => x.name === 'changeOrder')) {
    db.db.exec('ALTER TABLE art ADD COLUMN changeOrder INTEGER NOT NULL DEFAULT 0')
  }
  // Use a monotonic sequence even when several images arrive in the same millisecond.
  db.db.exec(`
    CREATE INDEX IF NOT EXISTS art_recent ON art(changeOrder DESC,id DESC);
    CREATE TRIGGER IF NOT EXISTS art_recent_added AFTER INSERT ON art BEGIN
      UPDATE art SET changeOrder=(SELECT max(changeOrder)+1 FROM art) WHERE id=new.id;
    END;
    CREATE TRIGGER IF NOT EXISTS art_recent_edit AFTER UPDATE OF revision ON art
    WHEN new.revision<>old.revision BEGIN
      UPDATE art SET changeOrder=(SELECT max(changeOrder)+1 FROM art) WHERE id=new.id;
    END;
    CREATE TRIGGER IF NOT EXISTS art_recent_move AFTER UPDATE OF pack ON art_sources
    WHEN new.pack<>old.pack AND EXISTS(SELECT 1 FROM art_packs WHERE pack=old.pack) BEGIN
      UPDATE art SET changeOrder=(SELECT max(changeOrder)+1 FROM art) WHERE hash=new.hash;
    END;
    CREATE TRIGGER IF NOT EXISTS art_recent_link AFTER INSERT ON art_sources
    WHEN EXISTS(SELECT 1 FROM art_sources WHERE hash=new.hash AND pack<>new.pack) BEGIN
      UPDATE art SET changeOrder=(SELECT max(changeOrder)+1 FROM art) WHERE hash=new.hash;
    END;
  `)
}
