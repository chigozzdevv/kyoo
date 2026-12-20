import { useState } from 'react'
import { reviewPath } from '../shared/review'
import { publicTitle } from '../shared/standards'
import { call, Feedback, Loading, useAction, useDesk, useLoad } from './client'
import { Back, Btn, Footer, Input, Next, Note, Screen, Select, Tick, Title } from './parts'
import type { ReviewView } from './planning'
import { Memo, uuid } from './records'
import { CompareChecks } from './standards'
export function Revise({ r }: { r: ReviewView }) {
  const { go } = useDesk()
  const { run, pending, error } = useAction()
  const { id, version } = r.status
  const state = useLoad(() => call('migrationChoices', { id }), id)
  const [which, choose] = useState('')
  const [reason, note] = useState('')
  const [verified, verify] = useState(false)
  const [cycle, when] = useState(r.plan.cycle)
  const options = state.data
  const e = options?.find((e) => e.id === which) || options?.[0]
  const old = r.header.edition
  const back = reviewPath(id) + '/versions'
  const blocked = r.status.open > 0 || !!(r.scan && !r.scan.paused && !r.scan.completed)
  return (
    <Screen>
      <Back to={back}>Versions</Back>
      <Title sub={r.status.name + ' · ' + old.code + ' v' + old.rev}>Linked revision</Title>
      {!options ? (
        <Loading state={state} />
      ) : !e ? (
        <>
          <Note>No newer approved version applies to this subject.</Note>
          <Btn to={'standards/' + old.id}>Check standard</Btn>
        </>
      ) : (
        <>
          <Select
            label="Approved edition"
            choices={options.map((x) => ({ id: x.id, name: publicTitle(x) + ' · v' + x.rev }))}
            value={e.id}
            set={(v) => {
              choose(v)
              verify(false)
            }}
          />
          <Input label="Cycle" disabled={!!e.cycle} set={when} value={e.cycle || cycle} />
          <CompareChecks old={old.rules} next={e.rules} />
          <Note>
            {r.plan.cycle === (e.cycle || cycle)
              ? 'Kyoo keeps current decisions only for unchanged requirements in the same scope. All applicable checks will be included.'
              : 'A new cycle requires fresh decisions, dates and notice. Kyoo will search for the earlier evidence.'}{' '}
            The original remains readable.
          </Note>
          {blocked ? (
            <Note>
              Finish or pause the search and resolve active requests before revising.{' '}
              <Btn className="qa-lean" to={reviewPath(id)}>
                Open checklist
              </Btn>
            </Note>
          ) : (
            <>
              <Memo label="Reason for the revision" value={reason} set={note} />
              <Tick checked={verified} set={verify}>
                I verified the edition and its applicability to this subject and cycle.
              </Tick>
              <Feedback pending={pending} error={error} />
              <Footer>
                <Btn to={back}>Cancel</Btn>
                <Next
                  disabled={
                    pending || !verified || reason.trim().length < 4 || !(e.cycle || cycle.trim())
                  }
                  onClick={() =>
                    void run(async () => {
                      const result = await call('migrateReview', {
                        id,
                        version,
                        op: uuid(),
                        edition: e.id,
                        revision: e.rev,
                        cycle: e.cycle || cycle,
                        reason,
                        verified: true,
                      })
                      go(reviewPath(result.id), true)
                    })
                  }
                >
                  Create linked revision
                </Next>
              </Footer>
            </>
          )}
        </>
      )}
    </Screen>
  )
}
