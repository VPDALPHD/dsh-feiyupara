import { biliLink } from './bili.js'

const hosts = {
  bilibili:'bilibili.com b23.tv bili2233.cn', douyin:'douyin.com iesdouyin.com',
  kuaishou:'kuaishou.com chenzhongtech.com', xhs:'xiaohongshu.com xhslink.com xhslink.cn',
  weibo:'weibo.com weibo.cn', acfun:'acfun.cn', xiaoheihe:'xiaoheihe.cn heybox.cn',
  twitter:'x.com twitter.com', youtube:'youtube.com youtu.be', instagram:'instagram.com',
  tiktok:'tiktok.com', shipinhao:'weixin.qq.com',
}
export function shareLink(value) {
  let text = String(value || '').slice(0,65536).replace(/\\+\//g,'/').replace(/&amp;|&#38;/g,'&')
    .replace(/\\u00(2f|26|3f|3d|3a)/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))
  if (!/https?:\/\//i.test(text)) {
    try { text = decodeURIComponent(text) } catch {}
  }
  for (const [raw] of text.matchAll(/https?:\/\/[a-z0-9._~%:/?#@!$&*+=-]+/gi)) {
    let u
    try { u = new URL(raw) } catch { continue }
    if (u.username || u.password || u.port || u.pathname === '/') continue
    const site = Object.keys(hosts).find(k=>hosts[k].split(' ').some(h=>u.hostname===h || u.hostname.endsWith('.'+h)))
    if (!site || (site==='shipinhao' && !u.pathname.startsWith('/sph/') && !u.pathname.startsWith('/finder-preview/pages/'))) continue
    u.protocol = 'https:'
    return { site, url: site==='bilibili' ? biliLink(raw)?.url || u.href : u.href }
  }
}

export function shareCard(data) {
  const fields = []
  if (typeof data === 'string') {
    try { data = JSON.parse(data) } catch {}
  }
  if (typeof data === 'object' && data) {
    JSON.stringify(data,(k,v)=>{
      if (typeof v==='string' && /^(jump_?url|qqdocurl|url|web_?url|sourceurl|share_?url|pagepath)$/i.test(k))
        fields.push(v)
      return v
    })
  }
  for (const value of [...fields, typeof data==='string' ? data : JSON.stringify(data)]) {
    const link = shareLink(value)
    if (link) return link
  }
}
