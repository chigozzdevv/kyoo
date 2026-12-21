import { CircleCheck, Files, FileText, FolderClosed } from 'lucide-react'
import { filingLabel } from '../shared/delivery'
import { followPath } from '../shared/follow'
import { description } from '../shared/review'
import type { PacketCard } from '../shared/submission'
import { call, Loading, useDesk, useLoad } from './client'
import { FlowPage, Group, Heading } from './packet'
import { Btn, Chevron, date, NewReview, Note, Pair } from './parts'

export async function allSubmissions() {
  const items: PacketCard[] = []
  let after: string | undefined
  do {
    const page = await call('submissionList', { after })
    items.push(...page.items)
    after = page.after
  } while (after)
  return items.sort((a, b) => b.at - a.at)
}
export function SubmissionList() {
  const { auth, tick } = useDesk()
  const state = useLoad(allSubmissions, String(tick))
  if (!state.data) return <Loading state={state} label="Checking your submissions…" />
  const items = state.data
  return (
    <FlowPage kind="qa-listfiles">
      <Heading action={auth.roles.includes('lead') ? <NewReview /> : null}>Submissions</Heading>
      {['Preparing', 'Submitted', 'Decisions'].map((name, i) => {
        const group = items.filter((d) => (d.decided ? 2 : d.review.submitted ? 1 : 0) === i)
        if (!group.length) return null
        const Icon = [FileText, FolderClosed, CircleCheck][i]
        return (
          <Group title={name} key={name}>
            {group.map((d) => {
              const r = d.review
              const direct = /^\d+ to review$/.test(d.state)
              const deadline = d.next && [d.nextLabel, date(d.next)].filter(Boolean).join(' ')
              let chip = d.state
              let detail = r.cycle.includes(r.edition) ? '' : r.edition
              if (direct) {
                chip = r.code === 'NUC' ? 'Review form' : 'Review report'
                detail = d.state
              }
              if (deadline) {
                if (d.decided) chip = deadline
                detail = d.decided ? '' : deadline
              }
              const extra = filingLabel(description(r), detail)
              return (
                <Btn key={r.id} className="qa-workrow qa-filerow" to={followPath(r.id, d.stage)}>
                  <Icon />
                  <Pair title={r.name} sub={extra} row />
                  <span className={'qa-filelabel' + (direct ? ' fx-go' : '')}>{chip}</span>
                  <Chevron />
                </Btn>
              )
            })}
          </Group>
        )
      })}
      {!items.length && <Note icon={Files}>Approved checklists appear here.</Note>}
    </FlowPage>
  )
}
