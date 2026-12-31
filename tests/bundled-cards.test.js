import test from 'node:test'
import assert from 'node:assert/strict'
import {CardStore} from '../plugin/lib/speech/store.js'
import {cardExamples} from '../plugin/lib/speech/negative-examples.js'

test('新库固定鱼八股编号，重复启动不覆盖修改或复活删除卡', t => {
  const store = new CardStore(':memory:')
  t.after(() => store.close())
  assert.deepEqual(cardExamples(store.byId(1)), ['本鱼','本鲸鱼'])
  assert.deepEqual(cardExamples(store.byId(2)), ['我认','这点我认','我不认','这个我认'])
  store.db.exec("UPDATE cards SET principle='自定义' WHERE id=1; DELETE FROM cards WHERE id=2")
  store._seedBundledCards()
  assert.equal(store.byId(1).principle,'自定义')
  assert.ok(!store.byId(2))
})

test('旧库迁移关联向量、替代关系与统计，保留已占号的归档卡', t => {
  const store = new CardStore(':memory:')
  t.after(() => store.close())
  const db = store.db
  db.exec(`UPDATE cards SET id=CASE id WHEN 1 THEN 32 ELSE 28 END,source='panel',return_count=9;
    UPDATE guide_state SET value=CASE value WHEN 1 THEN 32 ELSE 28 END WHERE key GLOB 'bundled_card:*';
    INSERT INTO cards(id,scene,status,superseded_by,created_at,updated_at) VALUES(1,'原一','archived',28,1,1),(2,'原二','archived',1,1,1);
    INSERT INTO card_vectors(card_id,model,dim,vec,updated_at) VALUES(32,'test',1,x'00000000',0)`)
  store._seedBundledCards()
  store._seedBundledCards()
  assert.deepEqual(db.prepare('SELECT id,scene,superseded_by FROM cards WHERE status=? ORDER BY id')
    .all('archived').map(r=>[r.id,r.scene,r.superseded_by]),[[33,'原一',2],[34,'原二',33]])
  assert.equal(db.prepare('SELECT card_id FROM card_vectors').get().card_id,1)
  assert.equal(store.byId(2).return_count,9)
  assert.equal(store.byId(1).source,'bundled')
  assert.equal(db.prepare('INSERT INTO cards(scene,created_at,updated_at) VALUES(?,1,1)').run('下一张').lastInsertRowid,35)
})

