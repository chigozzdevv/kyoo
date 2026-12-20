import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  Folder,
  GitFork,
  Link,
  LockKeyhole,
  Search,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { academic } from '../shared/access'
import { ensure } from '../shared/errors'
import {
  allowedTypes,
  baseRef,
  CHUNK,
  type Discovery,
  labelAt,
  MAX_BYTES,
  type Proof,
  type RecordInfo,
  type Ref,
  revKey,
} from '../shared/source'
import {
  call,
  external,
  Feedback,
  type Input,
  Loading,
  message,
  useAction,
  useDesk,
  useLoad,
} from './client'
import { Btn, Card, Field, Next, Note, Section, Select, Input as Text } from './parts'
export const uuid = () => crypto.randomUUID()
export const encode = (s: Uint8Array) => {
  let v = ''
  for (let i = 0; i < s.length; i += 8192) v += String.fromCharCode(...s.subarray(i, i + 8192))
  return btoa(v)
}
export function decode(s: string) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
}
export async function fingerprint(bytes: Uint8Array) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes)))]
    .map((i) => i.toString(16).padStart(2, '0'))
    .join('')
}
export function download(
  name: string,
  contents: Uint8Array | string,
  type = 'application/octet-stream',
) {
  const href = URL.createObjectURL(
    new Blob([typeof contents === 'string' ? contents : Uint8Array.from(contents)], { type }),
  )
  const a = document.createElement('a')
  a.href = href
  a.download = name.replace(/[\\/]/g, '_')
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60000)
}
export async function exactBytes(
  proof: Proof,
  fetcher = (offset: number) => call('filePart', { ref: baseRef(proof), offset, sha: proof.sha }),
) {
  const bytes = new Uint8Array(proof.size)
  for (let offset = 0; offset < proof.size; ) {
    const chunk = await fetcher(offset)
    const data = decode(chunk.data)
    ensure(
      data.byteLength && chunk.size === proof.size,
      'Download interrupted. Open the record and try again.',
    )
    bytes.set(data, offset)
    offset += data.byteLength
  }
  ensure((await fingerprint(bytes)) === proof.sha, 'Download failed a version check. Try again.')
  return bytes
}
export type Writer = (input: Input<'upload'>) => Promise<{ record: RecordInfo; proof: Proof }>
export async function sendFile(
  f: File,
  write: Writer = (p) => call('upload', p),
  progress?: (s: string) => void,
) {
  ensure(f.size > 0 && f.size <= MAX_BYTES, 'Select a file of up to 12 MB.')
  const op = uuid(),
    bytes = new Uint8Array(await f.arrayBuffer())
  const sha = await fingerprint(bytes)
  const one = f.size <= CHUNK
  try {
    if (!one) {
      for (let offset = 0; offset < f.size; offset += CHUNK) {
        progress?.('Uploading ' + Math.round((100 * offset) / f.size) + '%')
        await call('uploadPart', {
          op,
          seq: offset / CHUNK,
          data: encode(bytes.subarray(offset, offset + CHUNK)),
        })
      }
    }
    progress?.('Verifying the saved copy in Confluence…')
    return await write({
      name: f.name,
      op,
      sha,
      size: f.size,
      data: one ? encode(bytes) : undefined,
    })
  } catch (e) {
    if (!one) void call('discardUpload', { op }).catch(() => {})
    throw e
  }
}
type Pick = (s: RecordInfo) => void
export function Upload({
  onSelect,
  write,
  multiple = false,
  done,
  accept,
  label = 'Upload a file',
}: {
  onSelect: Pick
  write?: Writer
  multiple?: boolean
  done?: () => void
  label?: string
  accept?: string
}) {
  const [progress, update] = useState('')
  const { run, pending, error } = useAction()
  const [failures, report] = useState<string[]>([])
  async function send(files: File[]) {
    if (!files.length) return
    await run(async () => {
      report([])
      let completed = 0,
        next = 0
      const errors: string[] = []
      async function worker() {
        while (next < files.length) {
          const i = next++
          const file = files[i]
          try {
            update(completed + 1 + ' of ' + files.length + ' · Uploading to Confluence…')
            const { record } = await sendFile(file, write, files.length === 1 ? update : undefined)
            onSelect(record)
          } catch (e) {
            errors.push(file.name + ' — ' + message(e))
          }
          completed++
        }
      }
      await Promise.all(Array.from({ length: Math.min(files.length, 3) }, worker))
      report(errors)
      update(completed - errors.length + ' of ' + completed + ' saved')
      done?.()
    })
  }
  return (
    <div className="ky-stack">
      <div className="ky-options">
        <label className="qa-b qa-linebtn ky-upload">
          <FileUp />
          {label}
          <input
            type="file"
            disabled={pending}
            aria-label={label}
            multiple={multiple}
            accept={
              accept ??
              Object.keys(allowedTypes)
                .map((x) => '.' + x)
                .join(',')
            }
            onChange={(e) => {
              const files = Array.from(e.target.files ?? [])
              e.target.value = ''
              void send(files)
            }}
          />
        </label>
        <span role="status" className="qa-micro">
          {progress || 'Up to 12 MB per file'}
        </span>
      </div>
      <Feedback error={error || failures.join('\n')} />
    </div>
  )
}
export function RecordLink({ item, label }: { item: RecordInfo; label?: string }) {
  const { origin } = useDesk()
  return (
    <Btn className="qa-lean" onClick={() => void external(origin + item.href)}>
      {label ?? (item.ref.kind === 'jira' ? 'Open in Jira' : 'Open in Confluence')}
      <ArrowUpRight />
    </Btn>
  )
}
export function Inspect({
  source,
  initialPart = 1,
  history = false,
  close,
  select,
}: {
  source: Ref
  initialPart?: number
  history?: boolean
  close?: () => void
  select?: Pick
}) {
  const [[part, offset], show] = useState([Math.max(0, Math.min(399, initialPart - 1)), 0])
  const state = useLoad(
    () => call('inspect', { ref: baseRef(source), part, offset, history }),
    revKey(source) + '/' + part + '/' + offset,
  )
  const { run, error, pending } = useAction()
  const d = state.data
  if (!d)
    return (
      <div>
        {close && <Btn onClick={close}>Close record</Btn>}
        <Loading state={state} label="Checking source access…" />
      </div>
    )
  const { row } = d
  return (
    <div className="ky-stack ky-inspect">
      <Section
        action={
          close && (
            <Btn aria-label="Close record" className="qa-lean" onClick={close}>
              <X />
            </Btn>
          )
        }
      >
        {row.title}
      </Section>
      <div className="ky-space">
        <span className="qa-hint">
          {labelAt(row.ref)} · {row.type.split('/').pop()} · {row.proof.size.toLocaleString()} bytes
        </span>
        <RecordLink item={row} />
      </div>
      {d.issue && <Note>{d.issue}</Note>}
      {d.text && <div className="ky-wrap ky-text">{d.text}</div>}
      <div className="ky-space">
        {d.parts > 1 && (
          <div className="ky-options">
            <Btn aria-label="Previous part" disabled={!part} onClick={() => show([part - 1, 0])}>
              <ChevronLeft />
            </Btn>
            <Select
              label="Document part"
              bare
              choices={Array.from({ length: d.parts }, (_, i) => ({
                id: String(i),
                name: (/\.pdf$/i.test(row.title) ? 'Page ' : 'Part ') + (i + 1) + ' of ' + d.parts,
              }))}
              value={String(part)}
              set={(n) => show([Number(n), 0])}
            />
            <Btn
              aria-label="Next part"
              disabled={part + 1 >= d.parts}
              onClick={() => show([part + 1, 0])}
            >
              <ChevronRight />
            </Btn>
          </div>
        )}
        {offset > 0 && <Btn onClick={() => show([part, offset - 48000])}>Earlier text</Btn>}
        {offset + 48000 < d.length && (
          <Btn onClick={() => show([part, offset + 48000])}>More text</Btn>
        )}
        {source.kind === 'file' && (
          <Btn
            className="qa-lean"
            disabled={pending}
            onClick={() => void run(async () => download(row.title, await exactBytes(row.proof)))}
          >
            <Download /> Download this version
          </Btn>
        )}
        {select && (
          <Next icon={Check} onClick={() => select(row)}>
            Use this record
          </Next>
        )}
      </div>
      <Feedback error={error} pending={pending} />
    </div>
  )
}
export function Lookup({
  onSelect,
  initial,
  write,
  onlyPage = false,
  confluenceOnly = false,
  upload = true,
  anchor,
}: {
  onSelect: Pick
  initial?: string
  write?: Writer
  onlyPage?: boolean
  confluenceOnly?: boolean
  upload?: boolean
  anchor?: Ref
}) {
  const { auth, origin } = useDesk()
  const [query, set] = useState(initial ?? '')
  const [space, setSpace] = useState('')
  const [provider, choose] = useState<Discovery['source']>('Confluence')
  const [rows, results] = useState<RecordInfo[]>([])
  const [detail, view] = useState<Ref>()
  const [source, info] = useState<string>()
  const [cursor, next] = useState<string>()
  const [folder, open] = useState<RecordInfo>()
  const [start, setStart] = useState<Ref | undefined>(anchor)
  const [status, show] = useState('')
  const { run, pending, error } = useAction()
  const spaces = useLoad(() => call('sourceSpaces', {}), 'sources')
  function clear() {
    results([])
    next(undefined)
    view(undefined)
    open(undefined)
    show('')
    info(undefined)
  }
  function find(after?: string, attachment?: RecordInfo, graph?: Ref, storage = false) {
    if (!after) clear()
    void run(async () => {
      const f = storage ? await call('storage', {}) : attachment
      if (f) {
        open(f)
        const v = await call('attachments', { id: f.ref.page, after })
        results((prev) => (after ? [...prev, ...v.results] : v.results))
        next(v.more)
        info(v.results.length ? '' : 'No attachments on this page.')
        return
      }
      if (graph) {
        choose('Teamwork Graph')
        setStart(graph)
      }
      if (
        !graph &&
        provider === 'Confluence' &&
        (/^\d+$/.test(query.trim()) || /^https?:/.test(query.trim()))
      ) {
        const url = query.trim()
        if (!/^\d+$/.test(url))
          ensure(new URL(url).origin === origin, 'Use a Confluence page on this site.')
        const id = /^\d+$/.test(url) ? url : url.match(/(?:\/pages\/|pageId=)(\d+)/)?.[1]
        ensure(
          id,
          'Open the published Confluence page, then paste its address or numerical page ID.',
        )
        results([await call('pageById', { id })])
        return
      }
      const d = await call('discover', {
        term: query,
        space: space || undefined,
        anchor: (graph ?? start) ? baseRef((graph ?? start) as Ref) : undefined,
        source: graph ? 'Teamwork Graph' : provider,
        after,
      })
      const options = d.results.filter((r) => !onlyPage || r.ref.kind === 'page')
      results((prev) => (after ? [...prev, ...options] : options))
      next(d.after)
      show(d.issue || '')
      info(
        d.source +
          ' · ' +
          new Date(d.checkedAt).toLocaleTimeString() +
          (options.length ? '' : ' · No matching records in these results'),
      )
    })
  }
  if (detail)
    return (
      <Inspect
        key={revKey(detail)}
        source={detail}
        close={() => view(undefined)}
        select={onSelect}
      />
    )
  return (
    <div className="ky-stack">
      <div className="ky-grid">
        <Select
          label="Search in"
          disabled={pending}
          value={provider}
          set={(v) => {
            choose(v as Discovery['source'])
            clear()
          }}
          choices={[
            'Confluence',
            ...(onlyPage || confluenceOnly ? [] : ['Jira']),
            ...(start ? ['Teamwork Graph'] : []),
          ].map((v) => ({ id: v, name: v }))}
        />
        {provider === 'Confluence' && (
          <Select
            label="Space"
            value={space}
            set={(v) => {
              setSpace(v)
              clear()
            }}
            choices={spaces.data?.items ?? []}
            placeholder="All permitted spaces"
          />
        )}
      </div>
      {spaces.data?.unavailable ? (
        <Note>
          {spaces.data.unavailable} configured spaces unavailable. Ask the administrator to check
          access.
        </Note>
      ) : null}
      <Feedback error={spaces.error} />
      <div className="ky-inline">
        {provider !== 'Teamwork Graph' && (
          <Text
            label={provider === 'Jira' ? 'Work item text' : 'Search, page ID or page address'}
            set={(v) => {
              set(v)
              clear()
            }}
            value={query}
            maxLength={600}
            onKeyDown={(e) => {
              if (e.key === 'Enter') find()
            }}
          />
        )}
        <Btn disabled={pending} onClick={() => find()}>
          <Search />
          {provider === 'Teamwork Graph' ? 'Follow links' : 'Search'}
        </Btn>
        {academic(auth.roles) && !onlyPage && (
          <Btn
            className="qa-lean"
            disabled={pending}
            onClick={() => find(undefined, undefined, undefined, true)}
          >
            <LockKeyhole /> Restricted uploads
          </Btn>
        )}
      </div>
      {folder && (
        <div className="ky-space">
          <span className="qa-em">{folder.title}</span>
          <Btn className="qa-lean" onClick={() => find()}>
            Back to results
          </Btn>
        </div>
      )}
      {source && <p className="qa-hint">{source}</p>}
      {status && <Note>{status}</Note>}
      <Feedback error={error} pending={pending} />
      {!!rows.length && (
        <div>
          {rows.map((r) => (
            <div key={revKey(r.ref)} className="ky-result">
              <Card
                title={r.title}
                sub={labelAt(r.ref) + ' · ' + (r.ref.kind === 'file' ? 'Attachment' : r.type)}
                onClick={() => view(r.ref)}
              />
              <div className="ky-options">
                {r.ref.kind === 'page' && !onlyPage && (
                  <Btn className="qa-lean" disabled={pending} onClick={() => find(undefined, r)}>
                    <Folder /> Files
                  </Btn>
                )}
                {r.ref.kind !== 'file' && (
                  <Btn
                    className="qa-lean"
                    onClick={() => find(undefined, undefined, r.ref)}
                    disabled={pending}
                  >
                    <GitFork /> Related
                  </Btn>
                )}
                <Btn className="qa-lean" onClick={() => onSelect(r)}>
                  <Link /> Use{' '}
                  {r.ref.kind === 'file' ? 'file' : r.ref.kind === 'page' ? 'page' : 'item'}
                </Btn>
              </div>
            </div>
          ))}
        </div>
      )}
      {cursor && (
        <Btn disabled={pending} onClick={() => find(cursor, folder)}>
          More results
        </Btn>
      )}
      {upload && !onlyPage && (write || academic(auth.roles)) && (
        <Upload onSelect={onSelect} write={write} />
      )}
    </div>
  )
}
export function Selected({
  value,
  set,
  label,
  ...props
}: Omit<Parameters<typeof Lookup>[0], 'onSelect'> & {
  value?: RecordInfo
  set: (row?: RecordInfo) => void
  label: string
}) {
  const [open, toggle] = useState(false)
  return (
    <div className="ky-stack">
      <Section
        action={
          value ? (
            <Btn
              className="qa-lean"
              onClick={() => {
                set()
                toggle(true)
              }}
            >
              Change
            </Btn>
          ) : (
            <Btn className="qa-lean" onClick={() => toggle(!open)}>
              {open ? 'Cancel' : 'Choose record'}
            </Btn>
          )
        }
      >
        {label}
      </Section>
      {value ? (
        <Card title={value.title} sub={labelAt(value.ref)} onClick={() => toggle(!open)} />
      ) : null}
      {open &&
        (value ? (
          <Inspect source={value.ref} close={() => toggle(false)} />
        ) : (
          <Lookup
            {...props}
            onSelect={(r) => {
              set(r)
              toggle(false)
            }}
          />
        ))}
    </div>
  )
}
export function Memo({
  label,
  value,
  set,
  limit = 3000,
}: {
  label: string
  value: string
  set: (v: string) => void
  limit?: number
}) {
  return (
    <Field label={label}>
      <textarea rows={4} value={value} onChange={(e) => set(e.target.value)} maxLength={limit} />
    </Field>
  )
}
