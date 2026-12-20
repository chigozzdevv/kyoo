import { z } from 'zod'
import { mapLimit } from '../integrations/http'
import { discover } from '../integrations/search'
import {
  approvedPage,
  attachments,
  current,
  pageRecord,
  present,
  readSource,
  verifyCurrent,
} from '../integrations/sources'
import { key } from '../shared/access'
import { changed, ensure, Problem, permit } from '../shared/errors'
import {
  accepted,
  type Coverage,
  decision,
  explanation,
  type Reading,
  type Review,
  type SearchState,
  type SourcePage,
  type Trace,
} from '../shared/review'
import { baseRef, type Ref, ref, revKey } from '../shared/source'
import { mayReadEdition, sourcesOf } from './catalogue'
import { type Active, active, endpoint } from './context'
import { activeRequest, publicScan, references } from './coverage'
import { courseMap } from './credits'
import { acceptEvidence, approveCheck, stamp, unfinished } from './decisions'
import {
  assess,
  identifyDuplicates,
  makeCandidate,
  matchSource,
  matchUpload,
  upsertCandidate,
} from './evidence'
import { checkFor, currentRules, itemFor } from './expectations'
import {
  academicUser,
  commitReview,
  linkedProgramme,
  modify,
  reviewInput,
  reviews,
} from './reviews'
import { startSearch } from './searchPlan'

function track(s: SearchState, line: Coverage) {
  const old = s.coverage.find(
    (v) => v.source === line.source && v.issue === line.issue && v.failed === line.failed,
  )
  if (old) {
    old.at = line.at
    old.count += line.count
  } else s.coverage.push(line)
}
function enqueue(s: SearchState, ref: Ref, trace: Trace) {
  const id = revKey(ref)
  if (s.seen.includes(id)) {
    const q = s.read.find((x) => revKey(x.ref) === id)
    if (q && trace.via === 'Teamwork Graph') q.trace = trace
    return
  }
  if (s.seen.length >= 1600) {
    s.unchecked = (s.unchecked || 0) + 1
    return
  }
  s.seen.push(id)
  s.read.push({ ref: baseRef(ref), trace })
}
function pageTask(s: SearchState, p: SourcePage, after?: string) {
  if (!after) return
  if (after === p.cursor || s.pages.length > 200 || (p.depth || 0) >= 90) {
    s.unchecked = (s.unchecked ?? 0) + 1
    return
  }
  s.pages.push({ ...p, cursor: after, depth: (p.depth || 0) + 1 })
}
async function searchPage(c: Active, r: Review, s: SearchState, p: SourcePage, id: string) {
  if (p.source === 'Restricted uploads') {
    const rows = await attachments(c, p.term, p.cursor)
    const root = p.anchor
    for (const m of rows.results)
      enqueue(s, m.ref, {
        via: root ? 'Teamwork Graph' : p.term === c.cfg.home ? 'Restricted uploads' : 'Confluence',
        from: root,
      })
    pageTask(s, p, rows.more)
    track(s, { source: p.source, at: Date.now(), count: rows.results.length })
    return
  }
  if (p.source === 'Previous review') {
    const rows = await reviews(c, p.cursor, 15)
    const can = await present(
      c,
      rows.flatMap((r) => sourcesOf(r.data.edition)),
    )
    const refs = rows
      .filter((row) => row.id !== id && mayReadEdition(row.data.edition, can))
      .flatMap((row) =>
        currentRules(row.data).flatMap((ch) =>
          ch.items
            .filter((i) => i.kind === 'calendar' || row.data.programme === r.programme)
            .flatMap((i) => accepted(i).map((x) => x.proof)),
        ),
      )
    const access = await present(c, refs)
    let count = 0
    for (const prev of refs) {
      const latest = access(prev).record
      if (latest) {
        enqueue(s, latest.ref, { via: 'Previous review' })
        count++
      }
    }
    track(s, { source: p.source, at: Date.now(), count })
    pageTask(s, p, rows.length === 15 ? rows.at(-1)?.id : undefined)
    return
  }
  const anchor =
    p.source === 'Teamwork Graph'
      ? (p.anchor ?? pageRecord(await approvedPage(c, p.term)).ref)
      : undefined
  const found = await discover(c, {
    source: p.source,
    term: anchor ? '' : p.term,
    after: p.cursor,
    anchor,
  })
  if (anchor && p.source === 'Teamwork Graph')
    enqueue(s, anchor, { via: anchor.kind === 'jira' ? 'Jira' : 'Confluence' })
  for (const hit of found.results) {
    enqueue(s, hit.ref, { via: p.source, from: anchor })
    if (hit.ref.kind === 'page') {
      const task = s.pages.find(
        (x) => x.source === 'Restricted uploads' && x.term === hit.ref.page && !x.cursor,
      )
      if (task && anchor) task.anchor = anchor
      if (!task && s.pages.length < 200)
        s.pages.push({ source: 'Restricted uploads', term: hit.ref.page, anchor })
    }
    if (
      hit.ref.kind === 'jira' &&
      p.source === 'Jira' &&
      !p.cursor &&
      s.pages.filter((x) => x.source === 'Teamwork Graph').length < 3
    )
      s.pages.push({ source: 'Teamwork Graph', term: '', anchor: hit.ref })
  }
  track(s, {
    source: p.source,
    at: found.checkedAt,
    count: found.results.length,
    issue: found.issue,
    failed: !!found.issue && !found.results.length,
  })
  pageTask(s, p, found.after)
}
async function inspect(c: Active, r: Review, s: SearchState, entry: Reading) {
  try {
    const data = await readSource(c, entry.ref)
    if (entry.trace.from) await current(c, entry.trace.from)
    matchSource(r, data, entry.trace)
    if (data.document.issue) {
      s.warnings++
      track(s, {
        source: entry.trace.via,
        at: Date.now(),
        count: 1,
        issue:
          entry.ref.kind === 'page'
            ? 'Some pages contained no readable text. Check their attachments.'
            : 'Some documents are unreadable or unsupported. Check the records manually.',
      })
    }
  } catch {
    s.failed.push(entry)
    track(s, {
      source: entry.trace.via,
      at: Date.now(),
      count: 1,
      issue: 'Some sources are unavailable or changed. Check their access and versions.',
      failed: true,
    })
  }
  s.processed++
}
const step = z.strictObject({ ...reviewInput, scan: z.uuid() })
const choose = { ...reviewInput, check: key }
const forItem = { ...choose, item: key }
const redact = (s: string) =>
  s.length <= 260 ? s : 'This source was unavailable. Recheck its connection.'
export const investigations = {
  matchUploads: endpoint(
    z.strictObject({ ...reviewInput, files: z.array(ref).min(1).max(4) }),
    async (ctx, p) => {
      const c = academicUser(ctx)
      const row = await modify(c, p)
      unfinished(row.data)
      permit(p.files.every((f) => f.kind === 'file' && f.page === c.cfg.home))
      const sources = await mapLimit(p.files, (f) => readSource(c, f), 2)
      const unmatched: string[] = []
      for (const s of sources) {
        if (s.document.issue || !matchUpload(row.data, s).length) unmatched.push(revKey(s.proof))
      }
      await verifyCurrent(
        c,
        sources.map((s) => s.proof),
      )
      const saved =
        unmatched.length === sources.length
          ? { id: row.id, version: row.version }
          : await commitReview(c, row, 'Matched uploaded evidence', p.op)
      return { ...saved, unmatched }
    },
  ),
  creditDetails: endpoint(
    z.strictObject({
      id: key,
      version: z.number().int().positive(),
      check: key,
      item: key,
      source: ref,
    }),
    async (ctx, p) => {
      const c = active(ctx, 'lead', 'reviewer', 'officer')
      const row = await modify(c, p, true)
      const { rule, check } = checkFor(row.data, p.check)
      const m = itemFor(check, p.item).options.find((x) => revKey(x.proof) === revKey(p.source))
      ensure(
        m && rule.policy && row.data.profile,
        'Open the specific curriculum map on this requirement.',
      )
      const s = await readSource(c, p.source, true)
      ensure(m.proof.sha === s.proof.sha, changed, 'changed')
      const result = courseMap(s.document, row.data.profile, rule.policy)
      await current(c, p.source)
      return result
    },
  ),
  startSearch: endpoint(z.strictObject(reviewInput), async (ctx, p) => {
    const c = academicUser(ctx),
      row = await modify(c, p)
    const r = row.data
    ensure(
      !r.scan ||
        r.scan.completed ||
        r.scan.paused ||
        r.scan.by === c.actor ||
        Date.now() - row.at > 120000,
      'A colleague is searching. Refresh in two minutes before taking over.',
    )
    const q = await linkedProgramme(c, r)
    r.scan = startSearch(c, r, q?.data)
    return commitReview(c, row, 'Started evidence search', p.op)
  }),
  controlSearch: endpoint(
    step.extend({ action: z.enum(['pause', 'resume', 'finish']) }),
    async (ctx, p) => {
      const c = academicUser(ctx),
        row = await modify(c, p)
      const s = row.data.scan
      ensure(s && s.id === p.scan && !s.completed, changed, 'changed')
      permit(s.by === c.actor)
      if (p.action === 'pause') s.paused = Date.now()
      else if (p.action === 'finish') {
        s.unchecked = (s.unchecked ?? 0) + s.read.length + s.pages.length
        s.completed = Date.now()
        delete s.paused
      } else delete s.paused
      return commitReview(
        c,
        row,
        p.action === 'pause'
          ? 'Paused search'
          : p.action === 'finish'
            ? 'Stopped with unchecked sources'
            : 'Resumed search',
        p.op,
      )
    },
  ),
  searchNext: endpoint(step, async (ctx, p) => {
    const c = academicUser(ctx),
      row = await modify(c, p)
    const r = row.data,
      s = r.scan
    ensure(s && s.id === p.scan && !s.completed && !s.paused, changed, 'changed')
    permit(s.by === c.actor)
    if (s.pages.length && (s.attempt < 3 || !s.read.length || s.attempt % 3 === 0)) {
      const jobs = s.pages.splice(0, 2)
      await mapLimit(jobs, async (task) => {
        try {
          await searchPage(c, r, s, task, p.id)
        } catch (e) {
          track(s, {
            source: task.source,
            at: Date.now(),
            count: 0,
            failed: true,
            issue:
              e instanceof Problem
                ? redact(e.message)
                : 'The source could not be checked. Retry search or link the relevant record.',
          })
        }
      })
    } else {
      const batch = s.read.splice(0, 6)
      await mapLimit(batch, (entry) => inspect(c, r, s, entry), 3)
    }
    s.attempt++
    if (!s.read.length && !s.pages.length) s.completed = Date.now()
    if (s.attempt % 40 === 0 && !s.completed) s.paused = Date.now()
    const saved = await commitReview(
      c,
      row,
      s.completed
        ? 'Checked evidence sources'
        : s.paused
          ? 'Paused after a search batch'
          : 'Checked source batch',
      p.op,
    )
    return {
      ...saved,
      scan: publicScan(r, c.actor),
      counts: currentRules(r).map((ch) => ({
        id: ch.id,
        total: ch.items.length,
        matched: ch.items.filter((i) =>
          i.options.some((m) => m.result === 'match' && !m.duplicateOf),
        ).length,
      })),
    }
  }),
  linkEvidence: endpoint(z.strictObject({ ...forItem, source: ref }), async (ctx, p) => {
    const c = academicUser(ctx),
      row = await modify(c, p),
      r = row.data
    unfinished(r)
    const { check, rule } = checkFor(r, p.check)
    const it = itemFor(check, p.item)
    ensure(!it.missing && !check.exception, 'Confirm the baseline and applicability first.')
    ensure(
      !activeRequest(r, it.id),
      'Respond to the open request or withdraw it with a reason before linking a different source.',
    )
    const data = await readSource(c, p.source)
    const a = assess(rule, it, data, r.profile)
    const old = it.options.find((m) => revKey(m.proof) === revKey(data.proof))
    if (old?.rejected)
      ensure(false, 'Choose a new revision. The reviewer already returned this version.')
    if (it.accepted) {
      if (it.accepted.matches.includes(revKey(data.proof))) return { id: p.id, version: p.version }
      delete it.accepted
      delete check.approved
    }
    upsertCandidate(it, makeCandidate(data, a, { via: 'Direct' }))
    identifyDuplicates(check)
    await verifyCurrent(c, [data.proof, ...(it.basis ? [it.basis] : [])])
    return commitReview(c, row, 'Linked a source version', p.op)
  }),
  rejectSource: endpoint(
    z.strictObject({ ...forItem, source: ref, reason: explanation }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer'),
        row = await modify(c, p),
        r = row.data
      unfinished(r)
      const { check } = checkFor(r, p.check),
        it = itemFor(check, p.item)
      ensure(!activeRequest(r, it.id), 'Return the response through the open request.')
      const source = it.options.find((m) => revKey(m.proof) === revKey(p.source))
      ensure(source, 'Check the linked version.', 'changed')
      await current(c, p.source)
      source.retired = stamp(c.actor, p.reason)
      if (it.accepted?.matches.includes(revKey(p.source))) {
        delete it.accepted
        delete check.approved
      }
      identifyDuplicates(check)
      return commitReview(c, row, 'Set aside evidence with a reason', p.op)
    },
  ),
  decideEvidence: endpoint(
    z.strictObject({ ...choose, picks: z.array(decision).min(1).max(250) }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer'),
        row = await modify(c, p),
        r = row.data
      const { check } = checkFor(r, p.check)
      const [can, q] = await Promise.all([
        present(c, references({ ...r, checks: [check] })),
        linkedProgramme(c, r),
      ])
      const proofs = acceptEvidence(r, p.check, p.picks, c, c.cfg.separate, can, q?.data)
      await verifyCurrent(c, proofs)
      return commitReview(
        c,
        row,
        'Accepted ' + p.picks.length + ' evidence version' + (p.picks.length === 1 ? '' : 's'),
        p.op,
      )
    },
  ),
  approveRequirement: endpoint(z.strictObject(choose), async (ctx, p) => {
    const c = active(ctx, 'reviewer'),
      row = await modify(c, p),
      r = row.data
    const { check } = checkFor(r, p.check)
    const [can, q] = await Promise.all([
      present(c, references({ ...r, checks: [check] })),
      linkedProgramme(c, r),
    ])
    const proofs = approveCheck(r, p.check, c, c.cfg.separate, can, q?.data)
    await verifyCurrent(c, proofs)
    return commitReview(c, row, 'Approved requirement', p.op)
  }),
}
