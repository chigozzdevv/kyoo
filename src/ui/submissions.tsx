import { lazy, Suspense } from 'react'
import { templateFor } from '../forms/templates'
import { CheckFiles, Reopen, ReviewPdf } from './approval'
import { call, Loading, useDesk, useLoad } from './client'
import { DocumentList, Filed, FilingSummary } from './filingSummary'
import { FormReturn } from './formReturn'
import { HandoffView, RecordReceipt } from './handoff'
import { Instructions } from './instructions'
import { Materials, PacketLog, RequestRecord, Supporting } from './materials'
import { type Flow, FlowPage } from './packet'
import { Btn } from './parts'
import { Reader } from './reader'
import { SubmissionList } from './submissionList'

const AfterFiling = lazy(() => import('./afterFiling').then((x) => ({ default: x.AfterFiling })))
function Detail({ p, reload }: Flow) {
  const { path } = useDesk()
  const page = path[2]
  const t = templateFor(p.template)
  const props = { p, reload }
  if (p.review.submitted && ['inspection', 'follow-up', 'outcome'].includes(page))
    return (
      <FlowPage kind="qa-case">
        <Suspense fallback={<span role="status">Opening review…</span>}>
          <AfterFiling {...props} />
        </Suspense>
      </FlowPage>
    )
  if (page === 'form' && t) return <Reader {...props} t={t} />
  function view() {
    switch (page) {
      case 'history':
        return <PacketLog p={p} />
      case 'ask':
        return <RequestRecord p={p} />
      case 'sources':
        return <Materials {...props} />
      case 'return':
        return t && <FormReturn {...props} t={t} />
      case 'template':
      case 'support':
        return <Supporting {...props} />
      case 'instructions':
        return <Instructions {...props} />
      case 'pdf':
        return <ReviewPdf p={p} />
      case 'approval':
        return <CheckFiles {...props} />
      case 'reopen':
        return <Reopen {...props} />
      case 'documents':
        return <DocumentList p={p} />
      case 'handoff':
        return <HandoffView {...props} />
      case 'receipt':
        return <RecordReceipt {...props} />
      default:
        return p.review.submitted ? <Filed p={p} /> : <FilingSummary {...props} />
    }
  }
  return (
    <FlowPage
      kind={page === 'handoff' ? (p.guide?.channel === 'Email' ? 'fx-mail' : 'fx-portal') : ''}
    >
      {view()}
    </FlowPage>
  )
}
function Submission({ id }: { id: string }) {
  const { tick, path } = useDesk()
  const state = useLoad(() => call('submission', { id }), id + '/' + tick)
  if (!state.data)
    return (
      <>
        <Loading state={state} label="Checking submission and source access…" />
        {state.error && (
          <FlowPage>
            <Btn to="submissions">Back to submissions</Btn>
          </FlowPage>
        )}
      </>
    )
  return <Detail key={id + '/' + path[2]} p={state.data} reload={state.retry} />
}
export function Submissions() {
  const { path } = useDesk()
  return path[1] ? <Submission id={path[1]} /> : <SubmissionList />
}
