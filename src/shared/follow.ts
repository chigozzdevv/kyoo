import { z } from 'zod'
import { account, key, line, type Person } from './access'
import type { Review, Work } from './review'
import { type AccountProof, type Proof, type RecordInfo, ref, revKey } from './source'
import { type Handoff, receiptInput, type Stage } from './submission'
import { note } from './work'

const explanation = z.string().trim().min(4, 'Supply at least four characters.').max(3000)
const day = z.iso.date()
const identifier = z.string().trim().min(1).max(400)
const count = z.number().int().min(0).max(199)
const shortNote = z.string().trim().max(1500)
export const modes = ['Visit', 'Remote review', 'Desk review'] as const
export const reportKinds = [
  'Exit meeting',
  'Formal report',
  'Draft Statement',
  'Panel request',
] as const
export const results = [
  'No follow-up required',
  'Further evidence requested',
  'Await formal report',
] as const
export const authorityInput = z.strictObject({
  source: ref,
  part: z.number().int().positive().max(5000),
  location: line,
  excerpt: explanation,
  transcribed: z.boolean(),
  checked: z.literal(true),
})
export type AuthorityInput = z.infer<typeof authorityInput>
export type Reference = Omit<AuthorityInput, 'source'> & { proof: Proof }
const step = z.strictObject({
  title: line,
  date: day,
  time: z.iso.time({ precision: -1 }).optional(),
  venue: line,
})
const ask = z.strictObject({ request: line, record: identifier })
export const appointment = z.strictObject({
  mode: z.enum(modes),
  panel: line,
  host: account,
  start: day,
  end: day,
  plan: z.array(step).min(1).max(100),
  exhibits: z.array(ask).max(100),
})
export type Appointment = z.infer<typeof appointment>
const concern = z.strictObject({
  rule: key,
  concern: explanation,
  requested: explanation,
  deadline: day,
  part: z.number().int().min(1).max(5000),
  location: line,
  excerpt: explanation,
})
export type Concern = z.infer<typeof concern>
export const instruction = z.strictObject({
  visit: key.optional(),
  kind: z.enum(reportKinds),
  received: day,
  issues: z.array(concern).max(100),
  source: authorityInput,
  complete: z.boolean(),
})
const confirmation = z.strictObject({
  receipt: receiptInput,
  proof: ref,
  grouped: z.boolean().optional(),
})
const condition = z.strictObject({ text: explanation, due: day.optional() })
const reminders = z.array(z.number().int().min(1).max(365)).max(10)
export const outcome = z.strictObject({
  date: day,
  decision: z.string().trim().min(1).max(3000),
  source: authorityInput,
  conditions: z.array(condition).max(100),
  report: condition.extend({ due: day }).optional(),
  next: day,
  owner: account,
  reminders,
})
export const followAction = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('schedule'),
    visit: key.optional(),
    plan: appointment,
    notice: authorityInput,
    reason: shortNote,
  }),
  z.strictObject({ action: z.literal('begin'), visit: key }),
  z.strictObject({ action: z.literal('attend'), visit: key, index: count, attended: z.boolean() }),
  z.strictObject({
    action: z.literal('show'),
    visit: key,
    record: identifier,
    description: shortNote,
    verified: z.literal(true),
  }),
  z.strictObject({
    action: z.literal('finish'),
    visit: key,
    notes: explanation,
    result: z.enum(results),
    last: z.boolean(),
  }),
  z.strictObject({
    action: z.literal('share'),
    visit: key,
    guest: account,
    records: z.array(identifier).min(1).max(100),
    from: day,
    until: day,
    reason: explanation,
    confirmed: z.literal(true),
  }),
  z.strictObject({ action: z.literal('revoke'), visit: key, grant: key }),
  z.strictObject({
    action: z.literal('supplement'),
    source: ref,
    forRecord: identifier.optional(),
    rule: key,
    accepted: authorityInput,
    date: day,
    reason: explanation,
    review: key.optional(),
  }),
  z.strictObject({ action: z.literal('report'), report: instruction }),
  z.strictObject({
    action: z.literal('assign'),
    finding: key,
    assigned: account,
    due: day,
    title: line,
    note,
    replace: explanation.optional(),
  }),
  z.strictObject({
    action: z.literal('approve'),
    finding: key,
    work: key,
    body: explanation,
    reason: explanation,
    confirmed: z.literal(true),
  }),
  z.strictObject({ action: z.literal('respond'), finding: key, delivery: confirmation }),
  z.strictObject({ action: z.literal('outcome'), letter: outcome }),
  z.strictObject({
    action: z.literal('satisfy'),
    index: count,
    date: day,
    approval: authorityInput,
    reason: explanation,
  }),
  z.strictObject({ action: z.literal('fileReport'), delivery: confirmation, report: ref }),
  z.strictObject({
    action: z.literal('monitor'),
    date: day,
    next: day,
    owner: account,
    reminders,
    notes: explanation,
    retentionChecked: z.literal(true).optional(),
    source: authorityInput,
  }),
])
export type FollowAction = z.infer<typeof followAction>
export type When = { at: number; by: string }
export type VisitPlan = Appointment & When & { notice: Reference; reason: string }
export type Grant = When & {
  id: string
  guest: string
  records: string[]
  from: string
  until: string
  reason: string
  revoked?: When
}
export type Visit = {
  id: string
  plans: VisitPlan[]
  started?: When
  attendance: Record<number, When>
  shown: { record: string; proof: Proof; description: string; at: number; by: string }[]
  grants: Grant[]
  finished?: When & { result: (typeof results)[number]; notes: string; last: boolean }
}
export type Delivery = z.infer<typeof receiptInput> & When & { proof: Proof; grouped?: boolean }
export type Supplement = AccountProof & {
  id: string
  accepted: Reference
  date: string
  proof: Proof
  forRecord?: string
  rule: string
  review?: string
}
export type Report = When & {
  id: string
  visit?: string
  kind: (typeof reportKinds)[number]
  received: string
  source: Reference
  complete: boolean
}
export type Finding = Concern & {
  id: string
  report: string
  work?: string
  approval?: AccountProof & { work: string; body: string; proof: Proof }
  response?: Delivery
}
export type Monitoring = { next: string; owner: string; reminders: number[] }
export type Condition = {
  text: string
  due?: string
  met?: AccountProof & { source: Reference; date: string }
}
export type Outcome = When &
  Monitoring & {
    retentionYears?: number
    date: string
    decision: string
    source: Reference
    conditions: Condition[]
    report?: { text: string; due: string; filed?: Delivery & { document: Proof } }
  }
export type Follow = {
  cycles?: { due: string; id: string }[]
  visits: Visit[]
  reports: Report[]
  findings: Finding[]
  supplements: Supplement[]
  outcome?: Outcome
  checks: (When &
    Monitoring & { date: string; source: Reference; notes: string; retentionChecked?: true })[]
}
export const blankFollow = (): Follow => ({
  visits: [],
  reports: [],
  findings: [],
  supplements: [],
  checks: [],
})
export const scheduleOf = (v: Visit) => v.plans[v.plans.length - 1]
export function addDays(date: string, days: number) {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10)
}
export const currentCheck = (f: Follow): Monitoring | undefined => f.checks.at(-1) ?? f.outcome
export const completeVisits = (f: Follow, process: Handoff['process']) =>
  process === 'Decision only' ||
  (!!f.visits.length && f.visits.every((v) => v.finished) && f.visits.some((v) => v.finished?.last))
export const needsReport = (f: Follow, v: Visit) =>
  !!v.finished &&
  v.finished.result !== 'No follow-up required' &&
  !f.reports.some(
    (s) =>
      s.visit === v.id &&
      s.complete &&
      (v.finished?.result !== 'Await formal report' || s.kind !== 'Exit meeting'),
  )
export const missingReports = (f: Follow) =>
  f.visits.some((v) => needsReport(f, v)) ||
  f.reports.some(
    (s, i) => !s.complete && !f.reports.slice(i + 1).some((t) => t.visit === s.visit && t.complete),
  )
export const openFindings = (f: Follow) => f.findings.filter((x) => !x.response)
export const canRecordDecision = (f: Follow, process: Handoff['process']) =>
  !f.outcome && completeVisits(f, process) && !missingReports(f) && !openFindings(f).length
export const caseStatus = (
  f: Follow,
  process: Handoff['process'],
): { stage: Stage; state: string; decided: boolean } => {
  const open = openFindings(f)
  const inspecting = f.visits.find((v) => !v.finished)
  const finished = completeVisits(f, process)
  if (f.outcome) return { stage: 'Outcome', state: 'Decision recorded', decided: true }
  if (open.length || missingReports(f))
    return {
      stage: 'Follow-up',
      state: open.length
        ? open.length + (open.length === 1 ? ' open finding' : ' open findings')
        : 'Awaiting report',
      decided: false,
    }
  if (!finished)
    return {
      stage: f.visits.some((v) => v.finished) ? 'Follow-up' : 'Inspection',
      state: inspecting
        ? inspecting.started
          ? 'In progress'
          : 'Scheduled'
        : 'Schedule inspection',
      decided: false,
    }
  return { stage: 'Outcome', state: 'Awaiting decision', decided: false }
}
export const activeShare = (v: Visit, g: Grant, day: string) =>
  !!v.started &&
  !v.finished &&
  !g.revoked &&
  g.from <= day &&
  day <= g.until &&
  scheduleOf(v).start <= day &&
  day <= scheduleOf(v).end
export const followPath = (id: string, stage: Stage, detail?: string) =>
  'submissions/' + id + '/' + stage.toLowerCase() + (detail ? '/' + detail : '')
export type Exhibit = {
  latest?: RecordInfo
  proof: Proof
  title: string
  changed?: boolean
  supplement?: boolean
  rule?: string
}
export type CorrectiveWork = Pick<Work, 'id' | 'assigned' | 'due' | 'phase'> & {
  key?: string
  problem?: string
  proof?: Proof
  changed?: boolean
  record?: RecordInfo
}
export type RetentionReview = {
  years: number
  due: string
  held: boolean
  reviewed?: string
  ready: boolean
}
export type Docket = {
  retention?: RetentionReview
  abet: boolean
  grants: { visit: string; grant: string; until: string }[]
  state: Follow
  version: number
  exhibits: Exhibit[]
  rules: { id: string; name: string }[]
  hosts: Person[]
  guests: Person[]
  work: CorrectiveWork[]
  unavailable: number
  changed: string[]
}
export function caseMilestones(r: Review) {
  const state = r.follow
  if (!state) return []
  type Milestone = {
    id: string
    label: string
    date: string
    path: string
    owner: string
    reminders?: number[]
  }
  const events: Milestone[] = []
  for (const v of state.visits) {
    const plan = scheduleOf(v)
    if (!v.finished)
      events.push({
        id: v.id,
        label: v.started ? 'Complete inspection' : plan.mode,
        date: v.started ? plan.end : plan.start,
        path: 'inspection/' + v.id,
        owner: plan.host,
      })
  }
  for (const item of openFindings(state))
    events.push({
      id: item.id,
      label: item.approval ? 'Record response' : 'Finding response',
      date: item.deadline,
      owner: r.owner,
      path: 'follow-up/' + item.id,
    })
  const result = state.outcome
  if (result) {
    const next = currentCheck(state) ?? result
    events.push({
      id: 'internal',
      label: 'Internal review',
      date: next.next,
      path: 'outcome/monitor',
      owner: next.owner,
      reminders: next.reminders,
    })
    result.conditions.forEach((c, i) => {
      if (c.due && !c.met)
        events.push({
          id: 'condition-' + i,
          label: 'Decision condition',
          date: c.due,
          path: 'outcome/condition/' + i,
          owner: next.owner,
          reminders: next.reminders,
        })
    })
    if (result.report && !result.report.filed)
      events.push({
        id: 'report',
        label: 'Required report',
        date: result.report.due,
        path: 'outcome/report',
        owner: next.owner,
        reminders: next.reminders,
      })
  }
  return events.sort((a, b) => a.date.localeCompare(b.date))
}
export function nextDeadline(r: Review) {
  const event = caseMilestones(r)[0]
  if (!event) return undefined
  return {
    date: event.date,
    label: event.id === 'internal' ? 'Next review' : event.label,
  }
}
export function exhibitList(set: Exhibit[]) {
  return [...new Map(set.map((x) => [revKey(x.proof), x])).values()]
}
