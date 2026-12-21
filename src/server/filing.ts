import { dateOptions } from '../forms/citations'
import { today } from '../shared/access'
import { normalized } from '../shared/directory'
import { ensure } from '../shared/errors'
import { isReceiptFile } from '../shared/selection'
import { extension, type Proof, revKey } from '../shared/source'
import type { Enclosure, Packet, Receipt } from '../shared/submission'

export function officer(p: Packet, actor: string) {
  ensure(
    p.approval && p.prepared && p.enclosures?.length && p.guide,
    'Approve a complete package before handoff.',
  )
  ensure(
    p.guide.officer === actor,
    'The assigned officer must check and confirm this package.',
    'access',
  )
  ensure(!p.receipt, 'A receipt is already on file. Record any correction separately.')
  return p.guide
}
export function deliveryFiles(p: Packet, actor: string): Enclosure[] {
  const guide = officer(p, actor)
  ensure(
    p.enclosures && p.sign && p.sign.actor === actor,
    'The officer must verify the final files first.',
  )
  const signed = p.sign.proof
  if (p.prepared?.kind === 'form')
    ensure(
      signed && p.sign.mode === 'Signed' && p.sign.compared === p.prepared.pages,
      'Obtain and check the signed form before handoff.',
    )
  ensure(!guide.copies || guide.printed, 'Confirm the required printed copies first.')
  return p.enclosures.map((e, i) =>
    i === 0 && signed ? { ...e, proof: signed, name: e.name.replace(/\.pdf$/i, '-signed.pdf') } : e,
  )
}

// Suggestions only. Re-read and verify the exact revision when the officer submits.
export function receiptFields(text: string, email = false) {
  const dates = dateOptions(text)
  const pattern = email
    ? /^message-id:\s*<?([^\s<>]{3,200})>?[ \t]*$/gim
    : /\b(?:reference(?:\s+(?:no\.?|number|id))?|receipt\s+(?:no\.?|number|id)|confirmation\s+(?:number|id))\s*[:#]?\s*([a-z0-9][a-z0-9._/-]{2,199})(?=\s|$|[,;])/gi
  const refs = new Set<string>()
  for (const match of text.matchAll(pattern)) {
    const ref = match[1].replace(/[.]+$/, '')
    if (email || (/\d/.test(ref) && !dateOptions(ref).length)) refs.add(ref)
  }
  return {
    date: dates.length === 1 ? dates[0] : undefined,
    reference: refs.size === 1 ? [...refs][0] : undefined,
  }
}
export function confirmReceipt(
  input: Pick<Receipt, 'date' | 'reference' | 'observed'>,
  proof: Proof,
  title: string,
  text: string,
  files: Proof[],
  zone: string,
  now = Date.now(),
) {
  ensure(
    proof.kind === 'file' && !files.some((f) => revKey(f) === revKey(proof) || f.sha === proof.sha),
    'Supply separate proof of the completed handoff.',
  )
  ensure(input.date <= today(zone, now), 'A receipt cannot be dated in the future.')
  const ext = extension(title)
  ensure(isReceiptFile(proof.kind, title), 'Use an email, PDF, text confirmation or screenshot.')
  const bad =
    /\b(?:draft|preview|outbox|unsent|failed|failure|denied|rejected|undeliverable|cancelled|pending|unsuccessful|not (?:yet )?(?:sent|submitted|delivered|accepted|received|complete)|ready to submit|upload error|simulation|simulated)\b/i
  ensure(
    !/^x-unsent:\s*1\b/im.test(text) &&
      !bad.test([title, text, input.reference, input.observed].join('\n').replace(/[_-]/g, ' ')),
    'A draft, preview or unsuccessful attempt is not a receipt. Attach the successful confirmation.',
  )
  ensure(normalized(input.reference).length >= 3, 'Record the reference issued for this handoff.')
  const image = ['jpg', 'jpeg', 'png'].includes(ext)
  const evidence = image ? input.observed : text
  ensure(evidence.trim().length >= 10, 'Supply readable proof of the actual handoff.')
  const reference = normalized(input.reference)
  ensure(
    (' ' + normalized(evidence) + ' ').includes(' ' + reference + ' '),
    'The reference was not found in the confirmation. Check the reference or attach the correct proof.',
  )
  ensure(
    /\b(?:sent|receipt|received|delivered|accepted|submitted|submission confirmed|confirmation|acknowledged|filed|lodged|successfully uploaded)\b/i.test(
      evidence,
    ) ||
      (ext === 'eml' && /^message-id:/im.test(text) && /^(?:received|delivered-to):/im.test(text)),
    'Check that the proof confirms an actual delivery.',
  )
  ensure(
    dateOptions(evidence).includes(input.date),
    'Use the date on the confirmation. For a screenshot, transcribe the date and reference in the verification note.',
  )
}
