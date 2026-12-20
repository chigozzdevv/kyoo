// Preserve the grouping of amounts before normalising other whitespace.
export const joinThousands = (s: string) => s.replace(/(?<=\d)[\u00a0\u202f](?=\d{3}\b)/gu, '')

// A quotation may omit surrounding sentences but cannot clip a word, sign,
// fractional part, percentage, or a component of a date into a different fact.
// The caller chooses the whitespace and Unicode normalisation for its source.
export function wholeExcerpt(source: string, quote: string) {
  if (!quote.trim()) return false
  const first = quote.trimStart()
  const last = quote.trimEnd()
  const wordStart = /^[\p{L}\p{N}\p{M}_]/u.test(first)
  const wordEnd = /[\p{L}\p{N}\p{M}_]$/u.test(last)
  const numericStart = /^\d/u.test(first)
  const numericEnd = /\d$/u.test(last)
  for (let i = source.indexOf(quote); i >= 0; i = source.indexOf(quote, i + 1)) {
    const end = i + quote.length
    const before = source.slice(Math.max(0, i - 8), i)
    const after = source.slice(end, end + 8)
    if (wordStart && !/^\s/.test(quote) && /[\p{L}\p{N}\p{M}_]$/u.test(before)) continue
    if (wordEnd && !/\s$/.test(quote) && /^[\p{L}\p{N}\p{M}_]/u.test(after)) continue
    if (/\d[.,/-]$/.test(last) && /^\d/.test(after)) continue
    if (/^\d/.test(first) && /(?:^|[^\d])\.$/.test(before)) continue
    if (numericStart && /(?:[+−-]\s*|\d[.,/]|\d[\u00a0\u202f])$/.test(before)) continue
    if (numericEnd && /^(?:[.,/-]\d|\s*[%‰]|[\u00a0\u202f]\d{3}\b)/.test(after)) continue
    return true
  }
  return false
}
