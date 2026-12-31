// The editor and the reply guard share this codec. Each line in cards.bad is
// one example. 「…」 preserves literal punctuation and 」」 escapes a closing quote.
const delimiter = /[\s,，、､。｡．.\/／\\＼；;]/u
const quoted = /^「((?:[^」]|」」)+)」$/u
// A paired placeholder such as “这不是...，是....” is a single example.
// Repeated periods elsewhere may just be mixed list delimiters.
const template = /(?:[.．。]{2,}|…+)\s*[,，]\s*[^,，、､\s/／\\＼；;.。．…]+(?:[.．。]{2,}|…+)/u
const url = /https?:\/\//i

function unique(values) {
  return [...new Set(values.map(s => s.trim()).filter(Boolean))]
}

function splitLine(line, legacy, fromQuote) {
  if (!line) return []
  const whole = quoted.exec(line)
  if (whole) return [whole[1].replaceAll('」」', '」')]
  // Keep old automatic quotations as originally taught. Slash lists and line
  // breaks were already supported on those cards. Never split a web address.
  if (fromQuote) return url.test(line) ? [line] : line.split(/[\/／]+/)
  if (template.test(line)) return [line]
  // Literal examples and URLs take priority over list separators. Preserve a
  // decimal point inside a number, e.g. "3.14". No expression is run as regex.
  const parts = []
  let text = ''
  const flush = () => { if (text) parts.push(text); text = '' }
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (!text && (c === 'h' || c === 'H')) {
      const link = /^https?:\/\/[^\s，、､。｡；]+/i.exec(line.slice(i))?.[0]
      if (link) { parts.push(link); i += link.length - 1; continue }
    }
    if (c === '「' && !text) {
      const end = line.indexOf('」', i + 1)
      if (end > i && (end === line.length-1 || delimiter.test(line[end+1]))) {
        parts.push(line.slice(i+1, end))
        i = end
        continue
      }
    }
    if (delimiter.test(c) && !(/[.．]/u.test(c) && /\d/.test(line[i-1]) && /\d/.test(line[i+1]))) flush()
    else text += c
  }
  flush()
  if (legacy && !/[\/／\\＼]/.test(line)) {
    // Legacy manual cards are ambiguous. Recognize compact lists, not entire
    // sentences with a short incidental clause. Explicit chips bypass guessing.
    if (parts.length <= 1 || parts.some(p => [...p].length < 2 || [...p].length > 6) ||
        (!/[,，、､。｡．.；;]/u.test(line) && !/\p{Script=Han}/u.test(line))) return [line]
  }
  return parts
}

function read(text, legacy, fromQuote) {
  const rows = String(text || '').split(/\r\n?|\n/u)
  return unique(rows.flatMap(s => splitLine(s.trim(), legacy, fromQuote)))
}

export function pastedExamples(text) {
  return read(text, false, false)
}

export function cardExamples(card) {
  const fromQuote = card?.source && !['panel', 'text', 'bundled'].includes(card.source)
  return read(card?.bad, true, fromQuote)
}

export function encodeExamples(values) {
  return unique(values.map(s => s.replace(/[\r\n]+/g, ' '))).map(s =>
    delimiter.test(s) || /[「」]/u.test(s) ? '「' + s.replaceAll('」', '」」') + '」' : s
  ).join('\n')
}

export function displayExamples(card) {
  return cardExamples(card).join(' / ')
}
