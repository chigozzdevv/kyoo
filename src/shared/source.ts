import { z } from 'zod'
import { numeric } from './access'
export const MAX_BYTES = 12 * 1024 * 1024,
  CHUNK = 240 * 1024
export const sourceId = z.union([numeric, z.string().regex(/^att[1-9]\d{0,30}$/)])
export const ref = z.strictObject({
  kind: z.enum(['page', 'file', 'jira']),
  id: sourceId,
  page: numeric,
  space: z.string().trim().min(1).max(100),
  version: z.number().int().positive(),
})
export type Ref = z.infer<typeof ref>
export type Proof = Ref & { sha: string; size: number }
export type RecordInfo = {
  ref: Ref
  title: string
  type: string
  bytes?: number
  href: string
  updated?: string
  author?: string
}
export type TextFile = { parts: string[]; issue?: string }
export type SourceData = RecordInfo & { proof: Proof; document: TextFile }
export type Viewable = { record?: RecordInfo; stale?: boolean; denied?: boolean }
export const baseRef = (r: Ref): Ref => ({
  kind: r.kind,
  id: r.id,
  page: r.page,
  space: r.space,
  version: r.version,
})
export const refKey = (r: Ref) => [r.kind, r.space, r.page, r.id].join('/')
export const revKey = (r: Ref) => refKey(r) + '@' + r.version
// Confluence keeps the unique suffix to prevent uploads with the same name overwriting one another.
export const fileLabel = (name: string) => name.replace(/ · [0-9a-f]{12}(?=\.[a-z0-9]+$)/i, '')
export const labelAt = (r: Ref) =>
  r.kind === 'jira'
    ? new Date(r.version).toISOString().slice(0, 16).replace('T', ' ')
    : 'v' + r.version
export const sameRevision = (p: Ref, q: Ref) => revKey(p) === revKey(q)
export const allowedTypes = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  csv: 'text/csv',
  txt: 'text/plain',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  eml: 'message/rfc822',
  json: 'application/json',
} as const
export const extension = (s: string) => s.split('.').pop()?.toLowerCase() ?? ''
export type RecordPage = { results: RecordInfo[]; more?: string }
export type Discovery = {
  source: 'Confluence' | 'Jira' | 'Teamwork Graph'
  results: RecordInfo[]
  after?: string
  issue?: string
  checkedAt: number
}
export type AccountProof = { actor: string; at: number; reason: string }
export type Destination = {
  target: 'home' | 'request' | 'collection'
  review?: string
  id?: string
}
export const supported = 'PDF, DOCX, CSV, XLSX, TXT, JSON, EML, PNG or JPEG'
