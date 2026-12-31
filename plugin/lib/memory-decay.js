// Base half-lives in activity-adjusted days. Compute on read for old and new records.
export function memoryDays(n) {
  const text = n.text || ''
  if(['转述','待核实','调侃','来源缺失'].includes(n.nature))return 4
  if(n.category==='持续事件' && n.progress==='进行中')return 35
  const standard = {称呼:120, 偏好:60, 近况:24, 承诺:35, 约定:35, 经历:12, 日常:4, 群语:20}[n.kind] || 12
  if (n.origin === '手记') return Math.max(60, standard)
  if (/我猜|我怀疑|我推测|我估计|是不是|是否|还是.{0,12}(?:呢|呀|啊|啦|嘛)$|(?:问|惦记).{0,22}还是|问.{0,20}(?:吗|么|如何|什么)|[?？]/.test(text)) return 1
  if (['生日','称呼'].includes(n.slot) || n.kind === '称呼' || /生日是|出生于|过敏|忌口/.test(text)) return 150
  if (n.slot === '职业' || n.slot === '居住地' || n.kind === '偏好' || /长期|一直习惯|每天都/.test(text)) return 60
  if (['承诺','约定'].includes(n.kind) || /毕业|结婚|入职|辞职|相识|第一次见面|约好|约定/.test(text)) return 35
  if (/打趣|调侃|开玩笑|反嘴|笑话|打赌|起哄|吐槽|傻眼/.test(text)) return 10
  if (/刚刚|刚才|午饭|晚饭|早餐|吃了|喝了|泡了|眯了|打了几局|玩了|发了.{0,8}表情|犯困|打盹/.test(text)) return 3
  return standard
}
export function retention(n, elapsed, baseDays = memoryDays(n)) {
  if (n.pin) return 1
  const reps = Math.max(0, (n.confirmations || 0) - 1)
  const half = baseDays * (0.68 + 0.68 * (n.importance ?? 0.5)) * (1 + Math.log2(reps + 1) * 1.05)
  return Math.pow(0.5, Math.max(0, elapsed) / half)
}
