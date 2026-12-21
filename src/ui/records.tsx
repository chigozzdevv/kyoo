import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Folder,
  GitFork,
  Link,
  Search,
  X,
} from 'lucide-react'
import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react'
import { academic } from '../shared/access'
import { ensure, Problem } from '../shared/errors'
import { isPageCandidate, pageIdentity } from '../shared/page'
import { checkSelection, isReceiptFile, receiptFormats } from '../shared/selection'
import {
  allowedTypes,
  baseRef,
  CHUNK,
  type Discovery,
  fileLabel,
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

const PdfReader = lazy(async () => ({ default: (await import('./pdf')).PdfReader }))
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
  first?: string,
) {
  const bytes = new Uint8Array(proof.size)
  for (let offset = 0; offset < proof.size; ) {
    const chunk = first && offset === 0 ? { size: proof.size, data: first } : await fetcher(offset)
    const data = decode(chunk.data)
    ensure(
      data.byteLength && offset + data.byteLength <= proof.size && chunk.size === proof.size,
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
    progress?.('Saving ' + f.name + '…')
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
  compact = false,
  onBusy,
  alternative,
}: {
  onSelect: Pick
  write?: Writer
  multiple?: boolean
  done?: () => void
  label?: string
  compact?: boolean
  onBusy?: (busy: boolean) => void
  alternative?: ReactNode
  accept?: string
}) {
  const [progress, update] = useState('')
  const { run, pending, error } = useAction()
  const [failures, report] = useState<string[]>([])
  const [retry, retain] = useState<File[]>([])
  const [dragging, drag] = useState(false)
  const filter =
    accept ??
    Object.keys(allowedTypes)
      .map((x) => '.' + x)
      .join(',')
  async function send(files: File[]) {
    if (pending || !files.length) return
    onBusy?.(true)
    await run(async () => {
      report([])
      retain([])
      update('')
      checkSelection(files, multiple, filter)
      let completed = 0,
        next = 0
      const errors: string[] = []
      const interrupted: File[] = []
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
            if (e instanceof Problem && (e.code === 'retry' || e.code === 'unknown'))
              interrupted.push(file)
          }
          completed++
        }
      }
      await Promise.all(Array.from({ length: Math.min(files.length, 3) }, worker))
      report(errors)
      retain(interrupted)
      update(
        errors.length === completed
          ? ''
          : completed - errors.length + ' of ' + completed + ' saved',
      )
      if (completed > errors.length) done?.()
    })
    onBusy?.(false)
  }
  return (
    <div className="ky-stack">
      <div className="ky-options">
        <label className={'ky-upload' + (dragging ? ' ky-drag' : '')}>
          {!compact && !['Upload a file', 'Upload files'].includes(label) && <span>{label}</span>}
          <input
            type="file"
            aria-label={label}
            multiple={multiple}
            disabled={pending}
            title={
              multiple
                ? 'Choose or drop files up to 12 MB each'
                : 'Choose or drop a file up to 12 MB'
            }
            onDragOver={(e) => {
              e.preventDefault()
              if (!e.currentTarget.matches(':disabled')) drag(true)
            }}
            onDragLeave={() => drag(false)}
            onDrop={(e) => {
              e.preventDefault()
              drag(false)
              if (!e.currentTarget.matches(':disabled')) void send(Array.from(e.dataTransfer.files))
            }}
            onChange={(e) => {
              const files = Array.from(e.currentTarget.files ?? [])
              e.currentTarget.value = ''
              void send(files)
            }}
          />
        </label>
        {progress && (
          <span role="status" className="qa-micro">
            {progress}
          </span>
        )}
        {!pending && alternative}
      </div>
      <Feedback error={error || failures.join('\n')}>
        {!pending && retry.length > 0 && (
          <Btn className="qa-lean" onClick={() => void send(retry)}>
            {retry.length === 1 ? 'Retry upload' : 'Retry ' + retry.length + ' uploads'}
          </Btn>
        )}
      </Feedback>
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
  compact = false,
  after,
  close,
  select,
}: {
  source: Ref
  initialPart?: number
  history?: boolean
  compact?: boolean
  after?: (proof: Proof) => ReactNode
  close?: () => void
  select?: Pick
}) {
  const [[part, offset], show] = useState([Math.max(0, Math.min(399, initialPart - 1)), 0])
  const state = useLoad(
    async () => {
      const data = await call('inspect', { ref: baseRef(source), part, offset, history })
      if ('sha' in source)
        ensure(
          source.sha === data.row.proof.sha,
          'The saved file changed. Refresh and check the source.',
        )
      return data
    },
    [revKey(source), 'sha' in source ? source.sha : '', part, offset, history].join('/'),
  )
  const { run, error, pending } = useAction()
  const d = state.data
  const inspect = useRef<HTMLDivElement>(null)
  const opened = !!close
  useEffect(() => {
    if (d && opened) inspect.current?.scrollIntoView({ block: 'nearest' })
  }, [d, opened])
  if (!d)
    return (
      <div>
        {close && <Btn onClick={close}>Close record</Btn>}
        <Loading state={state} label="Checking source access…" />
      </div>
    )
  const { row } = d
  return (
    <div ref={inspect} className={'ky-stack ky-inspect' + (compact ? ' ky-inspect-compact' : '')}>
      <Section
        action={
          close && (
            <Btn aria-label="Close record" className="qa-lean" onClick={close}>
              <X />
            </Btn>
          )
        }
      >
        <span title={fileLabel(row.title)}>
          {fileLabel(row.title)} · {labelAt(row.ref)}
        </span>
      </Section>
      {d.first && (
        <div className="ky-document">
          <Suspense fallback={<span role="status">Opening PDF…</span>}>
            <PdfReader
              key={revKey(row.proof) + row.proof.sha}
              first={d.first}
              proof={row.proof}
              name={fileLabel(row.title)}
              start={initialPart}
            />
          </Suspense>
        </div>
      )}
      {d.issue && <Note>{d.issue}</Note>}
      {d.text && <div className="ky-wrap ky-text">{d.text}</div>}
      <div className="ky-space">
        {(d.current || row.ref.kind !== 'file') && <RecordLink item={row} />}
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
                name: 'Part ' + (i + 1) + ' of ' + d.parts,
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
            onClick={() =>
              void run(async () =>
                download(
                  fileLabel(row.title),
                  await exactBytes(row.proof, undefined, d.first),
                  d.first ? 'application/pdf' : undefined,
                ),
              )
            }
          >
            <Download /> {d.first ? 'Download PDF' : 'Download this version'}
          </Btn>
        )}
        {select && (
          <Next icon={Check} onClick={() => select(row)}>
            Use this record
          </Next>
        )}
      </div>
      <Feedback error={error} pending={pending} />
      {after?.(row.proof)}
    </div>
  )
}
export function ReceiptPicker({ onSelect }: { onSelect: Pick }) {
  const [search, toggle] = useState(false)
  if (search)
    return (
      <div className="ky-stack">
        <Btn className="qa-lean" onClick={() => toggle(false)}>
          Upload instead
        </Btn>
        <Lookup
          confluenceOnly
          upload={false}
          selectable={(r) => isReceiptFile(r.ref.kind, r.title)}
          onSelect={onSelect}
        />
      </div>
    )
  return (
    <Upload
      label="Upload confirmation"
      accept={receiptFormats.map((suffix) => '.' + suffix).join(',')}
      onSelect={onSelect}
      alternative={
        <Btn className="qa-lean" onClick={() => toggle(true)}>
          Find existing file
        </Btn>
      }
    />
  )
}
export function Lookup({
  onSelect,
  selectable,
  initial,
  write,
  onlyPage = false,
  confluenceOnly = false,
  upload = true,
  anchor,
}: {
  onSelect: Pick
  selectable?: (r: RecordInfo) => boolean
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
  type Provider = Discovery['source'] | 'Uploaded files'
  const [provider, choose] = useState<Provider>('Confluence')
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
  function find(
    after?: string,
    attachment?: RecordInfo,
    graph?: Ref,
    storage = provider === 'Uploaded files',
    related = false,
  ) {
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
      if (provider === 'Uploaded files') return
      let follow = graph
      if (!graph && provider === 'Confluence' && isPageCandidate(query)) {
        const id = pageIdentity(query, origin)
        const record = await call('pageById', { id })
        if (!related) {
          results([record])
          return
        }
        follow = record.ref
      }
      if (follow) {
        choose('Teamwork Graph')
        setStart(follow)
      }
      const d = await call('discover', {
        term: follow || provider === 'Teamwork Graph' ? '' : query,
        space: space || undefined,
        anchor: follow
          ? baseRef(follow)
          : provider === 'Teamwork Graph' && start
            ? baseRef(start)
            : undefined,
        source: follow ? 'Teamwork Graph' : provider,
        after,
      })
      const options = d.results.filter((r) => !onlyPage || r.ref.kind === 'page')
      results((prev) => (after ? [...prev, ...options] : options))
      next(d.after)
      show(d.issue || '')
      info(options.length ? '' : 'No matching records.')
    })
  }
  if (detail) {
    const current = rows.find((r) => revKey(r.ref) === revKey(detail))
    return (
      <Inspect
        key={revKey(detail)}
        source={detail}
        close={() => view(undefined)}
        select={!selectable || (current && selectable(current)) ? onSelect : undefined}
      />
    )
  }
  return (
    <div className="ky-stack">
      <div className="ky-grid">
        <Select
          label="Search in"
          disabled={pending}
          value={provider}
          set={(v) => {
            choose(v as Provider)
            clear()
            if (v === 'Uploaded files') find(undefined, undefined, undefined, true)
          }}
          choices={[
            'Confluence',
            ...(onlyPage || confluenceOnly ? [] : ['Jira']),
            ...(start ? ['Teamwork Graph'] : []),
            ...(academic(auth.roles) && !onlyPage ? ['Uploaded files'] : []),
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
      {provider !== 'Uploaded files' && (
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
          {provider === 'Confluence' && isPageCandidate(query) && (
            <Btn
              className="qa-lean"
              disabled={pending}
              onClick={() => find(undefined, undefined, undefined, false, true)}
            >
              <GitFork />
              Find related
            </Btn>
          )}
        </div>
      )}
      {provider === 'Uploaded files' && error && <Btn onClick={() => find()}>Try again</Btn>}
      {folder && provider !== 'Uploaded files' && (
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
        <div className="ky-results">
          {rows.map((r) => (
            <div key={revKey(r.ref)} className="ky-result">
              <Card
                title={r.ref.kind === 'file' ? fileLabel(r.title) : r.title}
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
                {(!selectable || selectable(r)) && (
                  <Btn className="qa-lean" onClick={() => onSelect(r)}>
                    <Link /> Use{' '}
                    {r.ref.kind === 'file' ? 'file' : r.ref.kind === 'page' ? 'page' : 'item'}
                  </Btn>
                )}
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
        <Card
          title={fileLabel(value.title)}
          sub={labelAt(value.ref)}
          aria-expanded={open}
          onClick={() => toggle(!open)}
        />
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
  disabled,
}: {
  label: string
  value: string
  set: (v: string) => void
  limit?: number
  disabled?: boolean
}) {
  return (
    <Field label={label}>
      <textarea
        disabled={disabled}
        rows={4}
        value={value}
        onChange={(e) => set(e.target.value)}
        maxLength={limit}
      />
    </Field>
  )
}
