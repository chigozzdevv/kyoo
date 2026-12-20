import { verifyExcerpt } from '../forms/citations'
import { creatable, requireJira } from '../integrations/jira'
import { rawSource, verifyCurrent } from '../integrations/sources'
import { today } from '../shared/access'
import { cleanDelivery } from '../shared/delivery'
import { changed, ensure, permit } from '../shared/errors'
import type { Finding } from '../shared/follow'
import { isActive } from '../shared/review'
import { revKey } from '../shared/source'
import { allow, mayDecide } from './authority'
import type { Active } from './context'
import { stamp } from './decisions'
import { acceptedReply, type LoadedCase } from './docket'
import { outward } from './fileChecks'
import { correctiveFor, dueWithin } from './followChecks'
import { type Action, openFinding } from './inspections'
import { receive } from './officialRecord'
import { syncAfterSave } from './requests'
import { extract } from './text'
import { askForRecord } from './workflow'

export async function assignCorrection(c: Active, v: LoadedCase, a: Action<'assign'>, op: string) {
  allow(c, 'lead')
  const item = openFinding(v.state.f, a.finding)
  dueWithin(a.due, item.deadline, v.state.day)
  ensure(a.note.length >= 4, 'Tell the contributor what evidence is requested.')
  if (item.work) {
    const old = correctiveFor(item, v.work)
    ensure(
      !isActive(old),
      'An assignment is still open for this finding. Check Requests.',
      'changed',
    )
    if (old.phase === 'closed') {
      ensure(
        a.replace,
        'Explain why a replacement is needed. The previous approval will remain in history.',
      )
      v.row.data.corrections = [...(v.row.data.corrections ?? []), stamp(c.actor, a.replace)]
    }
  }
  await creatable(c, a.assigned)
  const w = askForRecord(v.row.data, v.row.id, a, c, op, item.id)
  w.project = c.cfg.project
  w.issueType = c.cfg.issueType
  item.work = w.id
  delete item.approval
  return syncAfterSave(c, v.row, w, 'Assigned corrective evidence', op)
}
export async function readyCorrection(c: Active, v: LoadedCase, item: Finding) {
  const w = correctiveFor(item, v.work)
  const proof = acceptedReply(w)
  ensure(
    proof,
    'Review and approve the corrective evidence in Requests, then confirm Jira completion.',
  )
  const round = w.rounds.find(
    (t) => t.review?.decision === 'accepted' && revKey(t.proof) === revKey(proof),
  )
  ensure(round?.review && w.jira && !w.withdrawn, 'Verify the accepted reply in Jira.')
  await requireJira(c, v.row.id, w)
  const raw = await rawSource(c, proof)
  ensure(proof.kind === 'file', 'Provide a final file for delivery.')
  await outward(raw.title, raw.bytesData, v.saved.data.edition.code)
  return { w, proof, round, author: raw.author, raw }
}
export async function approveCorrection(c: Active, v: LoadedCase, a: Action<'approve'>) {
  allow(c, 'reviewer')
  const item = openFinding(v.state.f, a.finding)
  ensure(item.work === a.work, changed, 'changed')
  const { proof, round, author, raw } = await readyCorrection(c, v, item)
  mayDecide(c, c.cfg.separate, round.actor)
  mayDecide(c, c.cfg.separate, author)
  ensure(
    cleanDelivery(a.body),
    'Keep internal links, work items and reviewer notes out of the external response.',
  )
  ensure(
    !v.state.abet || !/(?:https?:\/\/|www\.)/i.test(a.body),
    'Use a self-contained ABET response without external links.',
  )
  if (v.state.abet) {
    const pdf = await extract(raw.title, raw.bytesData)
    verifyExcerpt(pdf.parts.join('\n'), a.body)
  }
  await verifyCurrent(c, [proof])
  item.approval = { ...stamp(c.actor, a.reason), work: a.work, body: a.body, proof }
}
export async function recordResponse(c: Active, v: LoadedCase, a: Action<'respond'>) {
  allow(c, 'officer')
  permit(v.guide.officer === c.actor)
  const item = openFinding(v.state.f, a.finding)
  const { w, proof } = await readyCorrection(c, v, item)
  const approval = item.approval
  ensure(
    approval &&
      approval.work === w.id &&
      revKey(approval.proof) === revKey(proof) &&
      approval.proof.sha === proof.sha,
    'Recheck the response text and approve this exact attachment before recording the receipt.',
  )
  const report = v.state.f.reports.find((x) => x.id === item.report)
  ensure(report, 'Open the original request before recording delivery.')
  ensure(
    a.delivery.receipt.date >= today(c.cfg.zone, approval.at) || a.delivery.receipt.alreadySent,
    'For an existing delivery, confirm that the same files were sent outside Kyoo.',
  )
  item.response = await receive(c, v, a.delivery, report.received, [proof], true)
  await requireJira(c, v.row.id, w)
}
