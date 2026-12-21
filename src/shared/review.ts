import { z } from 'zod'
import { account, key, line } from './access'
import type { Offering, Programme } from './directory'
import type { Follow } from './follow'
import { type AccountProof, type Proof, type RecordInfo, type Ref, ref, revKey } from './source'
import type { Edition, Rule } from './standards'

export const explanation = z
  .string()
  .trim()
  .min(4, 'Give a reason to keep with the decision.')
  .max(3000)
export const periods = z.array(line.max(60)).max(60)
export const planning = z.strictObject({
  owner: account,
  cycle: line,
  examSessions: periods,
  calendarSessions: periods,
  periodReason: z.string().trim().max(1400),
  notice: ref.optional(),
  target: z.iso.date().optional(),
  visit: z.iso.date().optional(),
  confirmed: z.boolean(),
  milestones: z.array(z.strictObject({ name: line, due: z.iso.date() })).max(50),
})
export type Planning = Omit<z.infer<typeof planning>, 'notice'> & { notice?: Proof }
export type PathSource =
  | 'Teamwork Graph'
  | 'Confluence'
  | 'Jira'
  | 'Previous review'
  | 'Direct'
  | 'Department'
  | 'Restricted uploads'
  | 'Review team'
  | 'Standard'
export type Trace = { via: PathSource; from?: Ref }
export type ResultKind = 'match' | 'question' | 'wrong' | 'unreadable'
export type Assessment = {
  result: ResultKind
  reason: string
  points: string[]
  location: string
  extraction?: string
}
export type Candidate = Assessment & {
  proof: Proof
  trace: Trace
  when: number
  submittedBy?: string
  request?: string
  duplicateOf?: Ref
  rejected?: AccountProof
  retired?: AccountProof
}
export type Approval = AccountProof & { matches: string[]; checks: string[] }
export type Expected = {
  id: string
  kind: 'exam' | 'calendar' | 'baseline' | 'record' | 'additional' | 'finding'
  title: string
  period: string
  basis?: Proof
  course?: Offering
  courseCode?: string
  target?: string
  basisLocation?: string
  missing?: string
  options: Candidate[]
  accepted?: Approval
}
export type Check = {
  id: string
  items: Expected[]
  approved?: AccountProof
  exception?: AccountProof & { source: Proof }
}
export type Round = {
  at: number
  actor: string
  item: string
  note: string
  proof: Proof
  review?: AccountProof & { decision: 'accepted' | 'returned' }
}
export type JobLink = { id: string; key: string; project: string }
export type Work = {
  extra?: { purpose: 'support' | 'finding'; target: string; check: Check }
  id: string
  check: string
  created: number
  assigned: string
  by: string
  due: string
  note: string
  items: string[]
  jira?: JobLink
  phase: 'creating' | 'open' | 'closing' | 'closed' | 'withdrawn'
  needs: import('./work').Need[]
  project?: string
  issueType?: string
  rounds: Round[]
  withdrawn?: AccountProof
  confirmedAt?: number
  lastSync?: number
  attempts?: number
  conflict?: string
  link?: { review: string; work: string }
}
export type SourcePage = {
  source: 'Confluence' | 'Teamwork Graph' | 'Jira' | 'Restricted uploads' | 'Previous review'
  anchor?: Ref
  term: string
  cursor?: string
  depth?: number
}
export type Coverage = {
  source: PathSource
  at: number
  count: number
  issue?: string
  failed?: boolean
}
export type Reading = { ref: Ref; trace: Trace }
export type SearchState = {
  id: string
  by: string
  start: number
  completed?: number
  paused?: number
  pages: SourcePage[]
  read: Reading[]
  seen: string[]
  failed: Reading[]
  coverage: Coverage[]
  processed: number
  warnings: number
  unchecked?: number
  attempt: number
}
export type Review = {
  name: string
  campus: string
  programme?: string
  profile?: Programme
  programmeVersion?: number
  edition: Edition
  owner: string
  plan: Planning
  opened: number
  authority?: AccountProof
  selected: string[]
  reason: string
  prior?: { id: string; version: number; reason: string }
  fromDecision?: { id: string; version: number; due: string }
  replacedBy?: string
  checks: Check[]
  scan?: SearchState
  work: Work[]
  filed?: { id: string; at: number }
  follow?: Follow
  corrections?: AccountProof[]
}
export type Checkpoint =
  | 'Approved'
  | 'Accepted'
  | 'Exempt'
  | 'For review'
  | 'Needs checking'
  | 'Not found'
  | 'Wrong file'
  | 'Unreadable'
  | 'Access needed'
  | 'Changed'
  | 'Baseline needed'
  | 'Requested'
  | 'Returned'
  | 'Received'
  | 'Not checked'
  | 'Partial review'
export type PresentedCandidate = Candidate & {
  record: RecordInfo
  stale?: boolean
  originalVersion?: number
  duplicateRecord?: RecordInfo
  viaRecord?: RecordInfo
}
export type PresentedItem = Omit<Expected, 'options'> & {
  status: Checkpoint
  options: PresentedCandidate[]
  denied: number
  basisRecord?: RecordInfo
  work?: string
  ready?: string
  recheck?: string
}
export type PresentedCheck = Omit<Check, 'items'> & {
  items: PresentedItem[]
  status: Checkpoint
  count: number
  matched: number
  pending: number
  reason?: string
  rule: Rule
}
export type PreviewScan = Pick<
  SearchState,
  'id' | 'start' | 'completed' | 'paused' | 'processed' | 'coverage' | 'warnings' | 'unchecked'
> & { remaining: number; mine: boolean; failed: number }
export type ReviewCard = {
  id: string
  version: number
  name: string
  programme?: string
  code: string
  commission: string
  edition: string
  editionId: string
  cycle: string
  campus: string
  owner: string
  selected: number
  total: number
  count: number
  partial: boolean
  eligible: boolean
  open: number
  changed: number
  submitted: boolean
  waiting: number
  gaps: number
  target?: string
  visit?: string
  confirmed?: boolean
  newer?: string
  prior?: string
  at: number
  needsAttention?: boolean
  fromDecision?: { id: string; due: string }
}
// Only suppress a planning date if the *same* obligation is already visible.
// A restricted parent or a rescheduled cycle still needs its own visible date.
export function plannedTarget(
  card: Pick<ReviewCard, 'target' | 'fromDecision'>,
  visible: { id: string; due?: string }[],
) {
  const link = card.fromDecision
  if (
    link &&
    card.target === link.due &&
    visible.some((x) => x.id === link.id + '/internal' && x.due === link.due)
  )
    return
  return card.target
}
export type ItemDecision = { id: string; matches: string[]; checks: string[]; reason: string }
export const decision = z.strictObject({
  id: key,
  matches: z.array(z.string().min(5).max(400)).min(1).max(150),
  checks: z.array(line).max(100),
  reason: z.string().trim().max(3000),
})
export const canApproveTogether = (rule: Rule) =>
  rule.method === 'calendar' || rule.method === 'exam'
export function batchRows(check: PresentedCheck, period?: string) {
  if (!canApproveTogether(check.rule) || check.reason || check.approved || check.exception)
    return []
  return check.items
    .filter(
      (i) =>
        i.kind === check.rule.method &&
        i.ready &&
        !i.work &&
        !i.denied &&
        i.status === 'For review' &&
        (!period || i.period === period),
    )
    .slice(0, 250)
}
export const pickDecision = (item: PresentedItem): ItemDecision => ({
  id: item.id,
  matches: item.ready ? [item.ready] : [],
  checks: [],
  reason: '',
})
export const accepted = (item: Expected) =>
  item.options.filter((c) => item.accepted?.matches.includes(revKey(c.proof)))
export const isActive = (w: Work) => !['withdrawn', 'closed'].includes(w.phase)
export const isAccepted = (s: Checkpoint) => ['Accepted', 'Approved', 'Exempt'].includes(s)
export const isGap = (s: Checkpoint) =>
  [
    'Wrong file',
    'Not found',
    'Baseline needed',
    'Unreadable',
    'Changed',
    'Access needed',
    'Returned',
  ].includes(s)
// An unresolved exam candidate cannot cover a scheduled sitting. Other records
// routinely require a manual check even when the requested evidence is present.
export const isItemGap = ({ kind, status }: Pick<PresentedItem, 'kind' | 'status'>) =>
  isGap(status) || (kind === 'exam' && status === 'Needs checking')
export const tickFor = (s: Checkpoint) =>
  isAccepted(s)
    ? 'green'
    : isGap(s)
      ? 'red'
      : ['For review', 'Needs checking', 'Received'].includes(s)
        ? 'amber'
        : 'grey'
export const labelFor = (s: Checkpoint) => (s === 'For review' ? 'Ready to review' : s)
export function inHistory(
  b: Pick<
    ReviewCard,
    | 'submitted'
    | 'newer'
    | 'partial'
    | 'count'
    | 'selected'
    | 'changed'
    | 'open'
    | 'needsAttention'
    | 'visit'
    | 'target'
  >,
) {
  return (
    !!b.newer ||
    (!b.needsAttention &&
      !b.open &&
      !b.changed &&
      (b.submitted || (b.partial && b.count === b.selected && !b.visit && !b.target)))
  )
}
export const description = (r: Pick<ReviewCard, 'code' | 'cycle' | 'commission'>) =>
  [r.code, r.commission, r.cycle].filter(Boolean).join(' · ')
export const reviewPath = (id: string) => 'checklists/' + id
export const reviewGuidance = {
  checks: 'Confirm each required check and record the source locations.',
  scope: 'Verify the applicable period, scope and supporting passage before approval.',
}
export const hasReviewFinding = (candidate: Pick<Assessment, 'reason' | 'result'>) =>
  candidate.result !== 'question' || !Object.values(reviewGuidance).includes(candidate.reason)
export const requestPath = (id: string, work: string) => 'requests/' + id + '/' + work
export const rulePath = (id: string, k: string) => reviewPath(id) + '/' + k
export function reviewTarget(base: string, c: PresentedCheck) {
  const path = base + '/' + c.id
  const [item] = c.items
  if (
    c.items.length !== 1 ||
    c.reason ||
    c.exception ||
    c.approved ||
    c.count ||
    !['Needs checking', 'For review'].includes(c.status) ||
    item.kind !== 'record' ||
    item.work ||
    item.missing ||
    !item.options.length
  )
    return path
  return path + '/item/' + item.id
}
export const distinct = <T>(items: T[]) => [...new Set(items)]
export const examAlternative =
  'The programme has no graduates. Confirm the applicable annual or semester papers and record the basis for the selected periods.'
