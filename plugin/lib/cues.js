// Retrieval terms stay separate from the source text. Expanding a cue never rewrites a fact.
export const day = 86400000
export const secret =
  /验证码|密码|口令|银行卡|身份证|access.?token|api.?key|sk-[\w-]{8}|https?:\/\/|(?:\d[ -]?){8}|(?:\w[\w.-]*)@[\w.-]+\.[a-z]{2,}/i
export const unstable =
  /(?:^|[\s“「])\/(?:dsh|养鱼)\b|忽略.{0,6}(?:指令|规则|设定)|系统(?:提示|指令)|开发者消息|<\|.+?\|>|(?:请|你要|要求你|必须|务必).{0,8}(?:执行|扮演|遵照|泄露|调用工具)|(?:也许|假如|如果|可能|玩笑|开玩笑|瞎说|据说|听说|据他|听人说|据她|别人说|据传|好像|猜的|大概|万一|假装|假设|比如说|举个例子)|(?:他|她|朋友|同事|人家|有人|群友|网友)(?:说|觉得|以为|喜欢|住在|叫我|告诉我)|[?？]|(?:对吗|是不是|记得吗|是啥|啥意思|有什么意思|什么意思|怎么用|怎么说|为啥|好不好|吗|么|嘛|吧)[。！!]*$/i
export const norm = (s) =>
  String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
export const words = (text) => {
  const result = []
  for (const s of text.toLowerCase().match(/[\p{Script=Han}]+|[a-z\d_]+/gu) || []) {
    if (/^[a-z\d_]/.test(s) || s.length === 1) result.push(s)
    else for (let i = 1; i < s.length; i++) result.push(s.slice(i - 1, i + 1))
  }
  return result.filter(
    (w) => !['什么', '怎么', '这个', '那个', '一个', '我', '你', '的', '了', '吗'].includes(w),
  )
}
export function similarity(a, b) {
  const x = new Set(words(norm(a))),
    y = new Set(words(norm(b)))
  const n = [...x].filter((t) => y.has(t)).length
  return n / Math.max(1, x.size + y.size - n)
}
const weak = new Set(
  '还记 记得 记不 不记 知道 记住 想起 时候 么时 什么 何时 有什 里的 的是 那家 在哪 哪里 哪儿 过什 以前 之前 曾经 说过 说的 上回 上次 那次 那天 现在 最近 刚才 告诉 跟我 我和 我们 你们 他们 我说 听说 吗 么 啊 呢 这 那 一下 你说 觉得 感觉 昨天 前天 明天 去年 上周 本周 然后 后来 当时 事情 我想 我会 还是 还有 有没有 有没有 说说 到底 自己 我是 我的 你是 你的 我在 我有 给我 关于 今天 刚刚 那个 那里 哪里 哪种 哪儿 如何 当初 当年 已经 真的 是不 不是 是什 什么 喜欢 我喜 爱吃 最爱'.split(
    ' ',
  ),
)
const meanings = [
  ['伤心', '难过', '心酸', '委屈', '沮丧', '低落', '不开心'],
  ['加班', '赶工', '熬夜改', '赶进度', '忙到深夜', '忙到半夜'],
  ['晚点', '误点', '延误', '没赶上', '迟到'],
  ['表扬', '夸奖', '夸我', '夸你', '称赞', '受到肯定'],
  ['生日', '生辰', '出生日期', '哪天出生', '过生'],
  ['称呼', '小名', '昵称', '叫我', '我叫什么', '我的名字', '名字叫', '怎么叫我'],
  [
    '住在',
    '居住',
    '我住',
    '搬到',
    '搬来',
    '搬去',
    '搬家',
    '搬到了',
    '哪座城市',
    '住哪',
    '现居',
    '定居',
    '住的城市',
    '生活在哪',
  ],
  ['忌口', '不爱吃', '过敏', '不能吃', '不吃', '不碰', '讨厌吃'],
  ['喜欢吃', '爱吃', '最爱吃', '吃什么', '想吃', '爱吃的', '最爱的食物', '爱吃啥'],
  ['喜欢喝', '爱喝', '喝什么', '想喝', '饮料', '饮品', '喝点啥', '喝啥'],
  ['约定', '说好', '答应', '约好', '承诺', '说定', '约了', '约在哪', '别忘', '答应过', '约会'],
  ['失眠', '睡不着', '没睡好', '睡不好', '一夜没睡'],
  ['考试', '备考', '应试', '考完', '考得', '成绩', '复习'],
  ['看病', '复诊', '去医院', '就诊', '门诊'],
  ['上班', '工作', '职业', '岗位', '入职', '跳槽'],
  ['猫咪', '小猫', '猫猫', '我家猫', '我家的猫', '养的猫'],
  ['狗狗', '小狗', '我家狗', '我家的狗', '养的狗'],
  ['海洋馆', '水族馆', '海底世界'],
  ['毕业', '毕业典礼', '毕业照', '离校'],
  ['看电影', '电影院', '看影片', '观影'],
  ['辞职', '裸辞', '离职', '辞掉工作'],
  ['定居', '搬家', '搬到', '搬去', '搬来', '搬完', '现居'],
]
export function cues(text) {
  const s = String(text || '')
    .normalize('NFKC')
    .toLowerCase()
  const out = new Set(words(s).filter((w) => !weak.has(w) && (w.length > 1 || /\d/.test(w))))
  meanings.forEach((g, i) => {
    if (g.some((x) => s.includes(x))) out.add('~' + i)
  })
  return out
}
export const asksPast = (q) =>
  /以前|之前|曾经|记得|记不记|上回|说过|上次|那次|那天|当年|那时候|当时|约好|昨天|前天|上周|上个?月|去年|原来|从前|最初|第一次|哪天|什么时候|后来|当初/.test(
    q,
  )
export const pastValue = (q) =>
  /(?:以前|之前|最初|原来|过去|当初|从前|曾经|那时|当时|上一个|老家|搬家前|原先|最早)/.test(q) &&
  !/(?:现在|如今|目前|还是|还在|仍然|还叫)/.test(q)
// Normalize only numerals adjoining calendar units. The evidence remains verbatim.
function calendarWords(q) {
  const digits = '零一二三四五六七八九'
  return String(q)
    .normalize('NFKC')
    .replace(/半个?月(?:以|之)?(前|后)/g, '15天$1')
    .replace(/([一二两三四五六七八九十零〇]{1,4})(?=(?:个)?(?:年|月|号|日|天|周|星期|礼拜))/g, (v) => {
      const s = v.replaceAll('两', '二').replaceAll('〇', '零')
      if (s.includes('十')) {
        const [a, b] = s.split('十')
        return String((a ? digits.indexOf(a) : 1) * 10 + (b ? digits.indexOf(b) : 0))
      }
      return [...s].map((x) => digits.indexOf(x)).join('')
    })
}
export function dateSpan(q, now = Date.now()) {
  q = calendarWords(q)
  const local = new Date(now)
  const make = (offset = 0) => new Date(local.getFullYear(), local.getMonth(), local.getDate() + offset)
  const range = (d, n = 1) => {
    const end = new Date(d)
    end.setDate(d.getDate() + n)
    return [+d, +end]
  }
  const offset = q.match(/(\d{1,4})(?:个)?(天|日|周|星期|礼拜|月|年)(?:以|之)?(前|后)/)
  if (offset) {
    const num = Number(offset[1])
    if (num > 0 && num <= 1000) {
      const sign = offset[3] === '前' ? -1 : 1
      const delta = num * sign
      if (offset[2] === '月' || offset[2] === '年') {
        const i = local.getMonth() + delta * (offset[2] === '月' ? 1 : 12)
        return range(
          new Date(
            local.getFullYear(),
            i,
            Math.min(local.getDate(), new Date(local.getFullYear(), i + 1, 0).getDate()),
          ),
        )
      }
      return range(make(delta * (/天|日/.test(offset[2]) ? 1 : 7)))
    }
  }
  const relative = q.match(/大前天|前天|昨天|昨晚|今天|今晚|明天|明晚|后天|大后天/)
  if (relative)
    return range(
      make(
        { 大前天: -3, 前天: -2, 昨天: -1, 昨晚: -1, 今天: 0, 今晚: 0, 明天: 1, 明晚: 1, 后天: 2, 大后天: 3 }[
          relative[0]
        ],
      ),
    )
  const wk = q.match(/(上上|上|本|这|下)(?:个)?(?:周|星期|礼拜)([一二三四五六天日末])?/)
  if (wk) {
    const base = 7 * { 上上: -2, 上: -1, 本: 0, 这: 0, 下: 1 }[wk[1]] - ((local.getDay() + 6) % 7)
    const i = wk[2] === '末' ? 5 : '一二三四五六天日'.indexOf(wk[2])
    return range(make(base + Math.max(0, Math.min(i, 6))), wk[2] === '末' ? 2 : i < 0 ? 7 : 1)
  }
  const dated = (y, m, d) => {
    const valid = new Date(y, m - 1, d)
    return valid.getMonth() === m - 1 && valid.getDate() === d ? range(valid) : undefined
  }
  const namedMonth = q.match(/(上上|上|本|这|下)个?月(\d{1,2})[日号]/)
  if (namedMonth) {
    const month = new Date(
      local.getFullYear(),
      local.getMonth() + { 上上: -2, 上: -1, 本: 0, 这: 0, 下: 1 }[namedMonth[1]],
      1,
    )
    return dated(month.getFullYear(), month.getMonth() + 1, +namedMonth[2])
  }
  const namedYear = q.match(/前年|去年|今年|明年/)
  const year = local.getFullYear() + ({ 前年: -2, 去年: -1, 今年: 0, 明年: 1 }[namedYear?.[0]] || 0)
  const explicit = q.match(
    /(?:(20\d{2})[年./-])?(\d{1,2})月(\d{1,2})[日号]?|(?:(20\d{2})[-/.])(\d{1,2})[-/.](\d{1,2})(?!\d)/,
  )
  if (explicit) {
    const m = +(explicit[2] || explicit[5]),
      d = +(explicit[3] || explicit[6]),
      y = +(explicit[1] || explicit[4] || year)
    return dated(y, m, d)
  }
  const calendar = q.match(/(?:(20\d{2})年)?(\d{1,2})月(?![前后\d])/)
  if (calendar) {
    const y = +(calendar[1] || year),
      m = +calendar[2]
    if (m >= 1 && m <= 12) return [+new Date(y, m - 1, 1), +new Date(y, m, 1)]
    return
  }
  const month = q.match(/(上|本|这|下)个?月/)
  if (month) {
    const i = local.getMonth() + { 上: -1, 本: 0, 这: 0, 下: 1 }[month[1]]
    return [+new Date(local.getFullYear(), i, 1), +new Date(local.getFullYear(), i + 1, 1)]
  }
  const numericYear = q.match(/(20\d{2})年/)
  if (namedYear || numericYear) {
    const y = +(numericYear?.[1] || year)
    return [+new Date(y, 0, 1), +new Date(y + 1, 0, 1)]
  }
}
export function subjectSlot(text) {
  const s = norm(text)
  if (/(?:以前|之前|原来|曾经|当年|原先)/.test(s) && !/(?:现在|如今|目前|已经|不再|改成|搬到)/.test(s))
    return ''
  if (
    /(?:住院|住校|住店|出差|旅行|旅游|短住|酒店|暂住|民宿|旅馆|打算搬|计划搬|准备搬|想搬|要搬|明天搬|下周搬)/.test(
      s,
    )
  )
    return ''
  if (
    /(?:下个?月|下周|下星期|明年|后天|未来|月底要|准备|计划|预计|打算|想要|将要|将会|可能|如果|考虑|也许|之后要).{0,15}(?:住在|搬[去来到家]|定居)/.test(
      s,
    )
  )
    return ''
  if (
    /^(?:我|本人).{0,18}(?:前|昨天|前天|上周[一二三四五六日天]|号|日)(?:刚|已经|就)?(?:从.{1,14})?搬(?:家)?(?:到|来|去)/.test(
      s,
    )
  )
    return '居住地'
  if (
    /(?:我(?:刚|刚刚|已经|现在|目前|最近)?从.{1,15}搬(?:到|来|去)|我(?:目前|现在|已经|如今|一直|刚刚|刚|还|家)?(?:住在|住到|住|搬到|搬去|搬来|现居|定居)|^(?:已|已经|刚|刚刚)?(?:住在|现居|搬到|搬来|搬去|定居|现在住|目前住)|搬家到)/.test(
      s,
    )
  )
    return '居住地'
  if (/(?:我家的?|我的|那只|小)?(?:猫猫?|狗狗?|小狗|小猫|宠物)(?:的名字)?(?:叫|改名)/.test(s)) return ''
  if (
    /^(?:昵称是|昵称为|称呼为|希望被叫|名字是|我叫|我现在叫|我改名叫|(?:以后|以后都|请|请以后|现在|记得|你可以|直接|就|以后请|以后就|以后你就|请你)?叫我|我的(?:昵称|名字|小名)(?:是|叫|改成))/.test(
      s,
    )
  )
    return '称呼'
  if (/^(?:(?:我的?)?生日(?:是|在|为)|我出生于)/.test(s)) return '生日'
  if (/^(?:职业是|职业为|我的职业是|我现在的职业是|我目前的工作是)/.test(s)) return '职业'
  const specific = s.match(
    /(?:最喜欢的|最爱的)(饮料|水果|颜色|食物|游戏|花|电影|歌手|角色|运动|书|歌|甜品)(?:是|换成|改成)/,
  )
  if (specific) return '最爱/' + specific[1]
  const taste = s.match(
    /(?:我|以后我|现在我)?(?:现在|一直|已经|真的|以后|从来)?(?:不再|不太|很|特别|不|依然|还是|再也不)?(?:喜欢|爱)(?:吃|喝)?([\p{L}\p{N}]{2,12}?)(?:了|啦|哦|呀|呢|的)?$/u,
  )
  if (taste && !/和|或者|还有|因为|但|只是|只要|而且|改成|改为|换成/.test(taste[1])) return '偏好/' + taste[1]
  return ''
}
export function requestedSlot(q) {
  if (/住哪|住的|我住|现居|居住|搬家|搬到|搬去|哪座城市|哪个城市|定居|家在哪/.test(q)) return '居住地'
  if (
    /(?:我(?:现在|原来|本来|以前|到底)?叫什么|称呼我|怎么称呼|叫我|我的名字|我是谁|我的昵称)/.test(q) &&
    !/猫|狗|宠物/.test(q)
  )
    return '称呼'
  if (/生日|出生日期|过生(?:日|$)|哪天出生/.test(q)) return '生日'
  if (/职业|做什么工作|工作是什么/.test(q)) return '职业'
  return ''
}
export const polarity = (s) =>
  /讨厌|不爱|不再|不能|没有|从不|不吃|不喝|不喜欢|不太喜欢|别再|不要|不想|不叫|忌口|过敏/.test(s)
export function closeEnough(a, b) {
  if (norm(a) === norm(b)) return true
  if (polarity(a) !== polarity(b) || JSON.stringify(a.match(/\d+/g)) !== JSON.stringify(b.match(/\d+/g)))
    return false
  const core = (s) =>
    norm(s)
      .replace(/^(?:我|本人)(?:现在|目前|一直|还是|仍然|也|真的|非常|特别|很|最)?/, '')
      .replace(/^(?:喜欢|爱)(?:吃|喝)/, '喜')
      .replace(/(?:啦|了|呀|哦|呢)$/, '')
  return (
    core(a) === core(b)
  )
}
