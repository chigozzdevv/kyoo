import { z } from 'zod'
import { present, rawSource, verifyCurrent } from '../integrations/sources'
import { key } from '../shared/access'
import { changed, ensure, permit } from '../shared/errors'
import {
  currentCheck,
  type FollowAction,
  followAction,
  type Monitoring,
  scheduleOf,
} from '../shared/follow'
import { accepted } from '../shared/review'
import { type Proof, revKey } from '../shared/source'
import { allow, mayDecide } from './authority'
import { requireEdition, sourcesOf } from './catalogue'
import { type Active, active, endpoint, mutation } from './context'
import { approveCorrection, assignCorrection, readyCorrection, recordResponse } from './corrective'
import { stamp } from './decisions'
import { checkAccess, docketKey, hosts, type LoadedCase, loadCase } from './docket'
import { currentRules, shortId } from './expectations'
import { outward } from './fileChecks'
import { checkLetter, verifyFindings } from './followChecks'
import {
  type Action,
  addReport,
  exhibitFor,
  issueGrant,
  openFinding,
  revokeGrant,
  runVisit,
  saveOutcome,
  schedule,
} from './inspections'
import { authorityRecord, historical, onOrAfter, receive } from './officialRecord'
import { confirmRetention, recordsOfficer } from './retention'
import { commitReview, loadReview, reviewer } from './reviews'

const label: Record<FollowAction['action'], string> = {
  schedule: 'Scheduled inspection',
  begin: 'Started inspection',
  attend: 'Updated inspection activities',
  show: 'Logged an evidence version shown',
  finish: 'Recorded inspection and exit notes',
  share: 'Approved limited panel access',
  revoke: 'Revoked panel access',
  supplement: 'Recorded an accepted supplement',
  report: 'Recorded sourced findings',
  assign: 'Assigned corrective action',
  approve: 'Approved corrective response',
  respond: 'Recorded response receipt',
  outcome: 'Recorded official decision',
  satisfy: 'Confirmed a condition was met',
  fileReport: 'Recorded report delivery',
  monitor: 'Reviewed recurring obligations',
}
function checkDates(c: Active, p: Monitoring) {
  ensure(
    hosts(c).some((h) => h.id === p.owner),
    'Choose a current university coordinator.',
  )
  ensure(new Set(p.reminders).size === p.reminders.length, 'Enter each reminder offset once.')
}
async function supplemental(c: Active, v: LoadedCase, a: Action<'supplement'>, id: string) {
  allow(c, 'reviewer')
  const { state } = v
  onOrAfter(a.date, state.filed, c)
  ensure(state.rules.includes(a.rule), 'Link the supplement to an applicable criterion.')
  if (a.forRecord) exhibitFor(v.exhibits, a.forRecord)
  const original = await rawSource(c, a.source)
  const proof = original.proof
  ensure(proof.kind === 'file', 'Link an approved, versioned Confluence attachment.')
  ensure(
    !v.exhibits.some((x) => x.proof.sha === proof.sha || revKey(x.proof) === revKey(proof)),
    'This version is already recorded. Open it in the evidence list.',
  )
  if (a.review) {
    const other = await loadReview(c, a.review)
    await requireEdition(c, other.data.edition, await present(c, sourcesOf(other.data.edition)))
    const previous = currentRules(other.data).find(
      (x) =>
        x.approved &&
        x.items.some((i) =>
          accepted(i).some((o) => revKey(o.proof) === revKey(proof) && o.proof.sha === proof.sha),
        ),
    )
    ensure(previous?.approved, 'Select an exact version approved in that review.')
  } else mayDecide(c, c.cfg.separate, original.author)
  const { source } = await authorityRecord(c, a.accepted)
  ensure(source.proof.sha !== proof.sha, 'Attach the separate record accepting this supplement.')
  state.f.supplements.push({
    id,
    reason: a.reason,
    actor: c.actor,
    at: state.stamp.at,
    review: a.review,
    rule: a.rule,
    date: a.date,
    forRecord: a.forRecord,
    proof,
    accepted: source,
  })
  return [proof, source.proof]
}
async function monitor(c: Active, v: LoadedCase, a: Action<'monitor' | 'fileReport' | 'satisfy'>) {
  const f = v.state.f
  const decision = f.outcome
  ensure(decision, 'Record the official decision first.')
  if (a.action === 'fileReport') {
    allow(c, 'officer')
    permit(c.actor === v.guide.officer)
    ensure(decision.report && !decision.report.filed, 'There is no outstanding report.')
    const raw = await rawSource(c, a.report)
    ensure(raw.proof.kind === 'file', 'Attach the exact delivered report.')
    await outward(raw.title, raw.bytesData, v.saved.data.edition.code)
    const delivery = await receive(c, v, a.delivery, decision.date, [raw.proof])
    decision.report.filed = { ...delivery, document: raw.proof }
    return [raw.proof, delivery.proof]
  }
  allow(c, 'lead', 'officer')
  if (a.action === 'satisfy') {
    const condition = decision.conditions[a.index]
    ensure(condition && !condition.met, 'This condition is already resolved or unavailable.')
    onOrAfter(a.date, decision.date, c)
    const { source } = await authorityRecord(c, a.approval)
    condition.met = { ...stamp(c.actor, a.reason), source, date: a.date }
    return [source.proof]
  }
  const last = f.checks.at(-1)?.date ?? decision.date
  onOrAfter(a.date, last, c)
  ensure(a.next > a.date, 'Set the next internal review after this check.')
  ensure(currentCheck(f)?.next !== a.next || a.date !== last, 'This check is already recorded.')
  checkDates(c, a)
  if (a.retentionChecked) {
    permit(recordsOfficer(c, v.guide.officer))
    confirmRetention(v.row.data, c.cfg.retention, a.date)
  }
  const { source } = await authorityRecord(c, a.source)
  const { action: _, ...record } = a
  f.checks.push({ ...record, ...v.state.stamp, source })
  return [source.proof]
}
type Saved = {
  id: string
  version: number
  work?: string
  issue?: string
  visit?: string
  finding?: string
}
async function apply(c: Active, v: LoadedCase, a: FollowAction, op: string): Promise<Saved> {
  const { state, row, exhibits } = v
  const id = shortId([row.id, op, a.action])
  const fresh: Proof[] = []
  let visit: string | undefined
  let finding: string | undefined
  let action = label[a.action]
  if (a.action !== 'revoke') checkAccess(v)
  switch (a.action) {
    case 'schedule': {
      allow(c, 'lead')
      ensure(
        hosts(c).some((h) => h.id === a.plan.host),
        'Select an active host who can read the filed submission.',
      )
      const { source } = await authorityRecord(c, a.notice)
      if (a.visit) action = 'Changed inspection schedule'
      visit = schedule(state, id, a, source, exhibits).id
      fresh.push(source.proof)
      break
    }
    case 'begin':
    case 'attend':
    case 'show':
    case 'finish': {
      const selected = runVisit(state, a, exhibits)
      visit = selected.id
      if (a.action === 'show') await historical(c, exhibitFor(exhibits, a.record).proof)
      if (a.action === 'begin') fresh.push(scheduleOf(selected).notice.proof)
      break
    }
    case 'share': {
      ensure(
        c.cfg.members.some((m) => m.id === a.guest && m.roles.includes('panel')),
        'Select a member of the visiting panel.',
      )
      issueGrant(state, a, exhibits, id)
      visit = a.visit
      break
    }
    case 'revoke':
      revokeGrant(state, a)
      visit = a.visit
      break
    case 'supplement':
      fresh.push(...(await supplemental(c, v, a, id)))
      break
    case 'report': {
      allow(c, 'lead', 'reviewer')
      const { doc, source } = await authorityRecord(c, a.report.source)
      verifyFindings(doc, a)
      const ids = a.report.issues.map((_, i) => shortId([id, i]))
      addReport(state, a, source, id, ids)
      fresh.push(source.proof)
      finding = ids[0]
      break
    }
    case 'assign':
      return assignCorrection(c, v, a, op)
    case 'approve':
      await approveCorrection(c, v, a)
      finding = a.finding
      break
    case 'respond':
      await recordResponse(c, v, a)
      finding = a.finding
      break
    case 'outcome': {
      allow(c, 'lead', 'officer')
      checkDates(c, a.letter)
      const { doc, source } = await authorityRecord(c, a.letter.source)
      checkLetter(doc, a.letter)
      saveOutcome(state, a, source)
      fresh.push(source.proof)
      break
    }
    case 'satisfy':
    case 'monitor':
    case 'fileReport':
      if (a.action === 'monitor' && a.retentionChecked)
        action = 'Reviewed records and recurring obligations'
      fresh.push(...(await monitor(c, v, a)))
      break
  }
  if (fresh.length) await verifyCurrent(c, fresh)
  return { ...(await commitReview(c, row, action, op)), visit, finding }
}
export const afterFilingMethods = {
  recordFollowUp: endpoint(
    z.strictObject({ ...docketKey, ...mutation, change: followAction }),
    async (ctx, p) => {
      const c = reviewer(ctx)
      return apply(c, await loadCase(c, p), p.change, p.op)
    },
  ),
  responseFiles: endpoint(z.strictObject({ ...docketKey, finding: key }), async (ctx, p) => {
    const c = active(ctx, 'reviewer', 'officer')
    const v = await loadCase(c, p)
    checkAccess(v)
    permit(c.roles.includes('reviewer') || v.guide.officer === c.actor)
    const item = openFinding(v.state.f, p.finding)
    const { proof, w } = await readyCorrection(c, v, item)
    ensure(
      item.approval &&
        item.approval.work === w.id &&
        proof.sha === item.approval.proof.sha &&
        revKey(proof) === revKey(item.approval.proof),
      'Approve the current response before download.',
    )
    const record = v.can(proof).record
    permit(record)
    ensure((await loadReview(c, p.id)).version === p.version, changed, 'changed')
    return { title: record.title, proof, body: item.approval.body }
  }),
}
