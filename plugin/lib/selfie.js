// Quoted text, sticker descriptions and other people's prompts never confer a request.
// Keep the last photo local to the visible exchange. An unacknowledged send has a UUID.
export function selfieContext(db, m, items, history, active) {
  const own = active ? [] : items.filter((x) => x.uid === m.uid)
  const incoming = own.map((x) => x.rawText ?? x.text).join('\n')
  function picture(row) {
    if (!row?.mine || row.room !== m.room || !/^-?\d+$/.test(row.mid) || row.id <= db.contextStart(m.room))
      return
    const meta = db.detail(row.id)
    if (meta.generated && !meta.memoryHidden && !meta.replyRemoved) return meta
  }
  const last = history.findLast((x) => x.mine)
  const recent = last?.photoCount && Date.now() - last.ts < 15 * 60000 ? picture(last) : null
  const reference = own.findLast((x) => x.ref)?.ref
  const previous = reference ? picture(reference) : recent
  const followingPicture = !!previous && previous.toUid === m.uid
  return { incoming, followingPicture, recentSelfie: recent?.generated === '自拍' }
}

// These cues distinguish a request from a reaction for accounting only. The model
// decides whether to respond and whether to use a photo, a sticker or words.
const decline =
  /只(?:用|发|要|回|说)(?:文字|文本)|只打字|(?:别|不用|不许|不要|不准|禁止|不想|无需|停止|取消).{0,6}(?:拍照|发图|晒照|自拍|照片|相片|生图|画图|(?:发|画|晒).{0,3}图)|(?:别|不要|不用|不许|不准)(?:再)?(?:拍|画)(?:了|啦|哦|$)/
const reported =
  /(?:记不记得|还记得|上次|昨天|刚才|以前|之前|说过|刚刚|要是|如果|假如).{0,15}(?:让你|叫你|请你|要你|拍[了过]|画[了过]|发[了过])|(?:他说|她说|有人说|有人让|有人叫|转发|原文|引用|举例|比如|例如)[：:]?/
const discussion =
  /(?:怎么|为什么|为啥|如何|喜欢|还要你|专门|突然|主动).{0,8}(?:拍|发图|画图)|(?:我|你|他|她|刚)(?:刚|刚刚|之前|昨天)?(?:发|拍|画)(?:给我)?[过了的]|(?:自拍|发图|图片|拍照).{0,8}(?:额度|收费|水印|次数|怎么|多少[钱次]|要钱|功能)|(?:自拍|拍照|画图)(?:过|了|没)/
const speakerAction =
  /(?:(?<![给帮替让为叫请看])我(?:也|正|刚|已经|打算)?(?:在|想|要|来|准备|试着)?|给你|帮你)(?:发|晒|拍|画|自拍)(?!给我)/
const askPhoto =
  /(?:来|发|整|晒|传|给|求|想看|要看|想要|看看|拍)(?![的过了]).{0,12}(?:自拍|照片|相片|靓照|美照|合照|合影|近照|正脸照|生活照|全身照|你.{0,7}的样子|你长(?:啥|什么)样)/
const askArt =
  /(?:^|给我|帮我|替我|请你?|能否|能不能|可以|麻烦你?|让你|再|重新|用.{1,12})画(?!质|风|面|师|板|布|技|室|册|画|[过了的])|(?:画|绘制|生成|重画|重绘)(?:一?[张幅份只个下]|自己|你|我|图)/
const take =
  /(?<!自)(?:拍|照)(?:一?张|一?[个下](?:照|相|图)|照|相)|(?:给我|帮我|请你?|能不能|可以|再|重新|只)(?:拍(?!拍|手|肩|头|个?马屁)|自拍|生图|发图|绘制)|(?:发|来|给|求|整|晒)(?:给我|我)?一?[张幅](?:图|画|照)/
const makePicture =
  /(?:给|帮|替).{1,10}拍一?[张个][吧呀嘛喵~]*$|(?:试试|试下|试一下|测试一下|用一下).{0,10}生图(?:接口|模型)?[吧呀嘛喵~]*$/
const simple =
  /^(?:自拍|拍照|发图|晒照|重画|重拍|重绘|再拍|再画)(?:一?[张个下])?(?:看看|给我看|可以吗|好吗)?[吧呀嘛呢呗吗啦喵~]*$/
const another =
  /^(?:那|给我|再|能不能|请|重新|还想要|还是|就|想|要){0,3}(?:再来|再拍|再画|来|换|补|重来|重抽|重画|重拍|重绘|重新生成)(?:一?[张个次幅下]|个姿势|套衣服|成.{1,18})?(?:看看)?[吧呗嘛呀喵呢~]*$/

export function pictureIntent(raw, followingPicture = false) {
  const text = String(raw || '')
    .normalize('NFKC')
    .replace(/[“「『"][^”」』"\n]*[”」』"]/g, '')
  for (const part of text.split(/[\n,。;!?]+/).reverse()) {
    const line = part.replace(/\s+/g, '').replace(/(?:别|不要|不用)(?:发|写|配)?(?:文字|文本)/g, '')
    if (!line || reported.test(line)) continue
    if (
      decline.test(line) ||
      /\b(?:no|don't send|do not send)\s+(?:an? )?(?:pictures?|photos?|selfies?|images?)\b/i.test(part)
    )
      return 'declined'
    if (discussion.test(line) || speakerAction.test(line)) continue
    if (
      simple.test(line) ||
      askPhoto.test(line) ||
      take.test(line) ||
      makePicture.test(line) ||
      askArt.test(line) ||
      (followingPicture && another.test(line)) ||
      /\b(?:send|show|take|share|draw|generate|make)\b.{0,30}\b(?:selfie|photo|picture|image)\b/i.test(part)
    )
      return 'requested'
  }
  return 'chat'
}

export function spontaneous(offer, choice, ids = choice.ids || []) {
  if (offer.active) return true
  if (offer.requested) return false
  if (choice.selfie) return true
  // An unsolicited self portrait expressed via gen_image shares the allowance.
  if (!offer.room || !choice.prompt) return false
  const aliases = (text) => text.normalize('NFKC').toLowerCase().split('、').filter(Boolean)
  const names = aliases(offer.refs.find((row) => row.self)?.who || offer.selfName || '')
  // Use the cast chosen by drawing.js. Someone else taking a selfie is still
  // a regular picture. Another outfit can have a different id for the same person.
  if (ids.length) {
    const only = ids.length === 1 && offer.refs.find((row) => row.id === ids[0])
    return !!only && aliases(only.who).some((name) => names.includes(name))
  }
  const scene = choice.prompt.normalize('NFKC').toLowerCase()
  return /自拍|\bselfie\b/.test(scene) || names.some((name) => scene.includes(name))
}
