import { z } from 'zod'
import { key, line } from './access'
import { disciplines } from './directory'
import type { AccountProof, Proof } from './source'
export const tests = [
  'document',
  'exam',
  'calendar',
  'staff',
  'teaching',
  'curriculum',
  'credits',
  'improvement',
  'narrative',
  'outcomes',
  'signed',
  'breakdown',
  'core',
  'notice',
] as const
export const rule = z.strictObject({
  id: key,
  title: line,
  source: key,
  clause: line,
  definition: z.string().trim().min(5).max(3500),
  applies: line,
  exception: z.string().trim().max(1200),
  proof: line,
  method: z.enum(tests),
  checks: z.array(line).max(70),
  mapping: z.string().max(1000),
  location: z.number().int().positive().optional(),
  quote: z.string().trim().max(1500).optional(),
  internal: z.boolean().optional(),
  disciplines: z.array(z.enum(disciplines)).max(7).optional(),
  course: z.enum(['all', 'final', 'core']).optional(),
  impact: z.string().max(60).optional(),
  policy: z.strictObject({ category: line, minimum: z.number().positive().max(500) }).optional(),
  delivery: z.enum(['scan', 'form', 'visit', 'copies', 'index']).optional(),
})
export type Rule = z.infer<typeof rule>
export type AuthorityDocument = {
  id: string
  name: string
  edition: string
  url?: string
  published: string
  retrieved: string
  sha?: string
  proof?: Proof
}
export type Edition = {
  id: string
  code: string
  issuer: string
  jurisdiction: string
  commission: string
  level: string
  subject: 'Programme' | 'Institution'
  cycle: string
  edition: string
  rev: number
  status: 'draft' | 'proposed' | 'approved' | 'retired'
  sources: AuthorityDocument[]
  rules: Rule[]
  channel: string
  template?: string
  effective?: string
  approver?: AccountProof
  prior?: string
  track?: 'CAC' | 'EAC'
  cohort?: string
  series?: string
  changes?: string
  use?: string
  checkedBy?: string
  private?: boolean
  notes?: string
  reviewedAt?: number
  aliases?: string[]
}
export const clause = (edition: Edition, id: string) => edition.rules.find((r) => r.id === id)
export const publicTitle = (e: Edition) =>
  [e.code, e.commission, e.edition].filter(Boolean).join(' · ')
