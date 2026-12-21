import { Check, LockKeyhole, PenLine, UserRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { certification } from '../forms/nuc'
import { ensure } from '../shared/errors'
import { baseRef, fileLabel, type Proof, revKey } from '../shared/source'
import { type Enclosure, type PacketInfo, signPath, submissionPath } from '../shared/submission'
import { call, Feedback, Loading, useAction, useDesk, useLoad, useProtect } from './client'
import { Facts } from './evidence'
import { editPacket, type Flow, Group, readPacket, SourceNote, Trail } from './packet'
import { Btn, Card, date, Footer, Next, Note, Tick } from './parts'
import { ComparePdf, Download } from './pdf'
import { unit } from './planning'
import { Inspect, Memo, Upload } from './records'

export const officerName = (p: PacketInfo) =>
  p.officers.find((m) => m.id === p.guide?.officer)?.name ?? 'Assigned officer'
export function FileRows({ files }: { files: Enclosure[] }) {
  const [open, set] = useState('')
  return (
    <>
      {files.map((f) => {
        const key = revKey(f.proof)
        return (
          <div key={key}>
            <Card
              title={fileLabel(f.name)}
              sub={f.purpose.length > 96 ? undefined : f.purpose}
              aria-expanded={open === key}
              onClick={() => set(key === open ? '' : key)}
            />
            {open === key && (
              <>
                {f.purpose.length > 96 && <p className="qa-hint">{f.purpose}</p>}
                <Inspect source={f.proof} history close={() => set('')} />
              </>
            )}
          </div>
        )
      })}
    </>
  )
}
export function Direction({ p }: { p: PacketInfo }) {
  const g = p.guide
  const [open, set] = useState(false)
  const source = p.available.find((d) => revKey(d.proof) === g?.instructions.source)
  if (!g) return null
  return (
    <Group
      title="Filing instructions"
      action={
        source && (
          <Btn className="qa-lean" onClick={() => set(!open)}>
            {open ? 'Close source' : 'Open source'}
          </Btn>
        )
      }
    >
      <Facts>
        {[
          ['Channel', g.channel],
          ['Destination', g.destination],
          ['Officer', officerName(p) + ' · ' + g.role],
          ['Deadline', date(g.deadline)],
          ['Printed copies', String(g.copies)],
          ['Process', g.process],
        ]}
      </Facts>
      {open && source && (
        <>
          <Note>
            {g.instructions.location} · {g.instructions.excerpt}
          </Note>
          <Inspect
            source={source.proof}
            history
            initialPart={g.instructions.part}
            close={() => set(false)}
          />
        </>
      )}
    </Group>
  )
}
export function CheckFiles({ p, reload }: Flow) {
  const { auth, go, notify } = useDesk()
  const source = useLoad(() => call('deliveryList', readPacket(p)), p.id + '/' + p.version)
  const [done, mark] = useState(0)
  const [checked, tick] = useState(false)
  const [reason, explain] = useState('')
  const [signed, accept] = useState<Proof>()
  const [uploading, setUploading] = useState(false)
  const [comparing, setComparing] = useState<number>()
  const [printed, print] = useState(false)
  const release = useProtect(!!(signed || checked || reason || printed))
  const { error, run, pending } = useAction()
  const stop = useRef(false)
  useEffect(() => {
    stop.current = false
    return () => {
      stop.current = true
    }
  }, [])
  const g = p.guide,
    out = p.prepared,
    here = submissionPath(p.id)
  const sign = !!p.approval
  const external = out?.kind === 'form' && sign
  const officer = auth.roles.includes('officer') && g?.officer === auth.actor.id
  const permitted = sign ? officer : auth.roles.includes('reviewer')
  if (!out || !g)
    return (
      <>
        <Trail p={p} title="Review submission" />
        <Note>Prepare the review PDF and confirm the current instructions first.</Note>
        <Next to={here + '/submission'}>Review submission</Next>
      </>
    )
  const title = external
    ? 'Confirm the signed copy'
    : sign
      ? 'Review sign-off'
      : out.kind === 'report'
        ? 'Approve the report'
        : 'Approve the submission'
  const files = source.data?.files ?? []
  const count = Math.max(source.data?.checked ?? 0, done)
  const complete = files.length > 0 && count === files.length
  const locked = !!p.sign || !!p.receipt || !!p.blocked.length
  function verify() {
    void run(async () => {
      let start = count
      stop.current = false
      while (!stop.current && start < files.length) {
        const result = await call('verifyDelivery', { ...readPacket(p), start })
        ensure(
          result.checked > start && result.total === files.length,
          'The file list changed. Refresh the submission.',
        )
        start = result.checked
        mark(start)
      }
    })
  }
  return (
    <>
      <Trail p={p} title={title} />
      <Group
        title={sign ? 'Approved document' : 'Review PDF'}
        action={
          external && !signed && officer && !locked ? (
            <Download proof={out.proof} name={out.name} label="Download to sign" />
          ) : undefined
        }
      >
        <Card
          title={out.name}
          sub={unit(out.pages, 'page') + ' · ' + (sign ? 'Approved copy' : 'For approval')}
          to={here + '/pdf'}
        />
        {external && !locked && officer && (
          <>
            {!signed && (
              <Note>
                Sign between Rank and Date on PDF page {certification.page}. Save the original PDF
                with a printable signature annotation. Keep it unflattened.
              </Note>
            )}
            <Upload
              label={signed ? 'Replace signed copy' : 'Upload signed copy'}
              accept=".pdf"
              onBusy={(busy) => {
                setUploading(busy)
                if (busy) {
                  accept(undefined)
                  tick(false)
                  explain('')
                }
              }}
              write={async (input) => {
                const saved = await call('upload', input)
                accept(saved.proof)
                return saved
              }}
              onSelect={() => {
                tick(false)
              }}
            />
          </>
        )}
        {signed && (
          <ComparePdf
            key={revKey(signed)}
            proof={out.proof}
            name={out.name}
            pages={out.pages}
            other={signed}
          />
        )}
      </Group>
      <Direction p={p} />
      <Group
        title="Files for delivery"
        action={
          files.length ? <span className="qa-micro">{unit(files.length, 'file')}</span> : undefined
        }
      >
        {source.data ? (
          <FileRows files={files} />
        ) : (
          <Loading state={source} label="Checking file access…" />
        )}
        {!sign && source.data && permitted && (
          <div className="ky-space">
            <span className="qa-hint" role="status">
              {count} of {files.length} files checked
            </span>
            {pending && !complete ? (
              <Btn
                onClick={() => {
                  stop.current = true
                }}
              >
                Pause after this check
              </Btn>
            ) : (
              !complete && (
                <Btn onClick={verify} disabled={locked || pending}>
                  {count ? 'Resume checks' : 'Check files'}
                </Btn>
              )
            )}
          </div>
        )}
      </Group>
      <Group title={sign ? 'Sign-off' : 'Responsible officer'}>
        <SourceNote
          title={officerName(p) + ' · ' + g.role}
          sub={
            sign
              ? 'Only this officer can confirm the final copy and record delivery.'
              : 'An academic reviewer must check the documents and the delivery instructions first.'
          }
          icon={external ? PenLine : UserRound}
        />
      </Group>
      {locked ? (
        <Note icon={LockKeyhole}>
          {p.blocked[0] ?? 'The officer has already confirmed this version.'}
        </Note>
      ) : !permitted ? (
        <Note>
          {sign
            ? 'Ask ' + officerName(p) + ' to complete sign-off.'
            : 'An academic reviewer must approve the files.'}
        </Note>
      ) : external && !signed ? null : (
        <>
          <Memo
            label={sign ? 'Verification note' : 'Basis for approval'}
            value={reason}
            set={explain}
          />
          {sign && g.copies > 0 && (
            <Tick checked={printed} set={print}>
              I prepared {unit(g.copies, 'printed copy', 'printed copies')} as instructed.
            </Tick>
          )}
          <label className="fx-authorise">
            <input type="checkbox" checked={checked} onChange={(e) => tick(e.target.checked)} />
            <span>
              {external
                ? 'I checked the signature and compared every page against the approved copy.'
                : sign
                  ? 'I reviewed the final files and confirm that they are complete and accurate.'
                  : 'I checked all pages, figures and attachments against their sources and the delivery instructions.'}
            </span>
          </label>
        </>
      )}
      {comparing !== undefined ? (
        <span className="qa-micro" role="status">
          Comparing pages · {comparing} of {out.pages}
        </span>
      ) : (
        <Feedback error={error} pending={pending} />
      )}
      <Footer>
        <Btn to={here + '/submission'} className="qa-subtle">
          {locked || !permitted ? 'Done' : 'Cancel'}
        </Btn>
        {!locked && permitted && (!external || signed) && (
          <Next
            icon={Check}
            disabled={pending || uploading || !source.data || (!sign && !complete)}
            onClick={() =>
              void run(async () => {
                ensure(sign || complete, 'Check every file before approval.')
                ensure(!external || signed, 'Upload the signed document and compare every page.')
                ensure(
                  checked && reason.trim().length >= 4,
                  'Confirm the review and record a reason.',
                )
                if (external && signed) {
                  let checkedPages = 0
                  setComparing(0)
                  try {
                    while (checkedPages < out.pages) {
                      const result = await call('compareForm', {
                        ...readPacket(p),
                        signed: baseRef(signed),
                      })
                      ensure(
                        result.pages === out.pages &&
                          result.checked > checkedPages &&
                          result.checked <= out.pages,
                        'Reopen the signed form to resume the comparison.',
                      )
                      checkedPages = result.checked
                      setComparing(checkedPages)
                    }
                  } finally {
                    setComparing(undefined)
                  }
                }
                if (sign)
                  await call('attestPacket', {
                    ...editPacket(p),
                    pages: out.pages,
                    reviewed: true,
                    reason,
                    printed,
                    signed: signed ? baseRef(signed) : undefined,
                  })
                else
                  await call('approvePacket', {
                    ...editPacket(p),
                    checked: true,
                    digest: out.proof.sha,
                    pages: out.pages,
                    reason,
                  })
                release()
                go(sign ? signPath(p.id) : here + '/submission')
                reload()
                notify(
                  sign ? 'Officer verification recorded.' : 'Submission approved for sign-off.',
                )
              })
            }
          >
            {sign ? (external ? 'Confirm signed copy' : 'Confirm sign-off') : 'Approve files'}
          </Next>
        )}
      </Footer>
    </>
  )
}
export function ReviewPdf({ p }: { p: PacketInfo }) {
  const out = p.prepared
  return (
    <>
      <Trail p={p} title={out?.name ?? 'Review PDF'} />
      {out ? (
        <ComparePdf proof={out.proof} name={out.name} pages={out.pages} other={p.sign?.proof} />
      ) : (
        <Note>Prepare this copy first or restore access to its sources.</Note>
      )}
      <Footer>
        <Btn to={submissionPath(p.id) + '/submission'}>Done</Btn>
        {p.guide && !p.sign && <Next to={submissionPath(p.id) + '/approval'}>Review approval</Next>}
      </Footer>
    </>
  )
}
export function Reopen({ p, reload }: Flow) {
  const [reason, set] = useState('')
  const release = useProtect(!!reason)
  const { run, pending, error } = useAction()
  const { go } = useDesk()
  const back = submissionPath(p.id) + '/submission'
  return (
    <>
      <Trail p={p} title="Reopen for changes" />
      <Note>
        This closes the current handoff. Earlier values are preserved. Prepare, approve and sign off
        the corrected copy again.
      </Note>
      <Memo label="Why are you reopening this version?" value={reason} set={set} />
      <Feedback error={error} pending={pending} />
      <Footer>
        <Btn to={back} className="qa-subtle">
          Cancel
        </Btn>
        <Next
          disabled={pending || reason.trim().length < 4}
          onClick={() =>
            void run(async () => {
              await call('reopenPacket', { ...editPacket(p), reason })
              release()
              go(back)
              reload()
            })
          }
        >
          Reopen
        </Next>
      </Footer>
    </>
  )
}
