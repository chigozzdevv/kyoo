import { Download, FileText, Landmark, Paperclip, Pencil, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ensure } from '../shared/errors'
import { draftEmail, type FileBytes, safeName } from '../shared/mail'
import { revKey } from '../shared/source'
import { type Enclosure, type PacketInfo, signPath, submissionPath } from '../shared/submission'
import { Direction, FileRows, officerName } from './approval'
import {
  call,
  external,
  Feedback,
  Loading,
  useAction,
  useDesk,
  useLoad,
  useProtect,
} from './client'
import { useDelivery } from './delivery'
import { Facts } from './evidence'
import { editPacket, type Flow, Group, readPacket, SourceNote, Trail } from './packet'
import { Btn, Field, Footer, Next, Note, Select } from './parts'
import { unit } from './planning'
import { download, exactBytes, Inspect } from './records'

const emailSubject = (p: PacketInfo) =>
  p.review.code + ' accreditation · ' + p.review.name + ' · ' + p.institution
const letter = (p: PacketInfo) =>
  p.message ??
  'Dear Accreditation Team,\n\nPlease find attached the approved documents for ' +
    p.review.name +
    ' at ' +
    p.institution +
    '.\n\nKind regards,\n' +
    officerName(p)
const eligible = (p: PacketInfo, id: string) =>
  !!(p.sign && !p.review.submitted && !p.blocked.length && p.guide?.officer === id)
export function Export({
  p,
  files,
  reload,
}: {
  p: PacketInfo
  files: Enclosure[]
  reload: () => void
}) {
  const { run, pending, error } = useAction()
  const [progress, update] = useState('')
  const [choice, choose] = useState('')
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const huge = files.reduce((a, f) => a + f.proof.size, 0) > 80 * 1024 * 1024
  const mail = p.guide?.channel === 'Email'
  const take = async (kind: 'zip' | 'email' | 'single') => {
    const one = kind === 'single'
    const latest = await call('authorisedFiles', readPacket(p))
    const match = (from: Enclosure[], to: Enclosure[]) =>
      from.length === to.length &&
      from.every(
        (f, i) =>
          f.name === to[i].name &&
          revKey(f.proof) === revKey(to[i].proof) &&
          f.proof.sha === to[i].proof.sha,
      )
    ensure(match(latest, files), 'The attachment list changed. Review it again.')
    const selected = one ? latest.filter((f) => f.name === choice) : latest
    ensure(selected.length > 0, 'Choose a file first.')
    const names = new Set<string>()
    const parts: FileBytes[] = []
    for (const f of selected) {
      if (!mounted.current) return
      update('Verifying ' + (parts.length + 1) + ' of ' + selected.length + ' · ' + f.name)
      const name = safeName(f.name)
      ensure(!names.has(name.toLowerCase()), 'Two files use the same name. Choose each separately.')
      names.add(name.toLowerCase())
      parts.push({ name, data: await exactBytes(f.proof) })
    }
    if (!mounted.current) return
    update('Checking final access…')
    const content = one
      ? parts[0].data
      : kind === 'zip'
        ? (await import('fflate')).zipSync(Object.fromEntries(parts.map((f) => [f.name, f.data])), {
            level: 0,
          })
        : draftEmail(p.guide?.destination ?? '', emailSubject(p), letter(p), parts)
    const final = await call('authorisedFiles', readPacket(p))
    ensure(match(final, latest), 'The package changed. Recheck this version before downloading.')
    if (!mounted.current) return
    const filename = one
      ? parts[0].name
      : kind === 'email'
        ? 'Accreditation-draft.eml'
        : 'Approved-documents-v' + p.number + '.zip'
    download(
      filename,
      content,
      one ? undefined : kind === 'email' ? 'message/rfc822' : 'application/zip',
    )
    update('Download requested · ' + filename + '. Check the file before delivery.')
  }
  return (
    <div className="ky-stack">
      {huge ? (
        <Note>
          Download the individual files below to avoid loading this large set into memory.
        </Note>
      ) : (
        <div className="ky-options">
          <Btn disabled={pending} onClick={() => void run(() => take('zip'))}>
            <Download />
            Download prepared files
          </Btn>
          {mail && (
            <Btn disabled={pending} onClick={() => void run(() => take('email'))}>
              <Download />
              Download email draft
            </Btn>
          )}
        </div>
      )}
      <div className="ky-inline">
        <Select
          label="Individual file"
          choices={files.map((f) => ({ name: f.name, id: f.name }))}
          placeholder="Choose a file"
          value={choice}
          set={choose}
        />
        <Btn disabled={pending || !choice} onClick={() => void run(() => take('single'))}>
          Download file
        </Btn>
      </div>
      {!error && progress && (
        <span className="qa-micro" role="status">
          {progress}
        </span>
      )}
      <Feedback error={error} pending={pending && !progress}>
        <Btn className="qa-lean" onClick={reload}>
          Refresh submission
        </Btn>
      </Feedback>
    </div>
  )
}
function Mail({ p, files, reload }: { p: PacketInfo; files: Enclosure[]; reload: () => void }) {
  const [body, change] = useState(letter(p))
  const [edit, toggle] = useState(false)
  useProtect(edit && body !== letter(p))
  const [open, set] = useState<Enclosure>()
  const { run, pending, error } = useAction()
  return (
    <>
      <section className="fx-message">
        <Facts>
          {[
            ['To', p.guide?.destination],
            ['Subject', emailSubject(p)],
          ]}
        </Facts>
        {edit ? (
          <>
            <Field label="Message">
              <textarea
                rows={8}
                maxLength={4000}
                value={body}
                onChange={(e) => change(e.target.value)}
              />
            </Field>
            <Feedback error={error} pending={pending} />
            <Footer>
              <Btn
                className="qa-subtle"
                onClick={() => {
                  change(letter(p))
                  toggle(false)
                }}
              >
                Cancel
              </Btn>
              <Next
                disabled={pending}
                onClick={() =>
                  void run(async () => {
                    await call('saveEmail', { ...editPacket(p), message: body })
                    reload()
                  })
                }
              >
                Save message
              </Next>
            </Footer>
          </>
        ) : (
          <div className="fx-mailbody">
            <p>{letter(p)}</p>
            <Btn className="qa-lean" onClick={() => toggle(true)}>
              <Pencil />
              Edit message
            </Btn>
          </div>
        )}
      </section>
      <Group
        title="Attachments"
        action={<span className="qa-micro">{unit(files.length, 'file')}</span>}
      >
        <div className="fx-attachments">
          {files.map((f, i) => (
            <Btn
              key={revKey(f.proof)}
              className="fx-attachment"
              onClick={() => set(f === open ? undefined : f)}
            >
              {i ? <Paperclip /> : <FileText />}
              {f.name}
            </Btn>
          ))}
        </div>
        {open && (
          <Inspect key={revKey(open.proof)} source={open.proof} close={() => set(undefined)} />
        )}
      </Group>
      {!edit && (
        <>
          <Note icon={ShieldCheck}>
            Open the draft in the institution’s email client. Check the recipient and all
            attachments before sending.
          </Note>
          <Export p={p} reload={reload} files={files} />
        </>
      )}
    </>
  )
}
export function HandoffView({ p, reload }: Flow) {
  const { auth } = useDesk()
  const g = p.guide
  const can = eligible(p, auth.actor.id) && auth.roles.includes('officer')
  const state = useLoad(
    () => (can ? call('authorisedFiles', readPacket(p)) : Promise.resolve([] as Enclosure[])),
    p.id + '/' + p.version + '/' + can,
  )
  const mail = g?.channel === 'Email'
  const portal = g?.channel === 'Portal'
  const back = submissionPath(p.id)
  return (
    <>
      <Trail
        p={p}
        title={mail ? 'Email draft' : portal ? p.review.code + ' portal upload' : 'Prepared files'}
      />
      {!can || !g ? (
        <>
          <Note>
            {p.blocked[0] ?? 'Only the assigned officer can open the final handoff after sign-off.'}
          </Note>
          <Btn to={back + '/submission'}>Back to submission</Btn>
        </>
      ) : !state.data ? (
        <Loading state={state} label="Rechecking the approved files…" />
      ) : (
        <>
          {mail ? (
            <Mail p={p} reload={reload} files={state.data} />
          ) : (
            <>
              <Group title="Institutional account">
                <SourceNote
                  title={p.institution}
                  sub={officerName(p) + ' · ' + g.role}
                  icon={Landmark}
                />
              </Group>
              <Group
                title="Prepared files"
                action={<span className="qa-micro">{unit(state.data.length, 'file')}</span>}
              >
                <FileRows files={state.data} />
              </Group>
              <Direction p={p} />
              <Export p={p} reload={reload} files={state.data} />
              {portal && (
                <Btn onClick={() => void external(g.destination)}>Open submission portal</Btn>
              )}
            </>
          )}
          <Footer>
            <span className="qa-micro">After delivery</span>
            <Next to={back + '/receipt'}>Record confirmation</Next>
          </Footer>
        </>
      )}
    </>
  )
}
export function RecordReceipt({ p, reload }: Flow) {
  const { auth, notify, go } = useDesk()
  const delivery = useDelivery({ submission: true, email: p.guide?.channel === 'Email' })
  const release = useProtect(delivery.dirty)
  const { pending, error, run } = useAction()
  const can = eligible(p, auth.actor.id) && auth.roles.includes('officer')
  return (
    <>
      <Trail
        p={p}
        title={p.guide?.channel === 'Portal' ? 'Portal confirmation' : 'Record confirmation'}
        back={signPath(p.id)}
        from="Handoff"
      />
      {!can ? (
        <Note>
          Only the assigned officer can record a completed handoff. Check sign-off and source access
          first.
        </Note>
      ) : (
        <>
          <Direction p={p} />
          {delivery.fields}
          <Feedback error={error} pending={pending} />
          <Footer>
            <Btn to={signPath(p.id)} className="qa-subtle">
              Cancel
            </Btn>
            <Next
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  const { proof, receipt } = delivery.value()
                  await call('recordReceipt', { ...editPacket(p), proof, receipt })
                  release()
                  go(submissionPath(p.id) + '/submission', true)
                  reload()
                  notify('Delivery recorded. The filed version is locked.')
                })
              }
            >
              Record confirmation
            </Next>
          </Footer>
        </>
      )}
    </>
  )
}
