import { activeFields, type Template } from '../forms/schema'
import { answersOf, outstanding } from '../forms/templates'
import { mapLimit } from '../integrations/http'
import { checkHome } from '../integrations/setup'
import { present, rawSource, readSource, writeFile } from '../integrations/sources'
import { academic } from '../shared/access'
import type { CreditMap } from '../shared/credits'
import { criterionLabel, filingLabel } from '../shared/delivery'
import { ensure } from '../shared/errors'
import { accepted, type Review } from '../shared/review'
import { labelAt, revKey } from '../shared/source'
import type { Packet, Prepared } from '../shared/submission'
import { abetReport } from './abetOutput'
import { answerSet } from './answerStore'
import type { Active } from './context'
import { acceptedProofs } from './coverage'
import { courseMap } from './credits'
import { currentRules } from './expectations'
import type { Revision } from './journal'
import { undergraduate } from './nucOutput'
import { ensureUnchanged, stable } from './packets'
import { type Output, Paper } from './pdf'
import { Sheets } from './sheets'

const cleanName = (s: string) =>
  s
    .normalize('NFC')
    .replace(/\s*·\s*[a-f\d]{12}\b/g, '')
    .replace(/https?:\/\/\S+|ari:cloud:\S+|\/wiki\/\S+/gi, '')
    .trim()
export const filename = (s: string) =>
  cleanName(s)
    .replace(/[^\p{L}\p{M}\p{N}_(). -]/gu, '-')
    .replace(/^\.+|[. ]+$/g, '')
    .slice(0, 100)
export async function evidenceIndex(c: Active, r: Review, p: Packet) {
  const partial = r.selected.length !== r.edition.rules.length
  const label = partial ? 'Internal evidence index · partial review' : 'Approved evidence index'
  const paper = await Paper.open(label, p.at)
  const sheets = new Sheets(paper, cleanName(p.institution))
  const view = await present(c, acceptedProofs(r))
  sheets.begin(label)
  sheets.text(
    filingLabel(
      ...[r.name, r.campus, r.edition.code, r.edition.commission, r.edition.edition, r.plan.cycle]
        .filter(Boolean)
        .map(cleanName),
    ),
  )
  sheets.text('Evidence version ' + p.number + ' · Checklist revision ' + p.review)
  sheets.text(
    partial
      ? 'Internal use only. This incomplete scope cannot be submitted. ' +
          (r.edition.rules.length - r.selected.length) +
          ' requirements excluded.'
      : 'This index lists approved evidence. Complete any required official documents separately.',
  )
  for (const check of currentRules(r)) {
    const rule = r.edition.rules.find((f) => f.id === check.id)
    ensure(rule, 'Restore the criterion mapping before preparing the index.')
    sheets.titleLine(criterionLabel(cleanName(rule.clause), cleanName(rule.title)), rule.id)
    if (check.exception) {
      sheets.text('Documented exception', rule.id)
      continue
    }
    const rows = check.items.flatMap((item) =>
      accepted(item).map((candidate) => {
        const doc = view(candidate.proof)
        ensure(
          doc.record && !doc.stale,
          'A source changed during preparation. Review the affected requirement.',
        )
        return [
          cleanName(item.title),
          cleanName(doc.record.title),
          labelAt(candidate.proof),
          candidate.proof.sha,
        ]
      }),
    )
    ensure(rows.length, 'Resolve each item before preparing the index.')
    sheets.tabular(['Item', 'Record', 'Version', 'SHA-256'], rows, rule.id, [3, 4, 1, 3])
  }
  return paper.finish(r.selected)
}
async function creditMaps(c: Active, r: Review) {
  const checks = currentRules(r).filter(
    (ch) => r.edition.rules.find((rule) => rule.id === ch.id)?.policy,
  )
  const profile = r.profile
  ensure(profile, 'Reconcile the programme record before verifying the course map.')
  const texts = new Map<string, Promise<Awaited<ReturnType<typeof readSource>>>>()
  const maps = await mapLimit(checks, async (check) => {
    const policy = r.edition.rules.find((rule) => rule.id === check.id)?.policy
    ensure(policy && !check.exception, 'A complete credit map is required for ' + check.id + '.')
    const candidates = check.items.filter((i) => i.kind !== 'additional').flatMap(accepted)
    ensure(candidates.length, 'Approve the full credit map before preparing Table 5-1.')
    const result: CreditMap[] = []
    for (const candidate of candidates) {
      const id = revKey(candidate.proof)
      const source = texts.get(id) ?? readSource(c, candidate.proof)
      texts.set(id, source)
      const map = courseMap((await source).document, profile, policy)
      ensure(
        map.tracks.every((t) => t.complete && t.eligible >= policy.minimum),
        'Reconcile all approved paths for ' + policy.category + '.',
      )
      result.push(map)
    }
    return result
  })
  return maps.flat()
}
export async function makeOutput(
  c: Active,
  packet: Revision<Packet>,
  row: Revision<Review>,
  t?: Template,
) {
  const p = packet.data
  if (!t) return evidenceIndex(c, row.data, p)
  const missing = outstanding(t, p)
  if (missing.length) {
    const section = t.sheets.find((s) => s.fields.some((f) => f.id === missing[0]))
    ensure(false, 'Approve the outstanding answers in ' + section?.title + ' first.')
  }
  ensure(
    p.blank && p.blank.sha === t.official?.sha,
    'Connect the verified original for this edition first.',
  )
  const active = activeFields(t, answersOf(p))
  const { entries, answers } = await answerSet(
    c.store,
    packet,
    active.map((f) => f.id),
  )
  for (const f of active)
    ensure(entries[f.id]?.approved, 'Review ' + f.title + ' before creating the PDF.')
  const source = await rawSource(c, p.blank)
  if (t.official.type === 'pdf') return undergraduate(source.bytesData, answers, p.at)
  if (p.assisted?.length)
    ensure(
      answers.usedAI.value === 'Yes' && answers.disclosure?.value,
      'Review the AI acknowledgement before preparing this report.',
    )
  return abetReport(t, source.bytesData, answers, p.at, await creditMaps(c, row.data))
}
export async function persistOutput(
  c: Active,
  packet: Revision<Packet>,
  row: Revision<Review>,
  out: Output,
  t?: Template,
): Promise<Prepared> {
  await ensureUnchanged(c, packet)
  await stable(c, row, packet.data, false)
  const p = packet.data
  const title = t?.code.replaceAll('/', '-') ?? 'Evidence-index'
  const name =
    filename(
      (row.data.profile?.code || row.data.edition.code) + '-' + title + '-' + row.data.plan.cycle,
    ) +
    '-v' +
    p.number +
    '.pdf'
  const home = await checkHome(c.cfg, c.actor)
  const readers = c.cfg.members.filter((m) => academic(m.roles)).map((m) => m.id)
  const saved = await writeFile(
    c,
    home.id,
    readers,
    name,
    out.bytes,
    'output:' + row.id + ':' + p.number + ':' + out.hash,
  )
  ensure(saved.proof.sha === out.hash, 'Reopen the stored copy and check its contents.')
  await ensureUnchanged(c, packet)
  return {
    proof: saved.proof,
    pages: out.pages,
    locations: out.locations,
    kind: !t ? 'index' : t.official?.type === 'pdf' ? 'form' : 'report',
    name,
    at: Date.now(),
  }
}
