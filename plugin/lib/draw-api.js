import { isArkPlan, planModels } from './ark-plan.js'
import { check } from './config.js'
import { checkCodex, codexImage } from './codex-image.js'
import { mediaType } from './store.js'

export const providers = {
  ark: { base: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seedream-5-0-flash-260915' },
  google: { base: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-nano-banana-3' },
  codex: { base: '', model: 'image_gen' },
  openai: { base: 'https://api.openai.com/v1', model: 'gpt-image-2' },
}
const MB = 1024 * 1024
export function imageBytes(bytes) {
  check(bytes.length <= 12 * MB, '单张图片不能超过 12 MB')
  const type = mediaType(bytes)
  check(['image/jpeg', 'image/png', 'image/webp'].includes(type), '需要 PNG、JPG 或 WebP 图片')
  return { type, bytes }
}
export const dataUrl = (img) => 'data:' + img.type + ';base64,' + img.bytes.toString('base64')

async function bounded(response, limit) {
  const parts = []
  let size = 0
  for await (const part of response.body || []) {
    size += part.length
    check(size <= limit, '图片接口响应过大')
    parts.push(part)
  }
  return Buffer.concat(parts)
}
async function request(cfg, path, payload, signal) {
  check(cfg.key, '请填写 API Key')
  const headers =
    cfg.provider === 'google' ? { 'x-goog-api-key': cfg.key } : { authorization: 'Bearer ' + cfg.key }
  if (path === '/interactions') headers['Api-Revision'] = '2026-05-20'
  const options = { headers, signal, redirect: 'error' }
  if (payload) {
    options.method = 'POST'
    if (payload instanceof FormData) options.body = payload
    else {
      headers['content-type'] = 'application/json'
      options.body = JSON.stringify(payload)
    }
  }
  let res
  try {
    res = await fetch(cfg.base + path, options)
  } catch {
    signal.throwIfAborted()
    throw Error('无法连接生图接口，请检查地址和网络')
  }
  const raw = await bounded(res, (payload && res.ok ? 24 : 3) * MB)
  let json
  try {
    json = JSON.parse(raw.toString())
  } catch {}
  const error = json?.error || json?.data?.[0]?.error
  if (!res.ok || error) {
    const code = String(error?.code || '')
      .replaceAll(cfg.key, '')
      .replace(/[^\w.-]/g, '')
      .slice(0, 60)
    const hint = { 401: '密钥无效', 403: '无访问权限', 404: '地址或模型不存在', 429: '额度不足或调用过快' }[
      res.status
    ]
    throw Error(['生图接口 HTTP ' + res.status, hint, code].filter(Boolean).join(' · '))
  }
  check(json, '接口没有返回 JSON，请检查 API 地址')
  return json
}
export async function listModels(cfg, cancel) {
  if (isArkPlan(cfg.provider, cfg.base)) return [...planModels]
  const signal = AbortSignal.any([AbortSignal.timeout(25000), ...(cancel ? [cancel] : [])])
  if (cfg.provider === 'codex') {
    await checkCodex(signal)
    return [providers.codex.model]
  }
  const ids = new Set()
  let path = cfg.provider === 'google' ? '/models?pageSize=100' : '/models'
  for (let i = 0; path && i < 12; i++) {
    const page = await request(cfg, path, null, signal)
    for (const item of page.models || page.data || []) {
      const id = String(item.id || item.name || item.model || '').replace(/^models\//, '')
      const match =
        cfg.provider === 'ark'
          ? /seedream/i
          : cfg.provider === 'google'
            ? /gemini.*image|banana/i
            : /(?:gpt[-_.]?image|chatgpt-image|image-gen)/i
      if (
        id &&
        (match.test(id) || item.supported_apis?.includes?.('images/generations')) &&
        !/embedding|moderation|caption|vision-only/i.test(id)
      )
        ids.add(id)
    }
    path =
      page.nextPageToken && cfg.provider === 'google'
        ? '/models?pageSize=100&pageToken=' + encodeURIComponent(page.nextPageToken)
        : ''
  }
  return [...ids].sort()
}

export async function renderImage(cfg, prompt, refs, cancel) {
  const signal = AbortSignal.any([AbortSignal.timeout(180000), ...(cancel ? [cancel] : [])])
  const model = cfg.model
  check(model, '请先选择生图模型')
  if (refs.length) {
    prompt +=
      '\n请保持参考图中对应人物的外貌特征，按画面要求构图，只输出一幅成品，不要拼贴或展示设定表。\n' +
      refs
        .map((r, i) => {
          const who = r.who.includes('、') ? '同一人物的不同称呼（' + r.who + '）' : r.who
          const outfit = r.outfit.includes('、') ? '可选穿着（' + r.outfit + '），按画面要求选用' : r.outfit
          const details = r.details && '请保留该人物的全部细节（' + r.details + '）'
          return '参考图' + (i + 1) + '：' + [who, outfit, details].filter(Boolean).join('，')
        })
        .join('\n')
  }
  if (cfg.styleEnabled) prompt += '\n\n' + cfg.stylePrompt
  if (cfg.provider === 'codex') {
    const image = await codexImage(prompt, refs, signal)
    return { ...imageBytes(image.bytes), prompt: image.prompt }
  }
  let path = '/images/generations',
    body = { model, prompt, n: 1 }
  if (cfg.provider === 'google' && /nano[-_.]?banana/i.test(model)) {
    path = '/interactions'
    body = {
      model: model.replace(/^models\//, ''),
      store: false,
      input: [
        { type: 'text', text: prompt },
        ...refs.map((r) => ({ type: 'image', mime_type: r.type, data: r.bytes.toString('base64') })),
      ],
    }
  } else if (cfg.provider === 'google') {
    path = '/models/' + encodeURIComponent(model.replace(/^models\//, '')) + ':generateContent'
    body = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            ...refs.map((r) => ({ inlineData: { mimeType: r.type, data: r.bytes.toString('base64') } })),
          ],
        },
      ],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
    }
  } else if (cfg.provider === 'ark') {
    body = { model, prompt, response_format: 'b64_json', size: '2K', watermark: false }
    if (refs.length) body.image = refs.length === 1 ? dataUrl(refs[0]) : refs.map(dataUrl)
  } else if (refs.length) {
    path = '/images/edits'
    body = new FormData()
    body.append('model', model)
    body.append('prompt', prompt)
    body.append('n', '1')
    refs.forEach((r, i) =>
      body.append(
        refs.length === 1 ? 'image' : 'image[]',
        new Blob([r.bytes], { type: r.type }),
        'ref' + (i + 1) + '.' + r.type.split('/')[1],
      ),
    )
  }
  const data = await request(cfg, path, body, signal)
  const part = data.candidates?.[0]?.content?.parts?.find(
    (p) => !p.thought && (p.inlineData || p.inline_data),
  )
  const generated = data.steps
    ?.filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content || [])
    .find((block) => block.type === 'image')
  const b64 =
    generated?.data ||
    data.output_image?.data ||
    data.data?.[0]?.b64_json ||
    part?.inlineData?.data ||
    part?.inline_data?.data
  check(typeof b64 === 'string' && b64.length, '模型未返回图片数据，请检查模型、内容限制或参考图格式')
  return { ...imageBytes(Buffer.from(b64, 'base64')), prompt }
}
