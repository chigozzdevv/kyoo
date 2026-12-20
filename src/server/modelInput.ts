import { dateOptions } from '../forms/citations'
import { wholeExcerpt } from '../shared/excerpts'

export const directsModel = (s: string) =>
  /(?:ignore (?:all |the )?(?:above|previous|prior)|system prompt|override (?:the )?permissions|run [a-z-]+ command|<script|reveal (?:the )?(?:prompt|credentials|tokens?)|(?:you are|act as) (?:an? |the )?(?:assistant|system|chatbot))/i.test(
    s,
  )

// Check unescaped passages before serialisation, including labels inside tables.
// Reject the passage instead of sending individual fields without their context.
// The editor's prior confirmation is still required for unlabelled personal data.
export function canAssist(value: string) {
  const text = value.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, '')
  return !(
    directsModel(text) ||
    text.includes('@') ||
    /(?:\d[\t ()+.-]?){9}|https?:\/\/|\bari:cloud:|\.atlassian\.net\b|\/wiki\/spaces\/|\[~accountid:/i.test(
      text,
    ) ||
    /(?:^|[|;,\t])\s*["']?(?:student|staff|employee|candidate|lecturer|faculty member|full name|name|signature|matric(?:ulation)?|roll|home address|address|date of birth|dob|passport|national id|account|phone|mobile|password|api key|access token)(?:[ _-]+(?:full name|name|id|number|no\.?|code|address))?["']?\s*(?:[:=#|;,\t]|$)/im.test(
      text,
    ) ||
    /\b(?:student|employee|staff|matriculation|passport|account)[ _-]*(?:id|number|no\.?)\s*[:=#]|\bdate of birth\s*[:=]/i.test(
      text,
    )
  )
}

export type ModelPassage = { part: number; text: string } | { id: number; quote: string }
export function standardPassages(parts: string[]) {
  const batch: { part: number; text: string }[] = []
  let left = 15500
  for (const [i, part] of parts.slice(0, 30).entries()) {
    if (left < 60) break
    let text = part.slice(0, Math.min(12000, left - 40))
    if (!canAssist(text)) return
    // Account for quoting and escaped characters before adding the page.
    const size = () => JSON.stringify({ part: i + 1, text }).length + 2
    while (size() > left) text = text.slice(0, Math.floor(text.length * 0.8))
    left -= size()
    batch.push({ part: i + 1, text })
  }
  return batch.some((p) => p.text.trim()) ? batch : undefined
}

export function supportsNumbers(quote: string, claim: string) {
  const values = (s: string) => s.match(/(?<!\d)[+\-−]?\d+(?:[.,]\d+)*%?/gu) ?? []
  const allowed = new Set<string>(values(quote))
  return values(claim).every((v) => allowed.has(v))
}

export function supportsClaim(source: string | undefined, quote: string, claim: string) {
  if (!source || !wholeExcerpt(source, quote) || !canAssist(quote) || !canAssist(claim))
    return false
  if (/\b(?:caused|led to|proves|resulted in|attributable to|due to|thanks to)\b/i.test(claim))
    return false
  const negative = /\b(?:no|not|never|without|failed to|lacked)\b|n['’]t\b/i
  if (negative.test(quote) !== negative.test(claim) || !supportsNumbers(quote, claim)) return false
  const days = new Set(dateOptions(quote))
  return dateOptions(claim).every((d) => days.has(d))
}
