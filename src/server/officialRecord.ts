import { checkHome } from '../integrations/setup'
import { rawSource, readSource, verifyCurrent } from '../integrations/sources'
import { today } from '../shared/access'
import { ensure } from '../shared/errors'
import type { AuthorityInput, Delivery } from '../shared/follow'
import type { Proof } from '../shared/source'
import type { Active } from './context'
import type { LoadedCase } from './docket'
import { confirmReceipt } from './filing'
import { checkReuse, referenceFor } from './followChecks'
import type { Action } from './inspections'

export async function authorityRecord(c: Active, input: AuthorityInput) {
  ensure(
    input.source.kind !== 'jira',
    'Use a versioned Confluence record or attach a restricted copy.',
  )
  const doc = await readSource(c, input.source)
  return { doc, source: referenceFor(input, doc) }
}
export async function historical(c: Active, proof: Proof) {
  const copy = await rawSource(c, proof, true)
  ensure(
    copy.proof.sha === proof.sha,
    'This copy differs from the approved version. Restore the original.',
  )
}
export async function receive(
  c: Active,
  v: LoadedCase,
  delivery: Action<'respond'>['delivery'],
  earliest: string,
  other: Proof[],
  response = false,
): Promise<Delivery> {
  const { receipt } = delivery
  ensure(
    receipt.date >= earliest,
    'Use a delivery date on or after the corresponding request or decision.',
  )
  const home = await checkHome(c.cfg, c.actor)
  ensure(
    delivery.proof.kind === 'file' && delivery.proof.page === home.id,
    'Attach the proof to the restricted evidence page.',
  )
  const source = await readSource(c, delivery.proof)
  const reports = v.state.f.findings.flatMap((f) => (f.response ? [f.response] : []))
  checkReuse(delivery, source.proof.sha, reports, response)
  const existing = new Set(reports.map((x) => x.proof.sha))
  confirmReceipt(
    receipt,
    source.proof,
    source.title,
    source.document.parts.join('\n'),
    [...v.refs.filter((x) => !existing.has(x.sha)), ...other],
    c.cfg.zone,
  )
  await verifyCurrent(c, [source.proof, ...other])
  return { ...receipt, grouped: delivery.grouped, proof: source.proof, ...v.state.stamp }
}
export const onOrAfter = (value: string, earliest: string, c: Active) => {
  ensure(
    value >= earliest && value <= today(c.cfg.zone),
    'Choose the actual date between the earlier record and today.',
  )
}
