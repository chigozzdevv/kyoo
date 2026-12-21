import {
  CircleAlert,
  CircleCheck,
  FileText,
  FolderClosed,
  Folders,
  History,
  LockKeyhole,
  ScrollText,
} from 'lucide-react'
import { useState } from 'react'
import { questions } from '../forms/schema'
import { templateFor } from '../forms/templates'
import { followPath } from '../shared/follow'
import { requestPath, reviewPath } from '../shared/review'
import { type PacketInfo, signPath, submissionPath } from '../shared/submission'
import { FileRows, officerName } from './approval'
import { call, Feedback, useAction, useDesk } from './client'
import { Facts } from './evidence'
import {
  CaseHeader,
  editable,
  editPacket,
  type Flow,
  formRoute,
  Group,
  readPacket,
  SourceNote,
  Trail,
} from './packet'
import { BoxIcon, Btn, Card, Chevron, date, Footer, Next, Note, Pair } from './parts'
import { unit } from './planning'
import { Inspect } from './records'

function Internal({ p }: { p: PacketInfo }) {
  const base = submissionPath(p.id)
  const n = p.remaining.length
  return (
    <Group title="Internal review">
      <Card
        title="Approved evidence"
        sub={unit(p.available.length, 'source record') + ' · Evidence v' + p.number}
        icon={<BoxIcon icon={Folders} />}
        to={base + '/sources'}
      />
      <Card
        title="Review history"
        sub={
          p.receipt
            ? 'Approvals and sources'
            : p.sign
              ? p.sign.mode + ' by ' + officerName(p)
              : n
                ? unit(n, 'answer') + ' to review'
                : p.approval
                  ? 'Approved for sign-off'
                  : p.state
        }
        icon={<BoxIcon icon={History} />}
        to={base + '/history'}
      />
    </Group>
  )
}
export function Filed({ p }: { p: PacketInfo }) {
  const [show, view] = useState(false)
  const base = submissionPath(p.id)
  const r = p.receipt
  const guide = p.guide
  return (
    <>
      <CaseHeader p={p} at="Submission" />
      {!r || !guide ? (
        <Note icon={LockKeyhole}>
          The filed version is locked. Restore access to its sources and proof before opening the
          complete record.
        </Note>
      ) : (
        <>
          <Group
            title="Submission recorded"
            action={
              <Btn className="qa-lean" onClick={() => view(!show)}>
                {show ? 'Close proof' : 'View confirmation'}
              </Btn>
            }
          >
            <Facts>
              {[
                ['Submitted to', guide.destination],
                ['Date', date(r.date)],
                [guide.channel === 'Email' ? 'Message ID' : 'Reference', r.reference],
                ['Submitted by', officerName(p)],
              ]}
            </Facts>
            {show && <Inspect source={r.proof} history close={() => view(false)} />}
          </Group>
          <details className="ky-detail">
            <summary>Submitted documents ({r.files.length})</summary>
            <FileRows files={r.files} />
          </details>
          {p.template && (
            <Card
              to={base + '/form'}
              title="View filed answers"
              icon={<BoxIcon icon={FileText} />}
            />
          )}
          {p.changed > 0 && (
            <Note icon={History}>
              A newer revision may affect this review. The filed records remain unchanged.{' '}
              <Btn className="qa-lean" to={base + '/inspection/supplements'}>
                Review supplements
              </Btn>
            </Note>
          )}
        </>
      )}
      <Internal p={p} />
      <Footer>
        <span className="qa-micro">Filed copy · Locked</span>
        {r && guide ? (
          <Next to={followPath(p.id, p.stage)}>View {p.stage.toLowerCase()}</Next>
        ) : (
          <Btn to="submissions">Done</Btn>
        )}
      </Footer>
    </>
  )
}
export function DocumentList({ p }: { p: PacketInfo }) {
  return (
    <>
      <Trail p={p} title="Supporting documents" />
      {p.enclosures ? (
        <FileRows files={p.receipt?.files ?? p.enclosures} />
      ) : (
        <Note>Review the selection in filing instructions before approval.</Note>
      )}
      <Footer>
        <Btn to={submissionPath(p.id) + '/submission'}>Done</Btn>
      </Footer>
    </>
  )
}
export function FilingSummary({ p, reload }: Flow) {
  const { auth, go, notify } = useDesk()
  const { error, run, pending } = useAction()
  const [step, setStep] = useState('')
  const reviewer = auth.roles.includes('reviewer')
  const author = reviewer || auth.roles.includes('lead')
  const officer = p.guide?.officer === auth.actor.id && auth.roles.includes('officer')
  const t = templateFor(p.template)
  const q = t && questions(t).find((v) => v.id === p.remaining[0])
  const base = submissionPath(p.id)
  const nuc = t?.official?.type === 'pdf'
  const gap = q && t ? formRoute(p, t, q.id) : undefined
  const blocked = !!p.blocked.length
  const active = p.requests.find((w) => !['withdrawn', 'closed'].includes(w.phase))
  const canRefresh = author && p.review.eligible && blocked
  const guide = p.guide
  const action = () => {
    if (active) return <Next to={requestPath(p.id, active.id)}>View request</Next>
    if (p.hidden) return <Next to={base + '/sources'}>Check access and replacements</Next>
    if (blocked)
      return canRefresh ? (
        <Next
          disabled={pending}
          onClick={() =>
            void run(async () => {
              await call('freezeEvidence', { ...editPacket(p), review: p.review.version })
              reload()
              notify('Evidence refreshed. Recheck affected answers and the final copy.')
            })
          }
        >
          Refresh approved evidence
        </Next>
      ) : (
        <Next to={reviewPath(p.id)}>Review checklist</Next>
      )
    if (p.sign)
      return officer ? (
        <Next to={signPath(p.id)}>
          {guide?.channel === 'Email'
            ? 'Review email'
            : guide?.channel === 'Portal'
              ? 'Review portal upload'
              : 'Review handoff'}
        </Next>
      ) : (
        <span className="qa-hint">{officerName(p)} completes delivery.</span>
      )
    if (p.approval) return <Next to={base + '/approval'}>Review sign-off</Next>
    if (t && !p.blank)
      return reviewer ? (
        <Next to={base + '/template'}>Connect original</Next>
      ) : (
        <span className="qa-hint">An academic reviewer must verify the original.</span>
      )
    if (gap)
      return (
        <Next to={gap}>
          {q?.id === 'established'
            ? 'Compare dates'
            : q?.kind === 'narrative'
              ? 'Check response'
              : 'Review answer'}
        </Next>
      )
    if (!p.prepared)
      return author ? (
        <Next
          disabled={pending}
          onClick={() =>
            void run(async () => {
              try {
                setStep('Preparing PDF…')
                await call('renderDocument', readPacket(p))
                setStep('Saving in Confluence…')
                await call('storeDocument', readPacket(p))
                setStep('Verifying the saved copy and sources…')
                await call('prepareDocument', editPacket(p))
              } finally {
                setStep('')
              }
              reload()
              notify('Review PDF saved in restricted Confluence.')
            })
          }
        >
          {t ? 'Prepare review PDF' : 'Prepare evidence index'}
        </Next>
      ) : (
        <span className="qa-hint">Academic Planning prepares the PDF.</span>
      )
    if (!guide)
      return author ? (
        <Next to={base + '/instructions'}>Confirm instructions</Next>
      ) : (
        <span className="qa-hint">Academic Planning confirms the instructions.</span>
      )
    return <Next to={base + '/approval'}>Review approval</Next>
  }
  const title = t ? p.review.code + ' ' + t.title : 'Approved evidence index'
  const materials = nuc ? 'Form attachments' : t ? 'Supplemental materials' : 'Supporting documents'
  const evidence = base + '/sources'
  return (
    <>
      <CaseHeader p={p} at="Submission" />
      {p.blocked.map((issue) => (
        <Note key={issue} icon={CircleAlert}>
          {issue}
        </Note>
      ))}
      {p.sign && (
        <Group
          title={
            guide?.channel === 'Email'
              ? 'Ready to email'
              : guide?.channel === 'Portal'
                ? 'Ready for upload'
                : 'Ready for handoff'
          }
        >
          <SourceNote title={officerName(p)} sub={guide?.destination} icon={CircleCheck} />
        </Group>
      )}
      {!t && (
        <Note>
          {p.indexOnly
            ? 'This edition supports an evidence index. It has no verified official form mapping.'
            : 'This edition has no verified form mapping. Complete the official document separately and add it to approved evidence. Kyoo prepares the evidence index.'}
        </Note>
      )}
      {q && gap && (
        <Btn className="fx-pending" to={gap}>
          <CircleAlert />
          <Pair
            title={q.id === 'established' ? 'Confirm the department date' : q.title}
            sub={
              (t?.sheets.find((s) => s.fields.some((f) => f.id === q.id))?.clause ?? '') +
              ' · ' +
              unit(p.remaining.length, 'answer') +
              ' to review'
            }
          />
          <Chevron />
        </Btn>
      )}
      <Group title="Documents">
        {t && (
          <Card
            className="qa-cardrow fx-doc"
            title={title}
            sub={t.code + ' · ' + p.review.edition}
            to={formRoute(p, t)}
          />
        )}
        {t && !p.blank && !p.hidden && (
          <Card
            icon={<BoxIcon icon={ScrollText} />}
            title="Verified original required"
            sub="Compare the blank document before preparing this edition"
            to={base + '/template'}
          />
        )}
        {p.prepared ? (
          <Card
            title={p.prepared.name}
            sub={unit(p.prepared.pages, 'page') + ' · ' + p.state}
            to={base + '/pdf'}
          />
        ) : (
          !t && <Card title={title} sub="Approved records and revisions" to={evidence} />
        )}
        {!p.hidden && (
          <Card
            title={materials}
            sub={
              p.enclosures
                ? unit(p.enclosures.length, 'file')
                : nuc
                  ? 'Curriculum, timetables and exam papers'
                  : t
                    ? 'Catalogue and supporting records'
                    : 'Approved records for this channel'
            }
            icon={<BoxIcon icon={FolderClosed} />}
            to={p.enclosures ? base + '/documents' : guide ? base + '/instructions' : evidence}
          />
        )}
        {!p.hidden && (
          <Card
            title="Filing instructions"
            sub={
              guide
                ? guide.channel + ' · ' + date(guide.deadline) + ' · ' + officerName(p)
                : 'Confirm destination, copies and officer'
            }
            icon={<BoxIcon icon={ScrollText} />}
            to={base + '/instructions'}
          />
        )}
      </Group>
      <Internal p={p} />
      {pending && step ? (
        <span className="qa-micro" role="status">
          {step}
        </span>
      ) : (
        <Feedback error={error} pending={pending} />
      )}
      <Footer>
        {!editable(p) && reviewer ? (
          <Btn className="qa-subtle" to={base + '/reopen'}>
            Reopen {nuc ? 'form' : t ? 'report' : 'submission'}
          </Btn>
        ) : (
          <span className="qa-micro">Internal notes stay private.</span>
        )}
        {action()}
      </Footer>
      {p.sign && officer && !blocked && (
        <div className="fx-alt">
          <Btn to={base + '/receipt/existing'} className="qa-lean">
            Already submitted? Record details
          </Btn>
        </div>
      )}
      {error && (
        <Btn
          onClick={() => {
            go(base + '/submission')
            reload()
          }}
        >
          Refresh submission
        </Btn>
      )}
    </>
  )
}
