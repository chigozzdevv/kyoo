import { z } from 'zod'
import type { Answer } from '../forms/schema'
import { account, line } from './access'
import type { ReviewCard } from './review'
import type { AccountProof, Proof, RecordInfo } from './source'

export type Support = { proof: Proof; accepted: AccountProof }
export type Sourcing = {
  proof: Proof
  rules: string[]
  labels: string[]
  scope: 'rule' | 'extra' | 'notice' | 'exception' | 'baseline' | 'authority' | 'original'
  approval?: AccountProof
}
export type SourceChoice = Sourcing & { record: RecordInfo; changed?: boolean }
export type AnswerPointer = {
  version: number
  links: string[]
  attachments?: string[]
  by: string
  at: number
  approved?: AccountProof
  ai?: boolean
  na: boolean
  choice?: string
  bytes: number
}
export type Statement = { source: number; claim: string; quote: string }
export type Entry = {
  answer: Answer
  sources: Proof[]
  approved?: AccountProof
  ai?: boolean
  statements?: Statement[]
}
export const method = z.enum(['Email', 'Portal', 'Print', 'Other'])
export type FilingMethod = z.infer<typeof method>
export const processKinds = [
  'Desk review',
  'Visit',
  'Remote review',
  'Several visits',
  'Decision only',
] as const
export const locator = z.strictObject({
  source: z.string().min(1).max(400),
  part: z.number().int().min(1).max(5000),
  location: line,
  excerpt: z.string().trim().min(3).max(3000),
})
export const handoff = z.strictObject({
  instructions: locator,
  officer: account,
  channel: method,
  process: z.enum(processKinds),
  destination: z.string().trim().min(3).max(500),
  deadline: z.iso.date(),
  copies: z.number().int().min(0).max(999),
  role: z.enum(['Officer', 'Dean', 'Dean’s delegate']),
  extras: z.array(z.strictObject({ source: z.string().min(1).max(400), purpose: line })).max(300),
  primary: z.string().max(400),
  printed: z.boolean(),
  transcripts: z.boolean(),
  confirmed: z.boolean(),
})
export type Handoff = z.infer<typeof handoff>
export const receiptInput = z.strictObject({
  date: z.iso.date(),
  reference: line,
  alreadySent: z.boolean(),
  confirmed: z.literal(true),
  observed: z.union([z.literal(''), z.string().trim().min(4).max(1500)]),
})
export type Receipt = z.infer<typeof receiptInput> & {
  proof: Proof
  by: string
  at: number
  files: Enclosure[]
}
export type Enclosure = { proof: Proof; name: string; purpose: string }
export type Prepared = {
  proof: Proof
  pages: number
  name: string
  locations: Record<string, number[]>
  kind: 'form' | 'report' | 'index'
  at: number
}
export type Signature = AccountProof & {
  proof?: Proof
  mode: 'Signed' | 'Attested'
  compared: number
}
export type Packet = {
  review: number
  number: number
  at: number
  institution: string
  mapping?: { id: string; revision: number }
  blank?: Proof
  sources: Support[]
  entries: Record<string, AnswerPointer>
  guide?: Handoff
  prepared?: Prepared
  approval?: AccountProof
  enclosures?: Enclosure[]
  sign?: Signature
  message?: string
  receipt?: Receipt
  assisted?: string[]
}
export type Stage = 'Submission' | 'Inspection' | 'Follow-up' | 'Outcome'
export type PacketCard = {
  review: ReviewCard
  version: number
  number: number
  at: number
  state: string
  stage: Stage
  decided: boolean
  next?: string
  nextLabel?: string
}
export type PacketInfo = {
  id: string
  review: ReviewCard
  version: number
  number: number
  frozenAt: number
  basis: number
  institution: string
  indexOnly: boolean
  channel: string
  template?: string
  blank?: Proof
  available: SourceChoice[]
  unavailableExtras: number[]
  hidden: number
  changed: number
  blocked: string[]
  fields: Record<string, AnswerPointer>
  deniedFields: string[]
  remaining: string[]
  guide?: Handoff
  prepared?: Prepared
  approval?: AccountProof
  sign?: Signature
  message?: string
  receipt?: Receipt
  enclosures?: Enclosure[]
  contributors: { id: string; name: string }[]
  requests: { id: string; title: string; phase: string }[]
  officers: { id: string; name: string }[]
  stage: Stage
  state: string
  separate: boolean
  ai: boolean
}
export const submissionPath = (id: string) => 'submissions/' + id
export const fieldPath = (id: string, sheet: string, q?: string) =>
  submissionPath(id) + '/form/' + sheet + (q ? '/' + q : '')
export const signPath = (id: string) => submissionPath(id) + '/handoff'
