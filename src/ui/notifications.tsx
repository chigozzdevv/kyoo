import { useEffect } from 'react'
import { call, Feedback, useAction, useDesk, useLoad } from './client'
import { Btn, date, Note, Pair } from './parts'

const label = {
  action: 'Action needed',
  received: 'Evidence received',
  reminder: 'Upcoming deadline',
  due: 'Due today',
  overdue: 'Past deadline',
  change: 'Review source changes',
  standard: 'New standards edition',
}
function useWhen() {
  const { auth } = useDesk()
  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone: auth.site?.zone,
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  return (at: number) => date.format(at)
}
export function Updates() {
  const { tick } = useDesk()
  const state = useLoad(() => call('reminders', {}), String(tick))
  const { run, error, pending } = useAction()
  const when = useWhen()
  const items = state.data || []
  const mark = (ids: string[]) =>
    void run(async () => {
      await call('acknowledge', { ids })
      state.retry()
    })
  if (state.error)
    return (
      <Feedback error={state.error}>
        <Btn className="qa-lean" onClick={state.retry}>
          Retry reminders
        </Btn>
      </Feedback>
    )
  if (!items.length) return null
  return (
    <details className="ky-detail">
      <summary>
        {items.length} {items.length === 1 ? 'new update' : 'new updates'}
      </summary>
      {items.map((n) => (
        <div className="ky-result" key={n.ids[0]}>
          <Btn className="qa-cardrow" to={n.to}>
            <Pair
              title={label[n.type]}
              sub={n.due ? (n.task ?? 'Review') + ' · ' + date(n.due) : when(n.at)}
            />
          </Btn>
          <Btn className="qa-lean" disabled={pending} onClick={() => mark(n.ids)}>
            Mark as read
          </Btn>
        </div>
      ))}
      {items.length > 1 && (
        <Btn
          className="qa-lean"
          disabled={pending}
          onClick={() => mark(items.flatMap((x) => x.ids))}
        >
          Mark all as read
        </Btn>
      )}
      <Feedback error={error} pending={pending} />
    </details>
  )
}
export function CheckHistory() {
  const { tick, notify } = useDesk()
  const { data, retry, error } = useLoad(() => call('checkStatus', {}), String(tick))
  const action = useAction()
  const when = useWhen()
  const running = data?.records.find(
    (job) =>
      ['Checking', 'Queued', 'Retrying'].includes(job.status) && Date.now() - job.at < 180000,
  )
  useEffect(() => {
    if (!running) return
    const timeout = setTimeout(retry, 10000)
    return () => clearTimeout(timeout)
  }, [running, retry])
  return (
    <details className="ky-detail">
      <summary>Background checks</summary>
      <div className="ky-stack">
        <p>
          Hourly checks compare source versions and deadlines. Restricted sources are checked again
          when you open them.
        </p>
        {data?.lastSignal && (
          <span className="qa-micro">Latest source event · {when(data.lastSignal)}</span>
        )}
        {data && !data.records.length && <Note>No checks have run yet.</Note>}
        {data?.records.map((job) => (
          <div className="ky-stack" key={job.mode}>
            <Pair
              title={job.mode + ' · ' + job.status}
              sub={when(job.at) + ' · ' + job.reviews + ' reviews'}
            />
            <span className="qa-micro">
              {job.mode !== 'Event' && (
                <>
                  {' '}
                  {job.checked} verified · {job.skipped} skipped · {job.failed} failed ·{' '}
                </>
              )}
              {job.changes} {job.changes === 1 ? 'change' : 'changes'} · {job.reminders}{' '}
              {job.reminders === 1 ? 'reminder' : 'reminders'}
              {job.attempt ? ' · Retry ' + job.attempt : ''}
            </span>
          </div>
        ))}
        {data?.records.some(
          (j) =>
            ['Checking', 'Queued', 'Retrying'].includes(j.status) && Date.now() - j.at >= 180000,
        ) && (
          <Note>
            This check has stopped reporting progress. Refresh to check for a late result or run a
            new check.
          </Note>
        )}
        {data?.records.some((j) => j.failed || j.skipped) && (
          <Note>
            Open the review with your own account to check restricted records. Retry any failed
            connections.
          </Note>
        )}
        <div className="ky-options">
          <Btn className="qa-lean" disabled={action.pending} onClick={retry}>
            Refresh checks
          </Btn>
          <Btn
            disabled={action.pending || (!!running && running.mode === 'Manual')}
            onClick={() =>
              void action.run(async () => {
                await call('runChecks', { op: crypto.randomUUID() })
                notify('Background check queued.')
                retry()
              })
            }
          >
            Run checks now
          </Btn>
        </div>
        <Feedback pending={action.pending} error={action.error || error} />
      </div>
    </details>
  )
}
