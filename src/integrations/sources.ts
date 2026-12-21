import { createHash, randomUUID } from 'node:crypto'
import api, { route } from '@forge/api'
import type { Active } from '../server/context'
import { once } from '../server/operations'
import { adfText, extract, storageText } from '../server/text'
import { listingIds, newestRefs, verifyListing } from '../server/versions'
import type { Page } from '../shared/access'
import { ensure, Problem, permit } from '../shared/errors'
import {
  allowedTypes,
  extension,
  MAX_BYTES,
  type Proof,
  type RecordInfo,
  type Ref,
  refKey,
  revKey,
  type SourceData,
  sameRevision,
  type TextFile,
  type Viewable,
} from '../shared/source'
import { jira, mapLimit, response, wiki } from './http'
import { page, privatePage } from './setup'

export const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
type Raw = RecordInfo & { bytesData: Buffer; proof: Proof }
type Attachment = {
  id: string
  pageId: string
  title: string
  status: string
  fileSize: number
  mediaType: string
  version: { number: number; createdAt: string; authorId: string }
}
type List<T> = { results: T[]; _links?: { next?: string } }
type WikiPage = {
  id: string
  title: string
  status: string
  spaceId: string
  version: { number: number; createdAt: string; authorId: string }
  subtype?: string
  body?: { storage?: { value: string } }
}
export function cursor(url?: string) {
  if (url) {
    const next = new URL(url, 'https://local.invalid').searchParams.get('cursor')
    ensure(next, 'The source returned an incomplete page. Retry this search.')
    return next
  }
}
const pageUrl = (id: string) => '/wiki/pages/viewpage.action?pageId=' + encodeURIComponent(id)
export function pageRecord(p: Page): RecordInfo {
  return {
    title: p.title,
    ref: { kind: 'page', page: p.id, id: p.id, space: p.space, version: p.version },
    href: pageUrl(p.id) + '&pageVersion=' + p.version,
    type: 'Confluence page',
  }
}
function attachment(a: Attachment, p: Page): RecordInfo {
  permit(a.pageId === p.id && a.status === 'current' && a.version?.number > 0)
  return {
    title: a.title,
    bytes: a.fileSize,
    type: a.mediaType,
    updated: a.version.createdAt,
    author: a.version.authorId,
    ref: { kind: 'file', id: a.id, page: p.id, space: p.space, version: a.version.number },
    href:
      pageUrl(p.id) +
      '&preview=/' +
      p.id +
      '/' +
      a.id.replace(/^att/, '') +
      '/' +
      encodeURIComponent(a.title),
  }
}
export async function approvedPage(c: Active, id: string) {
  const p = await page(id)
  permit(c.cfg.spaces.includes(p.space) || c.cfg.responseSpace === p.space)
  return p
}
export async function attachments(c: Active, id: string, after?: string, name?: string) {
  return pageAttachments(await approvedPage(c, id), after, name)
}
async function pageAttachments(p: Page, after?: string, name?: string) {
  const id = p.id
  const params = new URLSearchParams({ limit: '100', status: 'current' })
  if (after) params.set('cursor', after)
  if (name) params.set('filename', name)
  const result = await wiki<List<Attachment>>(route`/wiki/api/v2/pages/${id}/attachments?${params}`)
  return { results: result.results.map((a) => attachment(a, p)), more: cursor(result._links?.next) }
}
type JiraDoc = {
  id: string
  key: string
  fields: { project: { key: string }; summary: string; description?: unknown; updated: string }
}
export function issueRecord(row: JiraDoc): RecordInfo {
  return {
    title: row.key + ' · ' + row.fields.summary,
    type: 'Jira work item',
    href: '/browse/' + encodeURIComponent(row.key),
    updated: row.fields.updated,
    ref: {
      kind: 'jira',
      page: row.id,
      id: row.id,
      space: row.fields.project.key,
      version: Date.parse(row.fields.updated),
    },
  }
}
async function issue(c: Active, id: string) {
  const r = await jira<JiraDoc>(
    route`/rest/api/3/issue/${id}?fields=project,summary,description,updated`,
  )
  permit(r.fields.project.key === c.cfg.project && r.id === id)
  return r
}
export async function current(c: Active, r: Ref): Promise<RecordInfo> {
  if (r.kind === 'jira') {
    permit(r.id === r.page && r.space === c.cfg.project)
    return issueRecord(await issue(c, r.id))
  }
  permit(c.cfg.spaces.includes(r.space) || c.cfg.responseSpace === r.space)
  const p = await approvedPage(c, r.page)
  permit(p.space === r.space)
  if (r.kind === 'page') {
    permit(p.id === r.id)
    return pageRecord(p)
  }
  const a = await wiki<Attachment>(route`/wiki/api/v2/attachments/${r.id}`)
  permit(a.id === r.id)
  return attachment(a, p)
}
export async function present(
  c: Active,
  refs: Ref[],
  direct: boolean | ReadonlySet<string> = false,
) {
  const byResource = newestRefs(refs)
  const available = new Map<string, RecordInfo>()
  const buckets = new Map<string, Ref[]>()
  for (const r of byResource.values()) {
    const k = r.kind === 'jira' ? 'jira:' + r.id : r.space + ':' + r.page
    const all = buckets.get(k) || []
    all.push(r)
    buckets.set(k, all)
  }
  await mapLimit([...buckets.values()], async (rows) => {
    const first = rows[0]
    try {
      if (first.kind === 'jira' || rows.length === 1) {
        const found = await current(c, first)
        available.set(refKey(found.ref), found)
        return
      }
      const p = await approvedPage(c, first.page)
      permit(p.space === first.space)
      const root = pageRecord(p)
      available.set(refKey(root.ref), root)
      const files = rows.filter((r) => r.kind === 'file')
      const wanted = listingIds(files, direct)
      let after: string | undefined
      try {
        for (let i = 0; i < 10 && wanted.size; i++) {
          const result = await pageAttachments(p, after)
          for (const item of result.results)
            if (wanted.delete(item.ref.id)) available.set(refKey(item.ref), item)
          after = result.more
          if (!after) break
        }
      } catch {
        // Listing is an optimisation. Recheck each outstanding file as the user
        // against its exact parent instead of failing the entire page.
      }
      // The Confluence collection can lag behind the attachment endpoint after a write.
      // Decisions use live per-attachment reads even when the list appears unchanged.
      await mapLimit(
        files.filter((r) => !verifyListing(r, available.get(refKey(r)))),
        async (r) => {
          available.delete(refKey(r))
          try {
            const a = await wiki<Attachment>(route`/wiki/api/v2/attachments/${r.id}`)
            permit(a.id === r.id)
            const exact = attachment(a, p)
            if (verifyListing(r, exact)) available.set(refKey(r), exact)
          } catch {
            /* Permission changes always suppress metadata. */
          }
        },
        5,
      )
    } catch {
      /* Returning no identifiers or metadata is the only safe fallback on source failure. */
    }
  })
  return (r: Ref): Viewable => {
    const record = available.get(refKey(r))
    return record ? { record, stale: !sameRevision(record.ref, r) } : { denied: true }
  }
}
export function requireFresh(view: (r: Ref) => Viewable, refs: Ref[]) {
  for (const r of refs) {
    const v = view(r)
    ensure(
      v.record,
      'A required record is inaccessible. Restore access or replace it before continuing.',
      'access',
    )
    ensure(!v.stale, 'A source changed. Recheck its latest version before continuing.', 'changed')
  }
}
export async function rawSource(c: Active, r: Ref, history = false): Promise<Raw> {
  const latest = await current(c, r)
  const same = sameRevision(r, latest.ref)
  ensure(
    same || (history && r.version < latest.ref.version && r.kind !== 'jira'),
    'This source changed. Inspect the current version before deciding.',
    'changed',
  )
  let info = latest,
    bytesData: Buffer
  if (r.kind === 'page') {
    const v = await wiki<WikiPage>(
      route`/wiki/api/v2/pages/${r.id}?version=${r.version}&body-format=storage`,
    )
    permit(
      v.id === r.id &&
        v.spaceId === r.space &&
        v.version.number === r.version &&
        typeof v.body?.storage?.value === 'string',
    )
    bytesData = Buffer.from(v.body.storage.value)
    info = {
      ...pageRecord({ id: v.id, title: v.title, version: v.version.number, space: v.spaceId }),
      updated: v.version.createdAt,
      author: v.version.authorId,
    }
  } else if (r.kind === 'jira') {
    const v = await issue(c, r.id)
    ensure(
      sameRevision(issueRecord(v).ref, r),
      'The Jira issue changed. Refresh the source.',
      'changed',
    )
    bytesData = Buffer.from(v.fields.summary + '\n' + adfText(v.fields.description))
  } else {
    if (!same) {
      const prior = await wiki<Attachment>(
        route`/wiki/api/v2/attachments/${r.id}?version=${r.version}`,
      )
      permit(prior.id === r.id && prior.version.number === r.version && prior.pageId === r.page)
      info = attachment({ ...prior, status: 'current' }, await approvedPage(c, r.page))
    }
    ensure(
      (info.bytes || 0) > 0 && (info.bytes || 0) <= MAX_BYTES,
      'This file is empty or larger than 12 MB. Link a smaller accessible copy.',
    )
    const raw = await response(
      () =>
        api
          .asUser()
          .requestConfluence(
            route`/wiki/rest/api/content/${r.page}/child/attachment/${r.id}/download?version=${r.version}`,
            { redirect: 'follow' },
          ),
      'Confluence',
      true,
      'download',
    )
    bytesData = Buffer.from(await raw.arrayBuffer())
    ensure(
      bytesData.length === Number(info.bytes),
      'Confluence returned an incomplete copy. Refresh the file and try again.',
      'retry',
    )
  }
  ensure(bytesData.length <= MAX_BYTES, 'Split this document into smaller sections.')
  const proof = { ...info.ref, sha: hash(bytesData), size: bytesData.length }
  if ('sha' in r)
    ensure(
      proof.sha === r.sha,
      'The saved file fingerprint no longer matches. Inspect the source.',
      'changed',
    )
  return { ...info, proof, bytesData }
}
export async function readSource(c: Active, r: Ref, history = false): Promise<SourceData> {
  return parseSource(await rawSource(c, r, history))
}
export async function parseSource({ bytesData, ...info }: Raw): Promise<SourceData> {
  const r = info.ref
  let document: TextFile
  if (r.kind === 'file') document = await extract(info.title, bytesData)
  else {
    try {
      const t =
        r.kind === 'page' ? storageText(bytesData.toString('utf8')) : bytesData.toString('utf8')
      document = t.trim()
        ? { parts: [t] }
        : { parts: [], issue: 'The source has no readable body. Inspect its attachments.' }
    } catch {
      document = { parts: [], issue: 'Unable to read the source body. Attach an accessible copy.' }
    }
  }
  return { ...info, document }
}
export async function verifyCurrent(c: Active, proofs: Proof[]) {
  const set = [...new Map(proofs.map((p) => [revKey(p), p])).values()]
  requireFresh(await present(c, set, true), set)
}
export function validateFile(name: string, data: Uint8Array) {
  const ext = extension(name)
  ensure(Object.hasOwn(allowedTypes, ext), 'Choose a supported document or image.')
  ensure(
    data.byteLength > 0 && data.byteLength <= MAX_BYTES,
    'Choose a non-empty file of up to 12 MB.',
  )
  const prefix = Buffer.from(data.subarray(0, 10)).toString('hex')
  const magic: Record<string, string> = {
    pdf: '255044462d',
    png: '89504e470d0a1a0a',
    jpg: 'ffd8ff',
    jpeg: 'ffd8ff',
    docx: '504b0304',
    xlsx: '504b0304',
  }
  if (magic[ext]) ensure(prefix.startsWith(magic[ext]), 'The file type does not match its content.')
  else ensure(!data.includes(0), 'Use a valid UTF-8 file.')
  return allowedTypes[ext as keyof typeof allowedTypes]
}
export async function writeFile(
  c: Active,
  destination: string,
  allowed: string[],
  original: string,
  bytes: Buffer,
  op: string,
  prior?: Proof,
) {
  const type = validateFile(original, bytes)
  const title = original.normalize('NFKC').replace(/[^\p{L}\p{N}_. ()-]/gu, '_')
  ensure(title.length >= 3 && title.length <= 146, 'Use a shorter filename with a file extension.')
  const p = await approvedPage(c, destination)
  const fingerprint = hash(bytes)
  const named = (token: string) =>
    title.slice(0, title.lastIndexOf('.')) + ' · ' + token.slice(5, 17) + '.' + extension(title)
  const replace =
    prior && prior.page === destination && prior.kind === 'file'
      ? await current(c, prior)
      : undefined
  const previous =
    replace && prior && extension(replace.title) === extension(title) && replace.author === c.actor
      ? prior
      : undefined
  const check = () => privatePage(p.id, allowed, c.actor, true)
  await check()
  const id = await once<string>(c.store, {
    key: 'file:' + destination + ':' + op,
    createOnlyAttachment: !previous,
    input: { fingerprint, title, destination, previous: previous && revKey(previous) },
    lookup: async (token) => {
      if (previous) {
        const now = await current(c, previous)
        if (sameRevision(previous, now.ref)) return
        ensure(
          now.ref.version === previous.version + 1 &&
            now.author === c.actor &&
            (await rawSource(c, now.ref)).proof.sha === fingerprint,
          'This document changed in Confluence. Refresh before choosing a replacement.',
          'changed',
        )
        return now.ref.id
      }
      const found = await attachments(c, p.id, undefined, named(token))
      ensure(!found.more, 'Confirm the exact attachment before retrying this upload.')
      const matches = found.results.filter((a) => a.title === named(token))
      ensure(matches.length <= 1, 'Resolve the duplicate attachments before continuing.')
      return matches[0]?.ref.id
    },
    preflight: async () => {
      await check()
      if (previous) await verifyCurrent(c, [previous])
    },
    create: async (token) => {
      const boundary = '----Kyoo' + randomUUID().replaceAll('-', '')
      const body = Buffer.concat([
        Buffer.from(
          '--' +
            boundary +
            '\r\nContent-Disposition: form-data; name="file"; filename="' +
            (previous && replace ? replace.title.replace(/["\r\n]/g, '_') : named(token)) +
            '"\r\nContent-Type: ' +
            type +
            '\r\n\r\n',
        ),
        bytes,
        Buffer.from(
          '\r\n--' +
            boundary +
            '\r\nContent-Disposition: form-data; name="minorEdit"\r\n\r\ntrue\r\n--' +
            boundary +
            '--\r\n',
        ),
      ])
      const result = await wiki<{ id?: string; results?: { id: string }[] }>(
        previous
          ? route`/wiki/rest/api/content/${p.id}/child/attachment/${previous.id}/data`
          : route`/wiki/rest/api/content/${p.id}/child/attachment`,
        {
          method: 'POST',
          headers: {
            'X-Atlassian-Token': 'nocheck',
            'Content-Type': 'multipart/form-data; boundary=' + boundary,
          },
          body: Uint8Array.from(body).buffer,
        },
      )
      const id = result.results?.[0]?.id || result.id
      if (!id) throw new Problem('Confirm the upload in Confluence before retrying.', 'unknown')
      return id
    },
  })
  await check()
  const info = await current(c, { kind: 'file', space: p.space, page: p.id, id, version: 1 })
  if (previous)
    ensure(
      info.ref.id === previous.id && info.ref.version === previous.version + 1,
      'Check the newer attachment version in Confluence before continuing.',
      'changed',
    )
  const saved = await rawSource(c, info.ref)
  ensure(
    saved.proof.sha === fingerprint,
    'Confluence returned different bytes. Check the file before using this version.',
    'changed',
  )
  return { record: info, proof: saved.proof }
}
