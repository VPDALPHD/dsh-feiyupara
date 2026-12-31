/** SQLite storage and SM-2 review scheduling for speech cards and the human disguise guide.
 *
 * 100% schema-compatible with AstrBot's lessons.db using Node.js 24 built-in node:sqlite.
 */

import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Experience, journalDay } from './clock.js'
import { cosine } from './embedding.js'
import { cardExamples } from './negative-examples.js'
import { BUNDLED_CARDS } from './bundled-cards.js'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS review_progress (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    slot TEXT NOT NULL, until_at REAL NOT NULL, last_id INTEGER
);
CREATE TABLE IF NOT EXISTS guide_evidence (
    entry_id INTEGER NOT NULL, slot TEXT NOT NULL, observed_at REAL NOT NULL,
    action TEXT NOT NULL, prior_text TEXT, related_id INTEGER,
    PRIMARY KEY(entry_id, slot)
);
CREATE TABLE IF NOT EXISTS activity_minutes (
    minute INTEGER PRIMARY KEY, at REAL NOT NULL, day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS activity_day ON activity_minutes(day);
CREATE TABLE IF NOT EXISTS cards (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    scene            TEXT    NOT NULL DEFAULT '',
    bad              TEXT    NOT NULL DEFAULT '',
    good             TEXT    NOT NULL DEFAULT '',
    principle        TEXT    NOT NULL DEFAULT '',
    tags             TEXT    NOT NULL DEFAULT '[]',
    confidence       REAL    NOT NULL DEFAULT 0.6,
    source           TEXT    NOT NULL DEFAULT 'text',
    weight           REAL    NOT NULL DEFAULT 1.5,
    status           TEXT    NOT NULL DEFAULT 'active',
    created_at       REAL    NOT NULL,
    learned_at       REAL    NOT NULL DEFAULT 0,
    updated_at       REAL    NOT NULL,
    last_used_at     REAL    NOT NULL DEFAULT 0,
    decay_settled_at REAL    NOT NULL DEFAULT 0,
    use_count        INTEGER NOT NULL DEFAULT 0,
    review_reps      INTEGER NOT NULL DEFAULT 0,
    review_ef        REAL    NOT NULL DEFAULT 2.5,
    review_interval  REAL    NOT NULL DEFAULT 0,
    next_review_at   REAL    NOT NULL DEFAULT 0,
    feedback_up      INTEGER NOT NULL DEFAULT 0,
    feedback_down    INTEGER NOT NULL DEFAULT 0,
    superseded_by    INTEGER NOT NULL DEFAULT 0,
    card_fp          TEXT    NOT NULL DEFAULT '',
    raw_text         TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_cards_status ON cards(status);
CREATE INDEX IF NOT EXISTS idx_cards_fp ON cards(card_fp);
CREATE TABLE IF NOT EXISTS card_vectors (
    card_id          INTEGER NOT NULL,
    model            TEXT    NOT NULL DEFAULT '',
    dim              INTEGER NOT NULL DEFAULT 0,
    vec              TEXT    NOT NULL DEFAULT '[]',
    updated_at       REAL    NOT NULL DEFAULT 0,
    PRIMARY KEY (card_id, model)
);
CREATE INDEX IF NOT EXISTS idx_card_vectors_model ON card_vectors(model);
CREATE TABLE IF NOT EXISTS guide (
    id               INTEGER PRIMARY KEY CHECK (id = 1),
    content          TEXT    NOT NULL DEFAULT '',
    updated_at       REAL    NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS journal_pages (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    day              TEXT    NOT NULL,
    content          TEXT    NOT NULL DEFAULT '',
    source           TEXT    NOT NULL DEFAULT 'auto',
    use_count        INTEGER NOT NULL DEFAULT 0,
    last_used_at     REAL    NOT NULL DEFAULT 0,
    recall_count     INTEGER NOT NULL DEFAULT 0,
    created_at       REAL    NOT NULL,
    updated_at       REAL    NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_journal_day ON journal_pages(day);
CREATE TABLE IF NOT EXISTS journal_interaction_labels (
    text             TEXT PRIMARY KEY,
    is_interaction   INTEGER NOT NULL CHECK (is_interaction IN (0, 1))
);
CREATE TABLE IF NOT EXISTS journal_vectors (
    page_id          INTEGER PRIMARY KEY,
    model            TEXT    NOT NULL DEFAULT '',
    dim              INTEGER NOT NULL DEFAULT 0,
    vec              TEXT    NOT NULL DEFAULT '[]',
    updated_at       REAL    NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_journal_vectors_model ON journal_vectors(model);
CREATE TABLE IF NOT EXISTS journal_items (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    page_id          INTEGER NOT NULL,
    day              TEXT    NOT NULL DEFAULT '',
    kind             TEXT    NOT NULL DEFAULT 'item',
    seq              INTEGER NOT NULL DEFAULT 0,
    text             TEXT    NOT NULL DEFAULT '',
    tag              TEXT    NOT NULL DEFAULT '',
    created_at       REAL    NOT NULL,
    updated_at       REAL    NOT NULL,
    hit_count        INTEGER NOT NULL DEFAULT 0,
    last_hit_at      REAL    NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_journal_items_page ON journal_items(page_id, seq);
CREATE INDEX IF NOT EXISTS idx_journal_items_day ON journal_items(day, kind, seq);
`

const MIN_EF = 1.3
const MAX_INTERVAL_DAYS = 120.0
const PUNCT = new Set([...'，。！？、；：“”‘’（）《》…—,.!?;:"\'()[]{}<>~· '])
const EDITABLE = ['scene', 'bad', 'good', 'principle', 'tags', 'weight', 'status']

export function normKey(text) {
  let out = ''
  for (const ch of String(text || '')) {
    if (!PUNCT.has(ch)) out += ch
  }
  return out.trim()
}

export function renderItemsSnapshot(items) {
  const out = []
  let n = 0
  for (const item of items || []) {
    const kind = String(item?.kind || 'item')
    const text = String(item?.text || '').trim()
    if (!text) continue
    if (kind === 'struck') {
      n += 1
      out.push(`${n}. [strike]${text}[/strike]`)
    } else if (kind === 'note') {
      out.push(text)
    } else {
      n += 1
      out.push(`${n}. ${text}`)
    }
  }
  return out.join('\n')
}

export function cardEmbeddingText(scene, good, principle, bad = '') {
  const joined = [scene, good, principle]
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join(' ')
  return joined || String(bad || '').trim()
}

// Keep the on-disk prefix index. A full sentence, a list of phrases and
// examples sharing their first 60 characters must not overwrite each other.
function exampleSignature(card) {
  return JSON.stringify(cardExamples(card).map(part => normKey(part) || part))
}

export function cardFp(scene, bad, good) {
  return [normKey(scene).slice(0, 40), normKey(bad).slice(0, 60), normKey(good).slice(0, 60)]
    .join('|')
    .slice(0, 200)
}

function nowSec() {
  return Date.now() / 1000
}

function toCard(row) {
  let tags = []
  try {
    const parsed = JSON.parse(row.tags || '[]')
    if (Array.isArray(parsed)) tags = parsed.map((t) => String(t)).filter((t) => t.trim())
  } catch {}
  return {
    id: Number(row.id),
    scene: String(row.scene || ''),
    bad: String(row.bad || ''),
    good: String(row.good || ''),
    principle: String(row.principle || ''),
    tags,
    confidence: Number(row.confidence || 0),
    source: String(row.source || ''),
    weight: Number(row.weight || 0),
    status: String(row.status || 'active'),
    created_at: Number(row.created_at || 0),
    learned_at: Number(row.learned_at || row.created_at || 0),
    updated_at: Number(row.updated_at || 0),
    last_used_at: Number(row.last_used_at || 0),
    use_count: Number(row.use_count || 0),
    return_count: Number(row.return_count || 0),
    review_reps: Number(row.review_reps || 0),
    review_ef: Number(row.review_ef || 2.5),
    review_interval: Number(row.review_interval || 0),
    next_review_at: Number(row.next_review_at || 0),
    feedback_up: Number(row.feedback_up || 0),
    feedback_down: Number(row.feedback_down || 0),
    superseded_by: Number(row.superseded_by || 0),
    raw_text: String(row.raw_text || ''),
  }
}

export class CardStore {
  constructor(dbPath, { dayCut = 4, returnHistory } = {}) {
    this.dbPath = dbPath
    this.onGuideChange = null
    this._experience = null
    mkdirSync(dirname(dbPath), { recursive: true })
    this.db = new DatabaseSync(dbPath)
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;')
    this.db.exec(SCHEMA)
    this._migrateColumns(returnHistory)
    this._archiveLegacy()
    this._journalMigrateFromGuide(dayCut)
    this._repairMismatchedModelDims()
    this._seedBundledCards()
  }

  _tx(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const res = fn()
      this.db.exec('COMMIT')
      return res
    } catch (err) {
      try {
        this.db.exec('ROLLBACK')
      } catch {}
      throw err
    }
  }

  recordReturn(ids) {
    const keys = [...new Set(ids)]
    if (!keys.length) return
    this.db.prepare('UPDATE cards SET return_count=return_count+1 WHERE id IN (' + keys.map(() => '?').join(',') + ')').run(...keys)
  }

  _migrateColumns(returnHistory) {
    this._tx(() => {
      const cardCols = new Set(this.db.prepare('PRAGMA table_info(cards)').all().map((r) => r.name))
      if (!cardCols.has('return_count')) {
        this.db.exec('ALTER TABLE cards ADD COLUMN return_count INTEGER NOT NULL DEFAULT 0')
        for (const ids of returnHistory?.() || []) this.recordReturn(ids)
      }
      if (!cardCols.has('learned_at')) {
        this.db.exec('ALTER TABLE cards ADD COLUMN learned_at REAL NOT NULL DEFAULT 0')
      }
      if (!cardCols.has('decay_settled_at')) {
        this.db.exec('ALTER TABLE cards ADD COLUMN decay_settled_at REAL NOT NULL DEFAULT 0')
        this.db.prepare('UPDATE cards SET decay_settled_at=?').run(nowSec())
      }
      const itemCols = new Set(this.db.prepare('PRAGMA table_info(journal_items)').all().map((r) => r.name))
      if (itemCols.size && !itemCols.has('tag')) {
        this.db.exec("ALTER TABLE journal_items ADD COLUMN tag TEXT NOT NULL DEFAULT ''")
      }
      const vecCols = this.db.prepare('PRAGMA table_info(card_vectors)').all()
      const modelCol = vecCols.find((r) => r.name === 'model')
      if (modelCol && Number(modelCol.pk || 0) === 0) {
        this.db.exec(`
          CREATE TABLE card_vectors_v2 (
            card_id    INTEGER NOT NULL,
            model      TEXT    NOT NULL DEFAULT '',
            dim        INTEGER NOT NULL DEFAULT 0,
            vec        TEXT    NOT NULL DEFAULT '[]',
            updated_at REAL    NOT NULL DEFAULT 0,
            PRIMARY KEY (card_id, model)
          );
          INSERT OR IGNORE INTO card_vectors_v2 (card_id, model, dim, vec, updated_at)
          SELECT card_id, model, dim, vec, updated_at FROM card_vectors;
          DROP TABLE card_vectors;
          ALTER TABLE card_vectors_v2 RENAME TO card_vectors;
          CREATE INDEX IF NOT EXISTS idx_card_vectors_model ON card_vectors(model);
        `)
      }
    })
  }

  _seedBundledCards() {
    this._tx(() => {
      const db = this.db
      db.exec('CREATE TABLE IF NOT EXISTS guide_state (key TEXT PRIMARY KEY, value INTEGER NOT NULL)')
      const lookup = db.prepare('SELECT value FROM guide_state WHERE key=?')
      const mark = db.prepare('INSERT OR REPLACE INTO guide_state (key, value) VALUES (?, ?)')
      const byId = db.prepare('SELECT id, source, scene, bad, good FROM cards WHERE id=?')
      const now = nowSec()
      // Move displaced rows above the high-water mark, never reuse an old card's identity.
      const move = (from, to) => {
        db.prepare('UPDATE cards SET id=? WHERE id=?').run(to, from)
        db.prepare('UPDATE cards SET superseded_by=? WHERE superseded_by=?').run(to, from)
        db.prepare('UPDATE card_vectors SET card_id=? WHERE card_id=?').run(to, from)
        db.prepare("UPDATE guide_state SET value=? WHERE key GLOB 'bundled_card:*' AND value=?").run(to, from)
        db.prepare("UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name='cards'").run(to)
      }
      for (const rule of BUNDLED_CARDS) {
        const key = 'bundled_card:' + rule.key
        const saved = lookup.get(key)
        if (saved && Number(saved.value) === rule.id) continue
        const matches = row => normKey(row.scene) === normKey(rule.scene) &&
          (exampleSignature(row) === exampleSignature(rule) ||
           (rule.previousBad && row.good === rule.good && row.bad === rule.previousBad))
        const card = saved ? byId.get(saved.value) :
          db.prepare('SELECT id, source, scene, bad, good FROM cards ORDER BY id').all().find(matches)
        // Respect a previous deletion, and preserve edits on existing installations.
        if (saved && !card) continue
        if (card?.id !== rule.id && byId.get(rule.id)) {
          const next = db.prepare(`SELECT 1 + max(
            (SELECT max(id) FROM cards),
            coalesce((SELECT seq FROM sqlite_sequence WHERE name='cards'),0), ?
          ) AS id`).get(BUNDLED_CARDS.length).id
          move(rule.id, next)
        }
        if (card) {
          if (card.id !== rule.id) move(card.id, rule.id)
          db.prepare("UPDATE cards SET source='bundled' WHERE id=? AND source!='bundled'").run(rule.id)
        } else {
          db.prepare(`INSERT INTO cards (id, scene, bad, good, principle, tags, confidence, source,
            weight, status, created_at, learned_at, updated_at, last_used_at, decay_settled_at, card_fp, raw_text)
            VALUES (?,?,?,?,?,?,?,? ,?,'active',?,?,?,?,?,?,?)`).run(
            rule.id, rule.scene, rule.bad, rule.good, rule.principle, JSON.stringify(rule.tags),
            rule.confidence, rule.source, rule.weight, now, now, now, now, now,
            cardFp(rule.scene, rule.bad, rule.good), rule.rawText,
          )
        }
        mark.run(key, rule.id)
      }
    })
  }

  _repairMismatchedModelDims() {
    try {
      const hasGuideEmb = Boolean(
        this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='guide_embeddings'").get(),
      )
      if (hasGuideEmb) {
        const models = this.db.prepare('SELECT DISTINCT model FROM guide_embeddings').all()
        for (const row of models) {
          const model = String(row?.model || '')
          const m = /^(.+)@(\d+)$/.exec(model)
          if (!m) continue
          const prefix = m[1]
          const declaredDim = Number(m[2])
          const sample = this.db
            .prepare('SELECT vector FROM guide_embeddings WHERE model=? LIMIT 1')
            .get(model)
          let actualDim = 0
          try {
            const parsed = JSON.parse(sample?.vector || '[]')
            if (Array.isArray(parsed)) actualDim = parsed.length
          } catch {}
          if (actualDim > 0 && actualDim !== declaredDim) {
            const fixedModel = `${prefix}@${actualDim}`
            this._tx(() => {
              this.db
                .prepare(
                  `INSERT OR IGNORE INTO guide_embeddings (model, text, vector)
                   SELECT ?, text, vector FROM guide_embeddings WHERE model=?`,
                )
                .run(fixedModel, model)
              this.db.prepare('DELETE FROM guide_embeddings WHERE model=?').run(model)
            })
          }
        }
      }
      const cardGroups = this.db.prepare('SELECT DISTINCT model, dim FROM card_vectors').all()
      for (const row of cardGroups) {
        const model = String(row?.model || '')
        const m = /^(.+)@(\d+)$/.exec(model)
        if (!m) continue
        const prefix = m[1]
        const declaredDim = Number(m[2])
        let actualDim = Number(row?.dim || 0)
        if (actualDim <= 0) {
          const sample = this.db
            .prepare('SELECT vec FROM card_vectors WHERE model=? AND dim=? LIMIT 1')
            .get(model, Number(row?.dim || 0))
          try {
            const parsed = JSON.parse(sample?.vec || '[]')
            if (Array.isArray(parsed)) actualDim = parsed.length
          } catch {}
        }
        if (actualDim > 0 && actualDim !== declaredDim) {
          const fixedModel = `${prefix}@${actualDim}`
          this._tx(() => {
            this.db
              .prepare(
                `INSERT OR IGNORE INTO card_vectors (card_id, model, dim, vec, updated_at)
                 SELECT card_id, ?, dim, vec, updated_at FROM card_vectors WHERE model=? AND dim=?`,
              )
              .run(fixedModel, model, Number(row?.dim || 0))
            this.db
              .prepare('DELETE FROM card_vectors WHERE model=? AND dim=?')
              .run(model, Number(row?.dim || 0))
          })
        }
      }
    } catch {}
  }

  storedDimForModelPrefix(prefix = '') {
    const base = String(prefix || '').trim()
    if (!base) return 0
    const like = `${base}@%`
    const counts = new Map()
    const tally = (model, n) => {
      const s = String(model || '')
      if (!s.startsWith(`${base}@`)) return
      const dim = Number(s.slice(base.length + 1))
      if (Number.isInteger(dim) && dim > 0) {
        counts.set(dim, (counts.get(dim) || 0) + Number(n || 0))
      }
    }
    try {
      const hasGuideEmb = Boolean(
        this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='guide_embeddings'").get(),
      )
      if (hasGuideEmb) {
        for (const r of this.db
          .prepare('SELECT model, COUNT(*) AS n FROM guide_embeddings WHERE model LIKE ? GROUP BY model')
          .all(like)) {
          tally(r.model, r.n)
        }
      }
      for (const r of this.db
        .prepare('SELECT model, COUNT(*) AS n FROM card_vectors WHERE model LIKE ? GROUP BY model')
        .all(like)) {
        tally(r.model, r.n)
      }
    } catch {}
    let bestDim = 0
    let bestCount = 0
    for (const [dim, count] of counts) {
      if (count > bestCount) {
        bestDim = dim
        bestCount = count
      }
    }
    return bestDim
  }

  _archiveLegacy() {
    try {
      const cols = new Set(this.db.prepare('PRAGMA table_info(lessons)').all().map((r) => r.name))
      if (!cols.has('status')) return
      this.db.prepare("UPDATE lessons SET status='archived', updated_at=? WHERE status='active'").run(nowSec())
    } catch {}
  }

  _journalMigrateFromGuide(dayCut) {
    try {
      const countRow = this.db.prepare('SELECT COUNT(*) AS n FROM journal_pages').get()
      if (countRow && Number(countRow.n) > 0) return
      const old = this.db.prepare('SELECT content, updated_at FROM guide WHERE id=1').get()
      const content = String(old?.content || '').trim()
      if (!content) return
      const ts = Number(old.updated_at || nowSec())
      const day = journalDay(new Date(ts * 1000), dayCut)
      this.db
        .prepare('INSERT INTO journal_pages (day, content, source, created_at, updated_at) VALUES (?,?,?,?,?)')
        .run(day, content, 'legacy', ts, ts)
    } catch {}
  }

  migrateEntries(parseLines) {
    this._tx(() => {
      this.db.exec('CREATE TABLE IF NOT EXISTS guide_state (key TEXT PRIMARY KEY, value INTEGER NOT NULL)')
      this.db
        .prepare("INSERT OR IGNORE INTO guide_state VALUES ('activity_since', ?)")
        .run(Math.trunc(nowSec()))
      if (this.db.prepare("SELECT 1 FROM guide_state WHERE key='revision'").get()) {
        const cols = new Set(this.db.prepare('PRAGMA table_info(guide_entries)').all().map((r) => r.name))
        if (!cols.has('spoken_at')) {
          this.db.exec('ALTER TABLE guide_entries ADD COLUMN spoken_at REAL NOT NULL DEFAULT 0')
        }
        if (!cols.has('spoken_reps')) {
          this.db.exec('ALTER TABLE guide_entries ADD COLUMN spoken_reps INTEGER NOT NULL DEFAULT 0')
        }
        return
      }
      this.db.exec(`
        CREATE TABLE guide_entries (
          id INTEGER PRIMARY KEY AUTOINCREMENT, pos INTEGER NOT NULL, written INTEGER NOT NULL,
          day TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL,
          created_at REAL NOT NULL, updated_at REAL NOT NULL, hit_count INTEGER NOT NULL DEFAULT 0,
          last_hit_at REAL NOT NULL DEFAULT 0, spoken_at REAL NOT NULL DEFAULT 0,
          spoken_reps INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX guide_position ON guide_entries(pos);
        CREATE INDEX guide_date ON guide_entries(day);
        CREATE INDEX guide_recency ON guide_entries(written);
        CREATE TABLE guide_embeddings (
          model TEXT, text TEXT, vector TEXT NOT NULL, PRIMARY KEY(model, text)
        );
      `)
      this.db.exec(`
        INSERT INTO guide_entries(id,pos,written,day,kind,text,created_at,updated_at,hit_count,last_hit_at)
        SELECT i.id,i.seq,i.seq,COALESCE(NULLIF(i.day,''),p.day,''),i.kind,i.text,
               i.created_at,i.updated_at,i.hit_count,i.last_hit_at
        FROM journal_items i LEFT JOIN journal_pages p ON p.id=i.page_id
      `)
      const pages = this.db
        .prepare(
          `SELECT * FROM journal_pages p
           WHERE NOT EXISTS (SELECT 1 FROM journal_items i WHERE i.page_id=p.id)
           ORDER BY day, id`,
        )
        .all()
      const ins = this.db.prepare(
        'INSERT INTO guide_entries(pos,written,day,kind,text,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
      )
      for (const page of pages) {
        let seq = 0
        for (const [kind, text] of parseLines(page.content)) {
          seq += 1
          ins.run(seq, seq, page.day, kind, text, page.created_at, page.updated_at)
        }
      }
      const ids = this.db.prepare('SELECT id FROM guide_entries ORDER BY day, pos, id').all()
      const upd = this.db.prepare('UPDATE guide_entries SET pos=?, written=? WHERE id=?')
      ids.forEach((row, idx) => upd.run(idx + 1, idx + 1, row.id))
      this.db.exec("INSERT INTO guide_state VALUES ('revision', 1)")
    })
  }

  // ------------------------------------------------------------------ Cards CRUD
  add({
    scene = '',
    bad = '',
    good = '',
    principle = '',
    tags = [],
    confidence = 0.6,
    source = 'text',
    weight = 1.5,
    rawText = '',
    embedding = null,
    embeddingModel = '',
    similarThreshold = 0.0,
    correction = null,
  }) {
    if (!good && !bad) return [0, false]
    const now = nowSec()
    const fp = cardFp(scene, bad, good)
    const signature = exampleSignature({bad, source})
    const tagList = Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean) : []
    const tagJson = JSON.stringify(tagList)

    return this._tx(() => {
      let row = null
      if (correction) {
        const [targetId, expectedGood] = correction
        row = this.db
          .prepare(
            "SELECT id, weight, principle, scene, bad, good FROM cards WHERE id=? AND good=? AND status='active'",
          )
          .get(targetId, expectedGood)
      }
      const correcting = Boolean(row)
      if (!row) {
        row = this.db
          .prepare(
            "SELECT id, weight, principle, scene, source, bad, good FROM cards WHERE card_fp=? AND status='active' ORDER BY id DESC",
          )
          .all(fp)
          .find(item => exampleSignature(item) === signature)
      }
      if (!row && embedding && similarThreshold > 0) {
        const near = this._findSimilarUnlocked(embedding, embeddingModel, similarThreshold)
        if (near) {
          const candidate = this.db
            .prepare('SELECT id, weight, principle, scene, source, bad, good FROM cards WHERE id=?')
            .get(near[0])
          if (
            candidate &&
            normKey(candidate.good) === normKey(good) &&
            exampleSignature(candidate) === signature
          ) {
            row = candidate
          }
        }
      }
      if (row) {
        const cardId = Number(row.id)
        this.db.prepare('UPDATE cards SET learned_at=? WHERE id=?').run(now, cardId)
        const principleText = String(principle || row.principle || '').trim()
        if (correcting) {
          this.db
            .prepare(
              `UPDATE cards SET scene=?, bad=?, good=?, principle=?, tags=?,
               confidence=?, raw_text=?, card_fp=?, updated_at=?, last_used_at=? WHERE id=?`,
            )
            .run(scene, bad, good, principleText, tagJson, confidence, rawText, fp, now, now, cardId)
        } else {
          this.db
            .prepare(
              `UPDATE cards SET weight=?, principle=?, confidence=?, updated_at=?,
               last_used_at=?, feedback_up=feedback_up+1 WHERE id=?`,
            )
            .run(Math.min(3.0, Number(row.weight) + 0.4), principleText, confidence, now, now, cardId)
        }
        const vectorMatches = correcting || (row.scene === scene && row.good === good)
        if (embedding && vectorMatches && principleText === principle) {
          this._saveVectorUnlocked(cardId, embedding, embeddingModel, now)
        } else if (correcting || principleText !== row.principle) {
          this.db.prepare('DELETE FROM card_vectors WHERE card_id=?').run(cardId)
        }
        return [cardId, false]
      }
      const res = this.db
        .prepare(
          `INSERT INTO cards (scene, bad, good, principle, tags, confidence, source,
           weight, status, created_at, updated_at, last_used_at, card_fp, raw_text)
           VALUES (?,?,?,?,?,?,?,?,'active',?,?,?,?,?)`,
        )
        .run(scene, bad, good, principle, tagJson, confidence, source, weight, now, now, now, fp, rawText)
      const newId = Number(res.lastInsertRowid || 0)
      if (newId && embedding) {
        this._saveVectorUnlocked(newId, embedding, embeddingModel, now)
      }
      return [newId, true]
    })
  }

  _saveVectorUnlocked(cardId, vec, model, now) {
    if (!Array.isArray(vec) || !vec.length) return
    const rounded = vec.map((x) => Math.round(Number(x) * 1e6) / 1e6)
    const payload = JSON.stringify(rounded)
    this.db
      .prepare(
        `INSERT INTO card_vectors (card_id, model, dim, vec, updated_at)
         VALUES (?,?,?,?,?)
         ON CONFLICT(card_id, model) DO UPDATE SET
         dim=excluded.dim, vec=excluded.vec, updated_at=excluded.updated_at`,
      )
      .run(Math.trunc(cardId), String(model || ''), vec.length, payload, now)
  }

  saveVector(cardId, vec, model = '') {
    if (!cardId || !vec?.length) return false
    this._saveVectorUnlocked(cardId, vec, model, nowSec())
    return true
  }

  cardMissingVector(id, model) {
    const row = this.db.prepare(
      `SELECT * FROM cards WHERE id=? AND status='active'
       AND NOT EXISTS (SELECT 1 FROM card_vectors WHERE card_id=cards.id AND model=?)`,
    ).get(id, model)
    return row ? toCard(row) : null
  }

  cardsMissingVectors(model, { afterId = 0, limit = 8 } = {}) {
    const rows = this.db
      .prepare(
        `SELECT c.* FROM cards c
         LEFT JOIN card_vectors v ON v.card_id=c.id AND v.model=?
         WHERE c.status='active' AND c.id>? AND v.card_id IS NULL
         ORDER BY c.id LIMIT ?`,
      )
      .all(String(model || ''), afterId, limit)
    return rows.map(toCard)
  }

  saveBackfilledVectors(model, pairs) {
    let saved = 0
    this._tx(() => {
      const now = nowSec()
      const checkStmt = this.db.prepare(
        `SELECT 1 FROM cards c
         WHERE c.id=? AND c.status='active'
           AND c.scene=? AND c.good=? AND c.principle=? AND c.bad=?
           AND NOT EXISTS (SELECT 1 FROM card_vectors v WHERE v.card_id=c.id AND v.model=?)`,
      )
      for (const [card, vector] of pairs || []) {
        if (!vector?.length) continue
        if (checkStmt.get(card.id, card.scene, card.good, card.principle, card.bad, model)) {
          this._saveVectorUnlocked(card.id, vector, model, now)
          saved += 1
        }
      }
    })
    return saved
  }

  vectors(model = '') {
    const rows = this.db
      .prepare('SELECT card_id, vec FROM card_vectors WHERE model=?')
      .all(String(model || ''))
    const out = new Map()
    for (const row of rows) {
      try {
        const vec = JSON.parse(row.vec || '[]')
        if (Array.isArray(vec) && vec.length) out.set(Number(row.card_id), vec)
      } catch {}
    }
    return out
  }

  _findSimilarUnlocked(vec, model, threshold) {
    const rows = this.db
      .prepare(
        `SELECT v.card_id, v.vec FROM card_vectors v
         JOIN cards c ON c.id = v.card_id
         WHERE v.model=? AND c.status='active'`,
      )
      .all(String(model || ''))
    let best = null
    for (const row of rows) {
      let other
      try {
        other = JSON.parse(row.vec || '[]')
      } catch {
        continue
      }
      const score = cosine(vec, other)
      if (score >= threshold && (!best || score > best[1])) {
        best = [Number(row.card_id), score]
      }
    }
    return best
  }

  vectorCount(model = '') {
    try {
      const row = this.db
        .prepare('SELECT COUNT(*) AS n FROM card_vectors WHERE model=?')
        .get(String(model || ''))
      return Number(row?.n || 0)
    } catch {
      return 0
    }
  }

  cardVectorStats(model = '') {
    try {
      const m = String(model || '')
      const total = Number(
        this.db.prepare("SELECT COUNT(*) AS n FROM cards WHERE status='active'").get()?.n || 0,
      )
      const configured = Number(
        this.db
          .prepare(
            `SELECT COUNT(*) AS n FROM cards c
             JOIN card_vectors v ON v.card_id=c.id AND v.model=?
             WHERE c.status='active'`,
          )
          .get(m)?.n || 0,
      )
      return { total, configured, missing: Math.max(0, total - configured) }
    } catch {
      return { total: 0, configured: 0, missing: 0 }
    }
  }

  guideVectorStats(model = '') {
    try {
      const m = String(model || '')
      const total = Number(
        this.db
          .prepare("SELECT COUNT(DISTINCT text) AS n FROM guide_entries WHERE kind='item' AND trim(text)<>''")
          .get()?.n || 0,
      )
      const configured = Number(
        this.db
          .prepare(
            `SELECT COUNT(DISTINCT e.text) AS n FROM guide_entries e
             JOIN guide_embeddings v ON v.model=? AND v.text=e.text
             WHERE e.kind='item' AND trim(e.text)<>''`,
          )
          .get(m)?.n || 0,
      )
      return { total, configured, missing: Math.max(0, total - configured) }
    } catch {
      return { total: 0, configured: 0, missing: 0 }
    }
  }

  recallRevision() {
    // Local writes and commits from other connections both invalidate the index.
    return this.db.prepare("SELECT total_changes() || ':' || data_version AS rev FROM pragma_data_version").get().rev
  }

  recallCards() {
    return this.db.prepare("SELECT id, source, scene, bad, good, principle, tags, weight, created_at, learned_at, review_reps, next_review_at, review_interval FROM cards WHERE status='active' ORDER BY id DESC").all().map(toCard)
  }

  guideCardMaterial(startSec, endSec) {
    const rows = this.db
      .prepare(
        `SELECT scene, principle FROM cards
         WHERE status='active' AND created_at>=? AND created_at<?
         ORDER BY created_at, id`,
      )
      .all(startSec, endSec)
    return rows
      .map((r) => [r.scene, r.principle].filter(Boolean).join('：'))
      .filter(Boolean)
  }

  byId(cardId) {
    const row = this.db.prepare('SELECT * FROM cards WHERE id=?').get(cardId)
    return row ? toCard(row) : null
  }

  countActive() {
    const row = this.db.prepare("SELECT COUNT(*) AS c FROM cards WHERE status='active'").get()
    return Number(row?.c || 0)
  }

  query({ status = 'active', keyword = '', limit = 300, page = 1, sort = '', ascending = false } = {}) {
    let where = ' FROM cards WHERE 1=1'
    const args = []
    if (status === 'active' || status === 'archived') {
      where += ' AND status=?'
      args.push(status)
    }
    if (keyword) {
      const like = `%${keyword}%`
      where += ' AND (scene LIKE ? OR bad LIKE ? OR good LIKE ? OR principle LIKE ? OR tags LIKE ?)'
      args.push(like, like, like, like, like)
    }
    const column = sort === 'time' ? 'created_at' : sort === 'uses' ? 'use_count' : ''
    const dir = ascending ? 'ASC' : 'DESC'
    const order = column ? `${column} ${dir}, id ${dir}` : "(status='active') DESC, weight DESC, id DESC"
    const total = Number(this.db.prepare(`SELECT COUNT(*) AS n${where}`).get(...args)?.n || 0)
    const maxPage = Math.max(1, Math.ceil(total / limit))
    const clampedPage = Math.max(1, Math.min(page, maxPage))
    const rows = this.db
      .prepare(`SELECT *${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .all(...args, limit, (clampedPage - 1) * limit)
    return { items: rows.map(toCard), total, page: clampedPage }
  }

  updateFields(cardId, fields) {
    const sets = []
    const args = []
    const lessonEdits = {}
    for (const key of EDITABLE) {
      if (!(key in fields)) continue
      let value = fields[key]
      if (key === 'tags') {
        if (!Array.isArray(value)) {
          value = String(value || '')
            .replaceAll('，', ',')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
        }
        value = JSON.stringify(value.map((t) => String(t).trim()).filter(Boolean))
      } else if (key === 'weight') {
        const num = Number(value)
        if (!Number.isFinite(num)) continue
        value = Math.max(0.0, Math.min(5.0, num))
      } else if (key === 'status') {
        if (value !== 'active' && value !== 'archived') continue
      } else {
        value = String(value ?? '').slice(0, key === 'bad' ? 1800 : 400)
      }
      sets.push(`${key}=?`)
      args.push(value)
      if (['scene', 'bad', 'good', 'principle', 'tags'].includes(key)) {
        lessonEdits[key] = value
      }
    }
    if (!sets.length) return false
    const now = nowSec()
    sets.push('updated_at=?')
    args.push(now)

    return this._tx(() => {
      const row = this.db
        .prepare('SELECT scene, bad, good, principle, tags FROM cards WHERE id=?')
        .get(cardId)
      if (!row) return false
      if (Object.entries(lessonEdits).some(([k, v]) => row[k] !== v)) {
        sets.push('learned_at=?')
        args.push(now)
      }
      const scene = fields.scene ?? row.scene
      const bad = fields.bad ?? row.bad
      const good = fields.good ?? row.good
      sets.push('card_fp=?')
      args.push(cardFp(scene, bad, good))
      args.push(Math.trunc(cardId))
      const res = this.db.prepare(`UPDATE cards SET ${sets.join(', ')} WHERE id=?`).run(...args)
      const before = cardEmbeddingText(row.scene, row.good, row.principle, row.bad)
      const after = cardEmbeddingText(
        lessonEdits.scene ?? row.scene,
        lessonEdits.good ?? row.good,
        lessonEdits.principle ?? row.principle,
        lessonEdits.bad ?? row.bad,
      )
      if (before !== after) {
        this.db.prepare('DELETE FROM card_vectors WHERE card_id=?').run(cardId)
      }
      return res.changes > 0
    })
  }

  restore(cardId) {
    const now = nowSec()
    const res = this.db
      .prepare("UPDATE cards SET status='active', decay_settled_at=?, updated_at=? WHERE id=?")
      .run(now, now, cardId)
    return res.changes > 0
  }

  delete(cardId) {
    const res = this.db.prepare('DELETE FROM cards WHERE id=?').run(cardId)
    return res.changes > 0
  }

  archive(cardId) {
    const res = this.db
      .prepare("UPDATE cards SET status='archived', updated_at=? WHERE id=?")
      .run(nowSec(), cardId)
    return res.changes > 0
  }

  clear() {
    const res = this.db
      .prepare("UPDATE cards SET status='archived', updated_at=? WHERE status='active'")
      .run(nowSec())
    return Number(res.changes || 0)
  }

  stats() {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS total,
         SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active,
         SUM(CASE WHEN status='archived' THEN 1 ELSE 0 END) AS archived,
         COALESCE(SUM(use_count), 0) AS uses, COALESCE(SUM(return_count), 0) AS hits,
         COALESCE(AVG(CASE WHEN status='active' THEN weight END), 0) AS avg_weight,
         COALESCE(SUM(feedback_up), 0) AS up,
         COALESCE(SUM(feedback_down), 0) AS down
         FROM cards`,
      )
      .get()
    return {
      total: Number(row?.total || 0),
      active: Number(row?.active || 0),
      archived: Number(row?.archived || 0),
      uses: Number(row?.uses || 0),
      hits: Number(row?.hits || 0),
      avg_weight: Math.round(Number(row?.avg_weight || 0) * 100) / 100,
      feedback_up: Number(row?.up || 0),
      feedback_down: Number(row?.down || 0),
    }
  }

  touch(ids) {
    const list = (ids || []).map((i) => Math.trunc(Number(i))).filter(Boolean)
    if (!list.length) return
    const now = nowSec()
    this._tx(() => {
      const stmt = this.db.prepare('UPDATE cards SET use_count=use_count+1, last_used_at=? WHERE id=?')
      for (const id of list) stmt.run(now, id)
    })
  }

  feedback(ids, positive) {
    const list = (ids || []).map((i) => Math.trunc(Number(i))).filter(Boolean)
    if (!list.length) return 0
    const now = nowSec()
    let changed = 0
    this._tx(() => {
      const sel = this.db.prepare(
        "SELECT review_reps, review_ef, review_interval, weight FROM cards WHERE id=? AND status='active'",
      )
      const updPos = this.db.prepare(
        `UPDATE cards SET review_reps=?, review_ef=?, review_interval=?,
         next_review_at=?, weight=?, feedback_up=feedback_up+1, updated_at=? WHERE id=?`,
      )
      const updNeg = this.db.prepare(
        `UPDATE cards SET review_reps=0, review_ef=?, review_interval=0,
         next_review_at=?, weight=?, feedback_down=feedback_down+1, updated_at=? WHERE id=?`,
      )
      for (const id of list) {
        const row = sel.get(id)
        if (!row) continue
        let reps = Number(row.review_reps || 0)
        let ef = Number(row.review_ef || 2.5)
        let interval = Number(row.review_interval || 0)
        let weight = Number(row.weight || 1.5)
        if (positive) {
          reps += 1
          if (reps === 1) interval = 1.0
          else if (reps === 2) interval = 3.0
          else interval = Math.round(Math.max(interval, 1.0) * ef * 100) / 100
          interval = Math.min(interval, MAX_INTERVAL_DAYS)
          weight = Math.min(3.0, weight + 0.25)
          updPos.run(reps, ef, interval, now + interval * 86400.0, weight, now, id)
        } else {
          ef = Math.max(MIN_EF, ef - 0.2)
          weight = Math.max(0.2, weight - 0.35)
          updNeg.run(ef, now, weight, now, id)
        }
        changed += 1
      }
    })
    return changed
  }

  recordActivity(atSec, day) {
    const res = this.db
      .prepare(
        `INSERT OR IGNORE INTO activity_minutes
         SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM activity_minutes WHERE day=?) < 128`,
      )
      .run(Math.floor(atSec / 60), atSec, day, day)
    if (res.changes > 0) this._experience = null
  }

  experience() {
    if (!this._experience) {
      const sinceRow = this.db.prepare("SELECT value FROM guide_state WHERE key='activity_since'").get()
      const since = Number(sinceRow?.value || Math.trunc(nowSec()))
      const minutes = this.db.prepare('SELECT at, day FROM activity_minutes ORDER BY minute').all()
      this._experience = new Experience(since, minutes)
    }
    return this._experience
  }

  applyIdleDecay(perDay, archiveWeight) {
    const now = nowSec()
    let archived = 0
    const exp = this.experience()
    this._tx(() => {
      const rows = this.db
        .prepare("SELECT id, weight, last_used_at, created_at, decay_settled_at FROM cards WHERE status='active' AND source!='bundled'")
        .all()
      const upd = this.db.prepare(
        'UPDATE cards SET status=?, weight=?, decay_settled_at=?, updated_at=? WHERE id=?',
      )
      for (const row of rows) {
        const last = Number(row.last_used_at || row.created_at)
        const start = Math.max(last + 86400.0, Number(row.decay_settled_at || 0))
        if (now <= start) continue
        const elapsedDays = exp.elapsed(start, now) / 86400.0
        const weight = Math.max(0.0, Number(row.weight) - Math.max(0.0, perDay) * elapsedDays)
        const status = perDay > 0 && weight <= archiveWeight ? 'archived' : 'active'
        upd.run(status, weight, now, now, row.id)
        if (status === 'archived') archived += 1
      }
    })
    return archived
  }

  // ------------------------------------------------------------------ Human Disguise Guide
  guideSnapshot(interaction = false, { memory = false } = {}) {
    const revRow = this.db.prepare("SELECT value FROM guide_state WHERE key='revision'").get()
    const revision = Number(revRow?.value || 1)
    const fields = memory
      ? `, e.spoken_reps, e.spoken_at,
         (SELECT MAX(observed_at) FROM guide_evidence WHERE entry_id=e.id AND action='confirm') AS confirmed_at`
      : ''
    const rows = this.db
      .prepare(
        `SELECT e.id, e.day, e.kind, e.text, e.written, e.updated_at${fields}
         FROM guide_entries e LEFT JOIN journal_interaction_labels c ON c.text=e.text
         WHERE (?=0 OR c.is_interaction=1) ORDER BY e.pos, e.id`,
      )
      .all(interaction ? 1 : 0)
    return { revision, entries: rows.map((r) => ({ ...r })) }
  }

  rehearseSpokenEntries(rows) {
    if (!rows?.length) return
    const now = nowSec()
    this._tx(() => {
      const stmt = this.db.prepare(
        `UPDATE guide_entries SET spoken_at=?, spoken_reps=spoken_reps+1
         WHERE id=? AND text=? AND updated_at=? AND kind!='struck'
           AND (spoken_reps=0 OR spoken_at<=?)`,
      )
      for (const r of rows) stmt.run(now, r.id, r.text, r.updated_at, now - 43200)
    })
  }

  claimVectorBackfill(dayInt) {
    const res = this.db
      .prepare(
        `INSERT INTO guide_state (key, value) VALUES ('vector_backfill_day', ?)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value
         WHERE guide_state.value < excluded.value`,
      )
      .run(dayInt)
    return res.changes > 0
  }

  reviewRetry(slot) {
    const state = Object.fromEntries(this.db.prepare(
      "SELECT key, value FROM guide_state WHERE key IN ('review_slot','review_count','review_after')"
    ).all().map(row => [row.key, row.value]))
    return state.review_slot === Number(slot.replaceAll('-', ''))
      ? { count: state.review_count, after: state.review_after }
      : { count: 0, after: 0 }
  }

  saveReviewRetry(slot, count, after) {
    this.db.prepare(`
      INSERT OR REPLACE INTO guide_state (key,value)
      VALUES ('review_slot',?), ('review_count',?), ('review_after',?)
    `).run(Number(slot.replaceAll('-', '')), count, after)
  }

  reviewProgress() {
    const row = this.db.prepare('SELECT slot, until_at, last_id FROM review_progress').get()
    if (row) return [row.slot, row.until_at, row.last_id]
    const prev = this.db
      .prepare("SELECT MAX(key) AS k FROM guide_state WHERE key LIKE 'review:____-__-__'")
      .get()
    return [prev?.k ? String(prev.k).slice(7) : '', null, null]
  }

  reviewEvidence() {
    const rows = this.db
      .prepare(
        `SELECT entry_id, SUM(action='confirm') AS confirmed,
         SUM(action!='confirm') AS contradicted,
         MAX(CASE WHEN action='confirm' THEN observed_at END) AS last_confirmed,
         GROUP_CONCAT(related_id) AS related
         FROM guide_evidence GROUP BY entry_id`,
      )
      .all()
    const out = new Map()
    for (const r of rows) out.set(Number(r.entry_id), { ...r })
    return out
  }

  changeEntries(
    day,
    rows,
    { original = [], revision = null, append = false, progress = null, decisions = [] } = {},
  ) {
    let changed = false
    const newIds = this._tx(() => {
      const current = Number(
        this.db.prepare("SELECT value FROM guide_state WHERE key='revision'").get()?.value || 1,
      )
      if (progress) {
        const completed = this.db.prepare('SELECT slot FROM review_progress').get()
        if (completed && completed.slot >= progress[0]) return []
      }
      if (revision !== null && current !== revision) {
        throw new Error('打开编辑器后指南有更新，请重新打开编辑器后再保存。')
      }

      let entries = []
      let tail = 0
      const seen = new Set()
      if (append) {
        tail = Number(this.db.prepare('SELECT COALESCE(MAX(pos), 0) AS m FROM guide_entries').get()?.m || 0)
        for (const r of this.db.prepare("SELECT day, kind, text FROM guide_entries WHERE kind!='struck'").all()) {
          seen.add(`${r.day}\0${r.kind}\0${r.text}`)
        }
      } else {
        entries = this.db.prepare('SELECT * FROM guide_entries ORDER BY pos, id').all()
      }

      const byId = new Map(entries.map((r) => [Number(r.id), r]))
      const positions = new Map(entries.map((r, i) => [Number(r.id), i]))
      const origList = [...original]
      if (origList.some((id) => !byId.has(id)) || new Set(origList).size !== origList.length) {
        throw new Error('选中的记录已变化。')
      }
      const start = origList.length ? positions.get(origList[0]) : entries.length
      const sliceIds = entries.slice(start, start + origList.length).map((r) => Number(r.id))
      if (sliceIds.length !== origList.length || sliceIds.some((id, idx) => id !== origList[idx])) {
        throw new Error('只能编辑连续的书页。')
      }
      if (!append && !origList.length && entries.length) {
        throw new Error('缺少编辑范围。')
      }

      const selected = new Set(origList)
      const kept = new Set()
      const ids = []
      let written = Number(
        this.db.prepare('SELECT COALESCE(MAX(written), 0) AS w FROM guide_entries').get()?.w || 0,
      )
      const now = nowSec()
      const links = new Map()

      for (const row of rows || []) {
        const kind = row.kind
        const body = String(row.text || '').trim()
        let key = row.id ?? null
        if (!['item', 'note', 'struck'].includes(kind) || !body) {
          throw new Error('条目类型或内容无效。')
        }
        if (key !== null) {
          key = Number(key)
          if (!selected.has(key) || kept.has(key)) {
            throw new Error('条目编号超出当前编辑范围。')
          }
          kept.add(key)
          const prev = byId.get(key)
          if (kind !== prev.kind || body !== prev.text) {
            if (body !== prev.text) {
              this.db.prepare('DELETE FROM guide_evidence WHERE entry_id=?').run(key)
              this.db.prepare('UPDATE guide_evidence SET related_id=NULL WHERE related_id=?').run(key)
            }
            this.db
              .prepare(
                'UPDATE guide_entries SET kind=?, text=?, updated_at=?, spoken_reps=0, spoken_at=0 WHERE id=?',
              )
              .run(kind, body, now, key)
          }
        } else {
          const dateKey = progress ? row.day : day
          const sig = `${dateKey}\0${kind}\0${body}`
          if (append && seen.has(sig)) continue
          seen.add(sig)
          written += 1
          const res = this.db
            .prepare(
              `INSERT INTO guide_entries(pos,written,day,kind,text,created_at,updated_at)
               VALUES (?,?,?,?,?,?,?)`,
            )
            .run(tail + ids.length + 1, written, dateKey, kind, body, now, now)
          key = Number(res.lastInsertRowid)
          if (progress) links.set(`${dateKey}\0${body}`, key)
        }
        ids.push(key)
      }

      const removed = [...selected].filter((id) => !kept.has(id))
      if (removed.length) {
        const delEntry = this.db.prepare('DELETE FROM guide_entries WHERE id=?')
        const delEv = this.db.prepare('DELETE FROM guide_evidence WHERE entry_id=?')
        const clrEv = this.db.prepare('UPDATE guide_evidence SET related_id=NULL WHERE related_id=?')
        for (const id of removed) {
          delEntry.run(id)
          delEv.run(id)
          clrEv.run(id)
        }
      }

      if (!append) {
        const order = entries.filter((r) => !selected.has(Number(r.id))).map((r) => Number(r.id))
        order.splice(start, 0, ...ids)
        const updPos = this.db.prepare('UPDATE guide_entries SET pos=? WHERE id=?')
        order.forEach((key, idx) => {
          const pos = idx + 1
          if (!byId.has(key) || Number(byId.get(key).pos) !== pos) {
            updPos.run(pos, key)
          }
        })
      }

      if (append && ids.length) {
        this._positionAppendedUnlocked(ids)
      }
      const decisionList = [...(decisions || [])]
      if (progress) {
        const revisedIds = this._commitReviewUnlocked(progress, decisionList, links, now, written)
        if (revisedIds.length) ids.push(...revisedIds)
      }
      if (origList.length || ids.length || decisionList.length) {
        this.db.exec("UPDATE guide_state SET value=value+1 WHERE key='revision'")
        changed = true
      }
      return ids
    })

    if (changed && typeof this.onGuideChange === 'function') {
      try {
        this.onGuideChange()
      } catch {}
    }
    return newIds
  }

  _positionAppendedUnlocked(ids) {
    const rows = this.db.prepare('SELECT id, day, kind, pos FROM guide_entries ORDER BY pos, id').all()
    const fresh = new Set(ids)
    const old = rows.filter((r) => !fresh.has(Number(r.id)))
    const dayPos = new Map()
    const notePos = new Map()
    old.forEach((row, idx) => {
      dayPos.set(row.day, idx + 1)
      if (row.kind === 'note' && !notePos.has(row.day)) {
        notePos.set(row.day, idx)
      }
    })
    const insertions = new Map()
    for (const row of rows) {
      if (!fresh.has(Number(row.id))) continue
      const day = row.day
      if (!dayPos.has(day)) {
        const nextIdx = old.findIndex((r) => r.day > day)
        dayPos.set(day, nextIdx === -1 ? old.length : nextIdx)
      }
      let idx = dayPos.get(day)
      if (row.kind !== 'note' && notePos.has(day)) {
        idx = notePos.get(day)
      }
      if (!insertions.has(idx)) insertions.set(idx, [])
      insertions.get(idx).push(row)
    }
    const ordered = []
    for (let i = 0; i <= old.length; i++) {
      const bucket = insertions.get(i)
      if (bucket) {
        bucket.sort((a, b) => {
          if (a.day !== b.day) return a.day < b.day ? -1 : 1
          return Number(a.kind === 'note') - Number(b.kind === 'note')
        })
        ordered.push(...bucket)
      }
      if (i < old.length) ordered.push(old[i])
    }
    const upd = this.db.prepare('UPDATE guide_entries SET pos=? WHERE id=?')
    ordered.forEach((row, idx) => {
      if (idx + 1 !== Number(row.pos)) upd.run(idx + 1, row.id)
    })
  }

  _commitReviewUnlocked(progress, decisions, links, now, writtenStart = 0) {
    const [slot, until, highest] = progress
    const sel = this.db.prepare("SELECT pos, day, text FROM guide_entries WHERE id=? AND kind='item'")
    const strikeStmt = this.db.prepare(
      "UPDATE guide_entries SET kind='struck', updated_at=?, spoken_reps=0, spoken_at=0 WHERE id=?",
    )
    const shiftPosStmt = this.db.prepare('UPDATE guide_entries SET pos=pos+1 WHERE pos>?')
    const insertNextStmt = this.db.prepare(
      `INSERT INTO guide_entries(pos,written,day,kind,text,created_at,updated_at)
       VALUES (?,?,?,'item',?,?,?)`,
    )
    const insEv = this.db.prepare('INSERT INTO guide_evidence VALUES (?,?,?,?,?,?)')
    let written = Math.max(
      Number(writtenStart || 0),
      Number(this.db.prepare('SELECT COALESCE(MAX(written), 0) AS w FROM guide_entries').get()?.w || 0),
    )
    const insertedIds = []
    for (const d of decisions) {
      const old = sel.get(d.target)
      if (!old || old.text !== d.original) {
        throw new Error('待修订的观察已变化，请重新读取。')
      }
      let relatedId = d.related ? (links.get(`${d.day}\0${d.related}`) ?? null) : null
      if (d.action === 'strike') {
        strikeStmt.run(now, d.target)
      } else if (d.action === 'update') {
        // Strike the original entry in place and insert the revised entry immediately below it.
        strikeStmt.run(now, d.target)
        const insertPos = Number(old.pos) + 1
        shiftPosStmt.run(Number(old.pos))
        written += 1
        const res = insertNextStmt.run(insertPos, written, old.day, d.text, now, now)
        const newId = Number(res.lastInsertRowid)
        insertedIds.push(newId)
        relatedId = newId
      }
      insEv.run(
        d.target,
        slot,
        d.at || now,
        d.action,
        d.action === 'update' ? old.text : null,
        relatedId,
      )
    }
    this.db
      .prepare('INSERT OR REPLACE INTO review_progress VALUES (1, ?, ?, ?)')
      .run(slot, until, highest ?? null)
    return insertedIds
  }

  guideVectors(model) {
    const rows = this.db
      .prepare('SELECT text, vector FROM guide_embeddings WHERE model=?')
      .all(String(model || ''))
    const out = new Map()
    for (const row of rows) {
      try {
        const vec = JSON.parse(row.vector || '[]')
        if (Array.isArray(vec) && vec.length) out.set(row.text, vec)
      } catch {}
    }
    return out
  }

  guideTextsMissingVectors(model, { afterId = 0, limit = 8 } = {}) {
    const rows = this.db
      .prepare(
        `SELECT MIN(e.id) AS min_id, e.text FROM guide_entries e
         LEFT JOIN guide_embeddings v ON v.model=? AND v.text=e.text
         WHERE e.kind='item' AND trim(e.text)<>'' AND v.text IS NULL
         GROUP BY e.text HAVING MIN(e.id)>?
         ORDER BY MIN(e.id) LIMIT ?`,
      )
      .all(String(model || ''), afterId, limit)
    return rows.map((r) => [Number(r.min_id), String(r.text)])
  }

  saveGuideVectors(model, pairs) {
    if (!pairs?.length) return
    this._tx(() => {
      const stmt = this.db.prepare(
        `INSERT OR IGNORE INTO guide_embeddings
         SELECT ?, ?, ? WHERE EXISTS (
           SELECT 1 FROM guide_entries WHERE text=? AND kind='item'
         )`,
      )
      for (const [text, vec] of pairs) {
        if (vec?.length) stmt.run(String(model || ''), text, JSON.stringify(vec), text)
      }
    })
  }

  journalUnclassifiedTexts(limit = 32) {
    const rows = this.db
      .prepare(
        `SELECT i.text FROM guide_entries i
         LEFT JOIN journal_interaction_labels c ON c.text=i.text
         WHERE i.kind!='struck' AND c.text IS NULL
         GROUP BY i.text ORDER BY MAX(i.id) DESC LIMIT ?`,
      )
      .all(limit)
    return rows.map((r) => String(r.text))
  }

  journalSaveInteractionLabels(labels) {
    if (!labels?.length) return
    this._tx(() => {
      const stmt = this.db.prepare(
        'INSERT OR IGNORE INTO journal_interaction_labels(text, is_interaction) VALUES (?, ?)',
      )
      for (const [text, isInteraction] of labels) {
        stmt.run(text, isInteraction ? 1 : 0)
      }
    })
  }

  close() {
    try {
      this.db.close()
    } catch {}
  }
}
