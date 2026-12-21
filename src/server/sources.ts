import { z } from 'zod'
import { mapLimit } from '../integrations/http'
import { discover } from '../integrations/search'
import { checkHome, getSpace } from '../integrations/setup'
import {
  approvedPage,
  attachments,
  current,
  hash,
  pageRecord,
  parseSource,
  rawSource,
  readSource,
  writeFile,
} from '../integrations/sources'
import { academic, numeric } from '../shared/access'
import { ensure } from '../shared/errors'
import { CHUNK, MAX_BYTES, ref, sameRevision, type TextFile } from '../shared/source'
import { type Active, active, type Context, empty, endpoint } from './context'
import { ready, run } from './database'
import { receiptFields } from './filing'
import { Transfer } from './transfer'

const after = z.string().max(4096).optional()
const data = z
  .string()
  .min(4)
  .max(4 * Math.ceil(CHUNK / 3))
  .regex(/^[a-zA-Z0-9+/]*={0,2}$/)
export const upload = z.strictObject({
  op: z.uuid(),
  name: z.string().trim().min(3).max(146),
  size: z.number().int().min(1).max(MAX_BYTES),
  sha: z.string().regex(/^[a-f0-9]{64}$/),
  data: data.optional(),
})
export const readActor = (ctx: Context) => {
  const c = active(ctx, 'lead', 'reviewer', 'officer', 'contributor')
  if (!academic(c.roles) && c.cfg.responseSpace && !c.cfg.spaces.includes(c.cfg.responseSpace)) {
    return { ...c, cfg: { ...c.cfg, spaces: [...c.cfg.spaces, c.cfg.responseSpace] } }
  }
  return c
}
export async function readUpload(ctx: Active, p: z.infer<typeof upload>) {
  const bytes = p.data
    ? Buffer.from(p.data, 'base64')
    : await new Transfer(run, ctx.store).join(p.op, p.size)
  ensure(
    bytes.length === p.size && hash(bytes) === p.sha,
    'The upload is incomplete or changed. Select the original file again.',
  )
  return bytes
}
export const sourceMethods = {
  sourceSpaces: endpoint(empty, async (ctx) => {
    const c = readActor(ctx)
    const spaces = await mapLimit(c.cfg.spaces, async (id) => getSpace(id).catch(() => undefined))
    return {
      items: spaces.filter((s) => s !== undefined),
      unavailable: spaces.filter((s) => !s).length,
    }
  }),
  discover: endpoint(
    z.strictObject({
      source: z.enum(['Confluence', 'Teamwork Graph', 'Jira']),
      term: z.string().trim().max(150),
      anchor: ref.optional(),
      space: numeric.optional(),
      after,
    }),
    async (ctx, p) => discover(readActor(ctx), p),
  ),
  pageById: endpoint(z.strictObject({ id: numeric }), async (ctx, p) =>
    pageRecord(await approvedPage(readActor(ctx), p.id)),
  ),
  attachments: endpoint(z.strictObject({ id: numeric, after }), async (ctx, p) =>
    attachments(readActor(ctx), p.id, p.after),
  ),
  storage: endpoint(empty, async (ctx) => {
    const c = active(ctx, 'lead', 'reviewer', 'officer')
    return pageRecord(await checkHome(c.cfg, c.actor))
  }),
  receiptHints: endpoint(z.strictObject({ ref, email: z.boolean() }), async (ctx, p) => {
    const c = active(ctx, 'officer')
    const home = await checkHome(c.cfg, c.actor)
    ensure(
      p.ref.kind === 'file' && p.ref.page === home.id,
      'Choose a receipt on the restricted storage page.',
    )
    const doc = await readSource(c, p.ref)
    return receiptFields(doc.document.parts.join('\n'), p.email)
  }),
  sourceReadable: endpoint(z.strictObject({ ref }), async (ctx, p) => {
    const doc = await readSource(active(ctx, 'lead', 'reviewer', 'officer'), p.ref)
    return doc.document.parts.some((part) => !!part.trim())
  }),
  inspect: endpoint(
    z.strictObject({
      ref,
      part: z.number().int().min(0).max(399),
      offset: z.number().int().min(0).max(2_000_000),
      history: z.boolean().optional(),
    }),
    async (ctx, p) => {
      const c = readActor(ctx)
      const raw = await rawSource(c, p.ref, p.history)
      const { bytesData, ...row } = raw
      // A PDF is rendered and converted locally from these same checked bytes.
      const pdf = p.ref.kind === 'file' && bytesData.subarray(0, 5).toString('ascii') === '%PDF-'
      const document: TextFile = pdf ? { parts: [] } : (await parseSource(raw)).document
      const part = document.parts[p.part] || ''
      const latest = await current(c, p.ref)
      return {
        row,
        current: sameRevision(latest.ref, row.ref),
        first: pdf ? bytesData.subarray(0, CHUNK).toString('base64') : undefined,
        text: part.slice(p.offset, p.offset + 48000),
        length: part.length,
        parts: document.parts.length,
        issue: document.issue,
      }
    },
  ),
  filePart: endpoint(
    z.strictObject({
      ref,
      offset: z.number().int().min(0).max(MAX_BYTES),
      sha: z.string().length(64),
    }),
    async (ctx, p) => {
      const raw = await rawSource(readActor(ctx), p.ref, true)
      ensure(raw.proof.sha === p.sha, 'This copy differs from the selected version.')
      return {
        data: raw.bytesData.subarray(p.offset, p.offset + 2 * 1024 * 1024).toString('base64'),
        size: raw.proof.size,
      }
    },
  ),
  uploadPart: endpoint(
    z.strictObject({ op: z.uuid(), seq: z.number().int().min(0).max(60), data }),
    async (ctx, p) => {
      const c = readActor(ctx)
      return ready(() => new Transfer(run, c.store).save(p.op, p.seq, p.data))
    },
  ),
  discardUpload: endpoint(z.strictObject({ op: z.uuid() }), async (ctx, p) => {
    await new Transfer(run, readActor(ctx).store).discard(p.op)
    return true
  }),
  upload: endpoint(upload, async (ctx, p) => {
    const c = active(ctx, 'lead', 'reviewer', 'officer')
    const home = await checkHome(c.cfg, c.actor)
    const readers = c.cfg.members
      .filter((m) => m.roles.some((r) => ['lead', 'reviewer', 'officer'].includes(r)))
      .map((m) => m.id)
    const bytes = await readUpload(c, p)
    const saved = await writeFile(
      c,
      home.id,
      readers,
      p.name,
      bytes,
      c.actor + ':' + p.sha + ':' + p.name,
    )
    if (!p.data) await new Transfer(run, c.store).finish(p.op)
    return saved
  }),
}
