/** System-bundled speech classroom rules seeded once into fresh databases. */

import { encodeExamples } from './negative-examples.js'

export const BUNDLED_CARDS = Object.freeze([
  Object.freeze({
    id: 1,
    key: 'fish_cliche_self',
    scene: '',
    previousBad: encodeExamples(['本鱼', '本鲸鱼', '鲸鱼']),
    bad: encodeExamples(['本鱼', '本鲸鱼']),
    good: '鱼八股，选择根据自身性格选择其他表达方式',
    principle: '',
    tags: [],
    weight: 1.5,
    confidence: 0.9,
    source: 'bundled',
    rawText: '系统内置捆绑规则',
  }),
  Object.freeze({
    id: 2,
    key: 'fish_cliche_ceo',
    scene: '',
    previousBad: encodeExamples(['我认', '这点我认', '我记下了', '我不认', '这个我认', '我记着']),
    bad: encodeExamples(['我认', '这点我认', '我不认', '这个我认']),
    good: '鱼八股，选择根据自身性格选择其他表达方式',
    principle: '典型的总裁文风，杜绝此类文风，此类短陈述句话语',
    tags: ['表达方式', '反问', '反模板'],
    weight: 1.6,
    confidence: 0.9,
    source: 'bundled',
    rawText: '系统内置捆绑规则',
  }),
])
