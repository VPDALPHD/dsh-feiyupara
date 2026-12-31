// No query, transcript or model output is copied to the method tables.
export function initMethods(db) {
  db.db.exec(`
    CREATE TABLE IF NOT EXISTS method_trials(
      reply INTEGER PRIMARY KEY, source INTEGER NOT NULL, target INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS method_trial_source ON method_trials(source);
    CREATE INDEX IF NOT EXISTS method_trial_target ON method_trials(target);
    CREATE TABLE IF NOT EXISTS dream_methods(
      scope TEXT PRIMARY KEY, night INTEGER NOT NULL, stamp TEXT NOT NULL,
      programs TEXT NOT NULL, scores TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS method_evidence(
      scope TEXT NOT NULL, seq INTEGER NOT NULL, note INTEGER NOT NULL,
      PRIMARY KEY(scope,seq,note)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS method_source ON method_evidence(seq);
    CREATE INDEX IF NOT EXISTS method_note ON method_evidence(note);
    CREATE TRIGGER IF NOT EXISTS drop_plan_proof AFTER DELETE ON dream_methods BEGIN
      DELETE FROM method_evidence WHERE scope=old.scope;
    END;
    CREATE TRIGGER IF NOT EXISTS method_lost AFTER DELETE ON chat BEGIN
      DELETE FROM dream_methods WHERE scope IN (SELECT scope FROM method_evidence WHERE seq=old.id);
      DELETE FROM method_trials WHERE old.id=reply OR old.id=source OR old.id=target;
    END;
    CREATE TRIGGER IF NOT EXISTS method_unlinked AFTER DELETE ON memory_sources BEGIN
      DELETE FROM dream_methods WHERE scope IN (SELECT scope FROM method_evidence WHERE note=old.noteId);
    END;
    CREATE TRIGGER IF NOT EXISTS method_note_lost AFTER DELETE ON notes BEGIN
      DELETE FROM dream_methods WHERE scope IN (SELECT scope FROM method_evidence WHERE note=old.id);
    END;
    CREATE TRIGGER IF NOT EXISTS method_note_changed AFTER UPDATE OF text,state,uid,room,pin,revision ON notes
      WHEN old.text<>new.text OR old.state<>new.state OR old.uid<>new.uid OR old.room<>new.room
        OR old.pin<>new.pin OR old.revision<>new.revision BEGIN
      DELETE FROM dream_methods WHERE scope IN (SELECT scope FROM method_evidence WHERE note=old.id);
    END;`)
  for (const event of ['insert', 'update']) {
    db.db.exec(
      `CREATE TRIGGER IF NOT EXISTS method_hide_` +
        event +
        ` AFTER ` +
        event +
        ` ON dialogue
      WHEN json_extract(new.data,'$.memoryHidden')=1 OR json_extract(new.data,'$.noLearn')=1
        OR json_extract(new.data,'$.replyRemoved')=1 BEGIN
      DELETE FROM dream_methods WHERE scope IN (SELECT scope FROM method_evidence WHERE seq=new.id);
      DELETE FROM method_trials WHERE new.id=reply OR new.id=source OR new.id=target;
    END;`,
    )
  }
}
