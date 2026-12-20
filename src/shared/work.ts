import { z } from 'zod'
import { account, key } from './access'
import type { Expected, Work } from './review'
import type { AccountProof, Proof, RecordInfo } from './source'

export const note = z.string().trim().max(1700)
export const job = z.strictObject({
  check: key,
  items: z.array(key).min(1).max(150),
  assigned: account,
  due: z.iso.date(),
  note,
})
export type Proposal = z.infer<typeof job>
export type Need = Pick<Expected, 'id' | 'kind' | 'title' | 'period'> & {
  code?: string
  reason: string
}
export type Stage =
  | 'Waiting for Jira'
  | 'Waiting for files'
  | 'In review'
  | 'Part received'
  | 'Changes requested'
  | 'Approved'
  | 'Closing'
  | 'Withdrawn'
  | 'Check Jira'
export type Ticket = {
  purpose?: 'support' | 'finding'
  target?: string
  review: string
  version: number
  id: string
  name: string
  rule: string
  check: string
  type: string
  cycle: string
  due: string
  assigned: string
  by: string
  coordinator: string
  created: number
  phase: Work['phase']
  requestKey?: string
  status: Stage
  issue?: string
  accepted: number
  pending: number
  total: number
}
export type ResponseView = {
  at: number
  mine: boolean
  actor?: string
  note?: string
  record?: RecordInfo
  proof?: Proof
  stale?: boolean
  review?: Pick<AccountProof, 'at' | 'reason'> & { decision: 'accepted' | 'returned' }
}
export const stage = (w: Work): Stage => {
  if (w.phase === 'creating') return 'Waiting for Jira'
  if (w.phase === 'closing') return 'Closing'
  if (w.phase === 'withdrawn') return 'Withdrawn'
  if (w.phase === 'closed') return 'Approved'
  const latest = w.items.map((id) => w.rounds.findLast((r) => r.item === id))
  if (latest.some((r) => r?.review?.decision === 'returned')) return 'Changes requested'
  if (latest.every(Boolean)) return 'In review'
  return latest.some(Boolean) ? 'Part received' : 'Waiting for files'
}
export const jobTone = (s: Stage) =>
  ['Approved'].includes(s)
    ? 'ok'
    : ['Changes requested', 'Check Jira'].includes(s)
      ? 'warn'
      : ['Closing', 'In review', 'Part received'].includes(s)
        ? 'info'
        : 'grey'
export const needTitle = (i: Pick<Need, 'code' | 'title'>) =>
  i.code ? i.code + ' · ' + i.title : i.title
