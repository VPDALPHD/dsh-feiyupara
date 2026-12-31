import { capturePrefix } from './cache-diagnostics.js'
import { fitPrompt } from './budget.js'
import { measuredJson, normalizeUsage } from './usage.js'
import { check, clean } from './config.js'
import { mediaType } from './store.js'

export function endpoint(previous, values, kind = 'vector') {
  const vision = kind === 'image' || kind === 'wake'
  const action = vision ? '/chat/completions' : '/embeddings'
  const model = clean(values.model ?? previous.model, 160)
  let base = clean(values.base ?? previous.base, 600).replace(/\/+$/, '')
  if (base.toLowerCase().endsWith(action)) base = base.slice(0, -action.length)
  if (base) {
    let u
    try {
      u = new URL(base)
    } catch {}
    check(
      u &&
        !u.username &&
        !u.password &&
        !u.search &&
        !u.hash &&
        (u.protocol === 'https:' ||
          (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))),
      'Base URL 请填 HTTPS 地址，本机服务可用 http://127.0.0.1',
    )
    base = u.href.replace(/\/+$/, '')
  }
  const key = values.clear
    ? ''
    : clean(values.key, 4096) || (base === previous.base ? previous.key || '' : '')
  check(!/[\r\n]/.test(key), 'API Key 不应包含换行')
  return { base, key, model }
}

export async function requestJson(target, kind, body, signal) {
  const vision = kind === 'image' || kind === 'wake'
  const title = kind === 'wake' ? '预判模型' : vision ? '图像服务' : '向量服务'
  check(target.base && target.model, '请先配置' + title)
  const stop = AbortSignal.any([signal, AbortSignal.timeout(vision ? 65000 : 30000)].filter(Boolean))
  try {
    const r = await fetch(target.base + (vision ? '/chat/completions' : '/embeddings'), {
      method: 'POST',
      redirect: 'error',
      headers: {
        'content-type': 'application/json',
        ...(target.key ? { Authorization: 'Bearer ' + target.key } : {}),
      },
      body: JSON.stringify(body),
      signal: stop,
    })
    if (!r.ok) {
      await r.body?.cancel()
      throw Error(
        title +
          '返回 HTTP ' +
          r.status +
          (r.status === 401 ? '，请检查 API Key' : r.status === 404 ? '，请核对 Base URL 和模型名' : ''),
      )
    }
    const chunks = []
    let size = 0
    for await (const b of r.body) {
      size += b.length
      check(size < 16 * 1024 * 1024, title + '响应超过限制')
      chunks.push(b)
    }
    return JSON.parse(Buffer.concat(chunks))
  } catch (e) {
    signal?.throwIfAborted()
    if (stop.aborted) throw Error(title + '响应超时')
    if (e.message?.startsWith(title)) throw e
    throw Error(title + '请求失败，请检查地址和响应格式')
  }
}
export async function readImage(c, request, db) {
  request={...request,...fitPrompt({...request,limit:2300})}
  const { system, images, signal, historyMessages = [] } = request
  let input = request.input
  check(images.length > 0 && images.length <= 3, '一次最多使用三张静态图')
  const parts = images.map((data) => {
    const mime = mediaType(data)
    check(mime, '图片不可用')
    return {
      type: 'image_url',
      image_url: { url: 'data:' + mime + ';base64,' + Buffer.from(data).toString('base64') },
    }
  })
  if (request.selfReference && images.length < 3) {
    const ref = await request.selfReference(images)
    if (ref) {
      parts.push({type:'image_url',image_url:{url:'data:'+mediaType(ref.bytes)+';base64,'+ref.bytes.toString('base64')}})
      input += '\n'+ref.hint
    }
  }
  const prior = Array.isArray(historyMessages)
    ? historyMessages
        .map((m) => ({
          role: m.role,
          content: typeof m.content === 'string' ? m.content : m.content?.map?.((p) => p?.text || '').join('') || '',
        }))
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content)
    : []
  const response = await measuredJson(db, {kind:'标注', ...request, apiRoute:true,
    prefix:capturePrefix({system,messages:[...prior,{role:'user',content:[{type:'text',text:input},...parts]}]})}, c.imageModel, ()=>requestJson(
    { base: c.imageBase, key: c.imageKey, model: c.imageModel },
    'image',
    {
      model: c.imageModel,
      stream: false,
      max_tokens: 2300,
      messages: [
        { role: 'system', content: system },
        ...prior,
        {
          role: 'user',
          content: [{ type: 'text', text: input }, ...parts],
        },
      ],
    },
    signal,
  ))
  const text = response.choices?.[0]?.message?.content
  check(typeof text === 'string' && text.trim(), '图像服务没有返回正文')
  const usage = normalizeUsage(response.usage, true)
  return {
    seen: images.length,
    text,
    userText: request.input,
    tokens: usage.total ?? 0,
    inputTokens: usage.input ?? usage.total ?? 0,
  }
}
