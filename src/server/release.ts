import { z } from 'zod'
import { outstanding } from '../forms/templates'
import { mapLimit } from '../integrations/http'
import { checkHome } from '../integrations/setup'
import {
  present,
  rawSource,
  readSource,
  requireFresh,
  verifyCurrent,
  writeFile,
} from '../integrations/sources'
import { academic, key } from '../shared/access'
import { checkGuide, cleanDelivery, requiredFiles } from '../shared/delivery'
import { changed, ensure, permit } from '../shared/errors'
import { explanation } from '../shared/review'
import { extension, type Proof, ref } from '../shared/source'
import { type Enclosure, handoff, receiptInput } from '../shared/submission'
import { answerSource, verifiedPassages } from './answers'
import { type Active, active, endpoint } from './context'
import { acceptedProofs } from './coverage'
import { run } from './database'
import { stamp } from './decisions'
import { compareSigned, outward, staticPdf } from './fileChecks'
import { confirmReceipt, deliveryFiles, officer } from './filing'
import { digest } from './journal'
import {
  claim,
  ensureUnchanged,
  linkedFiles,
  packetInput,
  savePacket,
  stable,
  writable,
} from './packets'
import { preparation } from './preparation'
import { evidenceIndex, filename, makeOutput, persistOutput } from './prepare'
import { detail, modify, reviewer } from './reviews'
import { Transfer } from './transfer'

const read = { id: key, version: z.number().int().positive() }
type Loaded = Awaited<ReturnType<typeof claim>>
function checkpoint(c: Active, packet: Loaded['packet']) {
  permit(c.config)
  return preparation(c.store, packet, c.config.version)
}
async function manifest(c: Active, { docs, t, info, row }: Loaded) {
  const { guide, prepared } = info
  ensure(guide && prepared, 'Prepare the PDF and confirm the filing instructions.')
  checkGuide(guide, row.data, docs, t)
  ensure(
    c.cfg.members.some((m) => m.id === guide.officer && m.roles.includes('officer')),
    'Assign a current authorised officer.',
  )
  const mandatory = requiredFiles(t, info, docs)
  const reasons = new Map([...mandatory].map(([k, v]) => [k, v.join(' · ')]))
  for (const { source, purpose } of guide.extras)
    if (!reasons.has(source)) reasons.set(source, purpose)
  const files: Enclosure[] = []
  const view = await present(
    c,
    docs.map((d) => d.proof),
  )
  const add = (source: string, purpose: string, main = false) => {
    const d = answerSource(docs, source)
    const known = view(d.proof)
    ensure(
      d.proof.kind === 'file' && known.record && !known.stale,
      'Use an approved, current file for ' + purpose + '.',
    )
    if (files.some((e) => e.proof.sha === d.proof.sha)) return
    const title = known.record.title
    const name = filename(title.slice(0, title.lastIndexOf('.'))) || 'Document'
    files.push({
      proof: d.proof,
      name:
        (main ? '' : String(files.length).padStart(2, '0') + '-') + name + '.' + extension(title),
      purpose,
    })
  }
  if (t || guide.primary === 'index')
    files.push({
      proof: prepared.proof,
      name: prepared.name,
      purpose: t?.title ?? 'Approved evidence index',
    })
  else add(guide.primary, 'Separately completed document', true)
  for (const [source, purpose] of reasons) add(source, purpose)
  ensure(
    files.length > 0 && files.length <= 800,
    'Split very large collections into approved volumes.',
  )
  return files
}
const verifyId = (v: { id: string; version: number }, c: Active) =>
  digest(['release-1', v.id, v.version, c.actor])
type Progress = { checked: number; total: number; list: string; at: number }
async function progress(c: Active, p: { id: string; version: number }, files: Enclosure[]) {
  const id = verifyId(p, c)
  const prior = await c.store.get<Progress>('release-check', id)
  const list = digest(files)
  const checked = prior?.data.list === list ? prior.data.checked : 0
  return { id, list, prior, checked, total: files.length }
}
function ready(v: Loaded) {
  const { info, t } = v
  ensure(!outstanding(t, info).length, 'Resolve and approve all required answers.')
  ensure(info.prepared && info.prepared.pages > 0, 'Prepare the complete PDF for review first.')
  if (t)
    ensure(
      info.prepared.kind !== 'index' && info.blank?.sha === t.official?.sha,
      'Check every section against the original for this edition.',
    )
}
function roleOfficer(c: Active, v: Loaded) {
  const guide = officer(v.info, c.actor)
  ensure(c.roles.includes('officer'), 'Only the assigned officer can record a handoff.', 'access')
  return guide
}
export const releaseMethods = {
  partialIndex: endpoint(z.strictObject(packetInput), async (ctx, p) => {
    const c = active(ctx, 'reviewer', 'lead')
    const row = await modify(c, p)
    const { status } = await detail(c, row)
    ensure(
      status.partial &&
        status.count === status.selected &&
        !status.open &&
        !status.changed &&
        !status.needsAttention &&
        (!row.data.scan || row.data.scan.completed),
      'Approve every selected item and finish the search first.',
    )
    const proofs = acceptedProofs(row.data)
    await verifyCurrent(c, proofs)
    const out = await evidenceIndex(c, row.data, {
      number: row.version,
      review: row.version,
      at: row.at,
      institution: c.cfg.name,
      entries: {},
      sources: [],
    })
    const home = await checkHome(c.cfg, c.actor)
    await modify(c, p)
    await verifyCurrent(c, proofs)
    const saved = await writeFile(
      c,
      home.id,
      c.cfg.members.filter((m) => academic(m.roles)).map((m) => m.id),
      'Internal-index-' + row.id.slice(0, 8) + '-v' + row.version + '.pdf',
      out.bytes,
      'internal:' + row.id + ':' + row.version + ':' + out.hash,
    )
    await modify(c, p)
    await verifyCurrent(c, proofs)
    return saved
  }),

  renderDocument: endpoint(z.strictObject(read), async (ctx, p) => {
    const c = active(ctx, 'reviewer', 'lead')
    const v = await claim(c, p)
    writable(v.info)
    const stage = checkpoint(c, v.packet)
    if (v.info.prepared || (await stage.rendered()) || (await stage.available()))
      return { saved: true }
    // Neither output nor its location is returned to the browser. Check all
    // inputs before writing and again in the invocation that advances the packet.
    const [out] = await Promise.all([
      makeOutput(c, v.packet, v.row, v.t),
      stable(c, v.row, v.info, false),
    ])
    await ensureUnchanged(c, v.packet)
    await stage.stage(new Transfer(run, c.store), out)
    return { saved: true }
  }),
  storeDocument: endpoint(z.strictObject(read), async (ctx, p) => {
    const c = active(ctx, 'reviewer', 'lead')
    const v = await claim(c, p)
    writable(v.info)
    const stage = checkpoint(c, v.packet)
    if (v.info.prepared || (await stage.rendered())) return { saved: true }
    const transfer = new Transfer(run, c.store)
    const proofs = v.docs.map((d) => d.proof)
    const [{ id, out }, visible] = await Promise.all([stage.read(transfer), present(c, proofs)])
    requireFresh(visible, proofs)
    const document = await persistOutput(c, v.packet, v.row, out, v.t)
    await stage.remember(document)
    await transfer.finish(id)
    return { saved: true }
  }),
  prepareDocument: endpoint(z.strictObject(packetInput), async (ctx, p) => {
    const c = active(ctx, 'reviewer', 'lead')
    const v = await claim(c, p)
    writable(v.info)
    const existing = v.info.prepared
    const document = existing ?? (await checkpoint(c, v.packet).rendered())
    ensure(document, 'Refresh the submission and prepare the PDF again.', 'changed')
    const home = await checkHome(c.cfg, c.actor)
    ensure(document.proof.page === home.id, 'Check the restricted storage page.')
    v.info.prepared = document
    await stable(c, v.row, v.info)
    if (existing) return { id: p.id, version: p.version }
    return savePacket(c, v.packet, 'Prepared review PDF', p.op)
  }),
  saveInstructions: endpoint(z.strictObject({ ...packetInput, guide: handoff }), async (ctx, p) => {
    const c = active(ctx, 'lead', 'reviewer')
    const v = await claim(c, p)
    writable(v.info)
    checkGuide(p.guide, v.row.data, v.docs, v.t)
    const record = answerSource(v.docs, p.guide.instructions.source)
    await verifiedPassages(c, [record.proof], [p.guide.instructions])
    ensure(
      c.cfg.members.some((m) => m.id === p.guide.officer && m.roles.includes('officer')),
      'Choose an authorised officer in university settings.',
    )
    v.info.guide = { ...p.guide, printed: false }
    return savePacket(c, v.packet, 'Confirmed delivery instructions', p.op)
  }),
  deliveryList: endpoint(z.strictObject(read), async (ctx, p) => {
    const c = reviewer(ctx)
    const v = await claim(c, p, true)
    const files = v.info.receipt?.files ?? v.info.enclosures ?? (await manifest(c, v))
    const view = await present(c, [...v.docs.map((d) => d.proof), ...files.map((e) => e.proof)])
    permit(v.docs.every((d) => view(d.proof).record) && files.every((f) => view(f.proof).record))
    return { files, checked: (await progress(c, p, files)).checked }
  }),
  verifyDelivery: endpoint(
    z.strictObject({ ...read, start: z.number().int().min(0) }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer')
      const v = await claim(c, p)
      writable(v.info)
      ready(v)
      const files = await manifest(c, v)
      const { id, list, prior, checked, total } = await progress(c, p, files)
      if (p.start < checked || checked === total) return { checked, total }
      ensure(p.start === checked, changed, 'changed')
      const slice = files.slice(checked, checked + 3)
      await mapLimit(
        slice,
        async (f, i) => {
          const raw = await rawSource(c, f.proof)
          if (v.info.prepared?.proof.sha !== raw.proof.sha) {
            await outward(
              raw.title,
              raw.bytesData,
              v.row.data.edition.private ? 'private' : v.row.data.edition.code,
              checked + i === 0,
            )
          } else
            ensure(
              (await staticPdf(raw.bytesData)).length === v.info.prepared.pages,
              'The PDF is incomplete.',
            )
        },
        2,
      )
      await ensureUnchanged(c, v.packet)
      const result = { checked: checked + slice.length, total, list, at: Date.now() }
      await c.store.append(
        'release-check',
        id,
        prior?.version ?? 0,
        'Validated file batch',
        String(checked),
        result,
      )
      return { checked: result.checked, total }
    },
  ),
  approvePacket: endpoint(
    z.strictObject({
      ...packetInput,
      reason: explanation,
      checked: z.literal(true),
      pages: z.number().int().positive(),
      digest: z.string().length(64),
    }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer')
      const v = await claim(c, p)
      writable(v.info)
      ready(v)
      ensure(
        v.info.prepared?.pages === p.pages && v.info.prepared.proof.sha === p.digest,
        'Review the full current PDF before approval.',
      )
      const files = await manifest(c, v)
      const check = await progress(c, p, files)
      ensure(check.checked === check.total, 'Complete validation of the supporting files.')
      await stable(c, v.row, v.info)
      v.info.enclosures = files
      v.info.approval = stamp(c.actor, p.reason)
      return savePacket(c, v.packet, 'Approved submission package', p.op)
    },
  ),
  compareForm: endpoint(z.strictObject({ ...read, signed: ref }), async (ctx, p) => {
    const c = active(ctx, 'officer')
    const v = await claim(c, p)
    roleOfficer(c, v)
    ready(v)
    const prepared = v.info.prepared
    ensure(
      !v.info.sign && prepared?.kind === 'form' && p.signed.kind === 'file',
      'Select an unsigned approval and upload the signed form.',
    )
    const home = await checkHome(c.cfg, c.actor)
    ensure(
      p.signed.page === home.id && prepared.proof.page === home.id,
      'Keep both forms on the restricted storage page.',
    )
    const [original, signed] = await Promise.all([
      rawSource(c, prepared.proof),
      rawSource(c, p.signed),
    ])
    ensure(
      original.proof.sha === prepared.proof.sha &&
        signed.proof.sha !== original.proof.sha &&
        extension(signed.title) === 'pdf',
      'Select the signed PDF for the current approved form.',
    )
    const approved = await staticPdf(original.bytesData, true)
    const returned = await staticPdf(signed.bytesData, true)
    ensure(approved.length === prepared.pages, 'Check the full approved PDF.')
    compareSigned(approved, returned)
    await ensureUnchanged(c, v.packet)
    await checkpoint(c, v.packet).compared(signed.proof)
    return { pages: approved.length }
  }),
  attestPacket: endpoint(
    z.strictObject({
      ...packetInput,
      reason: explanation,
      pages: z.number().int().positive(),
      signed: ref.optional(),
      printed: z.boolean(),
      reviewed: z.literal(true),
    }),
    async (ctx, p) => {
      const c = active(ctx, 'officer')
      const v = await claim(c, p)
      const guide = roleOfficer(c, v)
      ready(v)
      ensure(
        !v.info.sign,
        'The officer already checked this copy. Reopen the package to replace it.',
      )
      const prepared = v.info.prepared
      ensure(prepared?.pages === p.pages, 'Compare every page of the current copy.')
      ensure(!guide.copies || p.printed, 'Confirm the required number of printed copies.')
      let proof: Proof | undefined
      if (prepared.kind === 'form') {
        ensure(p.signed?.kind === 'file', 'Upload the externally signed PDF first.')
        const home = await checkHome(c.cfg, c.actor)
        ensure(p.signed.page === home.id, 'Keep the signed PDF on the restricted storage page.')
        proof = await checkpoint(c, v.packet).requireComparison(p.signed)
      } else
        ensure(
          !p.signed,
          'Review the assigned documents and attest through the designated channel.',
        )
      guide.printed = p.printed
      v.info.sign = {
        ...stamp(c.actor, p.reason),
        mode: proof ? 'Signed' : 'Attested',
        proof,
        compared: p.pages,
      }
      await stable(c, v.row, v.info)
      return savePacket(
        c,
        v.packet,
        proof ? 'Verified externally signed form' : 'Officer checked final files',
        p.op,
      )
    },
  ),
  saveEmail: endpoint(
    z.strictObject({ ...packetInput, message: z.string().trim().min(4).max(4000) }),
    async (ctx, p) => {
      const c = active(ctx, 'officer')
      const v = await claim(c, p)
      const guide = roleOfficer(c, v)
      ready(v)
      deliveryFiles(v.info, c.actor)
      ensure(guide.channel === 'Email', 'The instructions specify a different channel.')
      ensure(
        cleanDelivery(p.message) && !/[\p{Cc}\p{Cf}]/u.test(p.message.replace(/[\t\n\r]/g, '')),
        'Remove internal addresses and control characters before saving this message.',
      )
      await stable(c, v.row, v.info)
      v.info.message = p.message
      return savePacket(c, v.packet, 'Saved email draft', p.op)
    },
  ),
  authorisedFiles: endpoint(z.strictObject(read), async (ctx, p) => {
    const c = active(ctx, 'officer')
    const v = await claim(c, p)
    roleOfficer(c, v)
    ready(v)
    const files = deliveryFiles(v.info, c.actor)
    await stable(c, v.row, v.info)
    await ensureUnchanged(c, v.packet)
    return files
  }),
  recordReceipt: endpoint(
    z.strictObject({ ...packetInput, receipt: receiptInput, proof: ref }),
    async (ctx, p) => {
      const c = active(ctx, 'officer')
      const v = await claim(c, p)
      roleOfficer(c, v)
      ready(v)
      const files = deliveryFiles(v.info, c.actor)
      const home = await checkHome(c.cfg, c.actor)
      ensure(p.proof.page === home.id, 'Store the receipt on the restricted storage page.')
      const proof = await readSource(c, p.proof)
      const all = [...v.docs.map((d) => d.proof), ...linkedFiles(v.info)]
      confirmReceipt(
        p.receipt,
        proof.proof,
        proof.title,
        proof.document.parts.join('\n'),
        all,
        c.cfg.zone,
      )
      await stable(c, v.row, v.info)
      await verifyCurrent(c, [proof.proof])
      const at = Date.now()
      v.info.receipt = { ...p.receipt, files, proof: proof.proof, by: c.actor, at }
      v.row.data.filed = { id: p.id, at }
      await c.store.together([
        {
          kind: 'submission',
          id: p.id,
          expected: v.packet.version,
          action: 'Recorded delivery confirmation',
          op: p.op,
          data: v.info,
        },
        {
          kind: 'review',
          id: p.id,
          expected: v.row.version,
          action: 'Filed approved version ' + v.info.number,
          op: p.op,
          data: v.row.data,
        },
      ])
      return { id: p.id, version: p.version + 1 }
    },
  ),
}
