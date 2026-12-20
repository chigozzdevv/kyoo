import { Fragment } from 'react'
import { followPath } from '../shared/follow'
import { filed, readCase, useChange } from './case'
import { call, Loading, useDesk, useLoad } from './client'
import { FollowUp } from './followUp'
import { OutcomeScreen } from './outcome'
import { CaseHeader, type Flow, stages, steps } from './packet'
import { Btn, date, Note } from './parts'
import { Inspections } from './visits'

export function AfterFiling(props: Flow) {
  const { p, reload } = props
  const { path, auth } = useDesk()
  const read = useLoad(
    () => call('inspectionRecords', readCase(p)),
    [p.id, p.version, p.review.version].join('/'),
  )
  const { save, pending, feedback } = useChange(props)
  const step = steps.indexOf(path[2])
  const d = read.data
  if (!d)
    return (
      <>
        <Loading state={read} label="Checking visit records and source access…" />
        {read.error && <Btn onClick={reload}>Refresh submission</Btn>}
      </>
    )
  if (!p.receipt || !p.guide || d.unavailable)
    return (
      <>
        <CaseHeader at="Submission" p={p} />
        <Note>
          A source is unavailable. Ask Academic Planning to restore permission to the filed
          documents and visit records.
        </Note>
        <Btn onClick={reload}>Check access</Btn>
        {auth.roles.includes('lead') &&
          d.grants.map((g) => (
            <Btn
              disabled={pending}
              key={g.grant}
              onClick={() =>
                save(
                  () => ({ action: 'revoke', visit: g.visit, grant: g.grant }),
                  filed(p),
                  'Panel access revoked.',
                )
              }
            >
              Revoke access through {date(g.until)}
            </Btn>
          ))}
        {feedback}
        <Btn to={filed(p)}>View filed submission</Btn>
      </>
    )
  if (step > stages.indexOf(p.stage))
    return (
      <>
        <CaseHeader p={p} at={p.stage} />
        <Note>Complete the outstanding steps before continuing.</Note>
        <Btn to={followPath(p.id, p.stage)}>Go to {p.stage.toLowerCase()}</Btn>
      </>
    )
  const flow = { ...props, d }
  return (
    <Fragment key={path.join('/')}>
      {d.changed.length > 0 && (
        <Note>
          Visit or follow-up sources have newer revisions. The recorded copies are preserved. Review
          the changes before acting.
        </Note>
      )}
      {path[2] === 'inspection' ? (
        <Inspections {...flow} />
      ) : path[2] === 'follow-up' ? (
        <FollowUp {...flow} />
      ) : (
        <OutcomeScreen {...flow} />
      )}
    </Fragment>
  )
}
