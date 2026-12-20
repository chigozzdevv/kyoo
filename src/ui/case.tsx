import { useState } from 'react'
import { ensure } from '../shared/errors'
import {
  type AuthorityInput,
  type Docket,
  type Exhibit,
  type FollowAction,
  followPath,
  type Reference,
} from '../shared/follow'
import { baseRef, labelAt, type Proof, type RecordInfo, revKey } from '../shared/source'
import { type PacketInfo, submissionPath } from '../shared/submission'
import { call, Feedback, type Output, useAction, useDesk, useProtect } from './client'
import type { Flow } from './packet'
import { Btn, Card, Input, Tick } from './parts'
import { Inspect, Memo, Selected, uuid } from './records'

export type Case = Flow & { d: Docket }
export type Saved = Output<'recordFollowUp'>
export const readCase = (p: PacketInfo) => ({
  id: p.id,
  version: p.review.version,
  packet: p.version,
})
export const inspection = (p: PacketInfo, id?: string) => followPath(p.id, 'Inspection', id)
export const follow = (p: PacketInfo, id?: string) => followPath(p.id, 'Follow-up', id)
export const result = (p: PacketInfo, id?: string) => followPath(p.id, 'Outcome', id)
export const filed = (p: PacketInfo) => submissionPath(p.id) + '/submission'
export const names = (values: readonly string[]) => values.map((id) => ({ id, name: id }))
export function useChange({ p, reload }: Flow, dirty = false) {
  const { go, notify } = useDesk()
  const release = useProtect(dirty)
  const { run, error, pending, warn } = useAction()
  const save = (next: () => FollowAction, to: string | ((res: Saved) => string), message: string) =>
    void run(async () => {
      const change = next()
      const data = await call('recordFollowUp', { ...readCase(p), op: uuid(), change })
      release()
      go(typeof to === 'string' ? to : to(data), true)
      reload()
      notify(data.issue ?? message)
    })
  return {
    save,
    pending,
    reset: () => warn(''),
    feedback: (
      <Feedback error={error} pending={pending}>
        {/refresh|changed|interrupted/i.test(error) && (
          <Btn
            onClick={() => {
              if (dirty) go(filed(p))
              else reload()
            }}
            className="qa-lean"
          >
            {dirty ? 'Return to submission' : 'Refresh submission'}
          </Btn>
        )}
      </Feedback>
    ),
  }
}
export const exhibitName = (r: Exhibit) =>
  r.title + ' · ' + labelAt(r.proof) + (r.supplement ? ' · Supplement' : '')
export const records = (d: Docket) =>
  d.exhibits.map((x) => ({ id: revKey(x.proof), name: exhibitName(x) }))
export const exhibit = (d: Docket, id: string) => d.exhibits.find((x) => revKey(x.proof) === id)
export function Evidence({
  source,
  title,
  sub,
  part = 1,
}: {
  source: Proof
  title: string
  sub?: string
  part?: number
}) {
  const [visible, show] = useState(false)
  return (
    <>
      <Card
        title={title}
        sub={[sub, labelAt(source)].filter(Boolean).join(' · ')}
        onClick={() => show(!visible)}
      />
      {visible && <Inspect source={source} history initialPart={part} close={() => show(false)} />}
    </>
  )
}
export function ReferenceRow({ reference: r, title }: { reference: Reference; title: string }) {
  return (
    <Evidence
      source={r.proof}
      title={title}
      sub={r.location + ' · Part ' + r.part + (r.transcribed ? ' · Transcribed' : '')}
      part={r.part}
    />
  )
}
export function useCitation() {
  const [record, choose] = useState<RecordInfo>()
  const [part, number] = useState('1')
  const [location, where] = useState('')
  const [excerpt, quote] = useState('')
  const [transcribed, copy] = useState(false)
  const [checked, agree] = useState(false)
  function value(): AuthorityInput {
    ensure(record, 'Choose the source record or upload a restricted copy.')
    ensure(
      location.trim() && excerpt.trim().length >= 4,
      'Enter the source location and exact passage.',
    )
    ensure(checked, 'Confirm the passage and its source before saving.')
    return {
      source: baseRef(record.ref),
      part: Number(part),
      location,
      excerpt,
      transcribed,
      checked,
    }
  }
  return {
    dirty: !!(record || location || excerpt || transcribed || checked),
    value,
    record,
    excerpt,
    part,
    location,
    fields: (label: string) => (
      <div className="ky-stack">
        <Selected
          label={label}
          value={record}
          confluenceOnly
          set={(item) => {
            choose(item)
            agree(false)
            copy(false)
          }}
        />
        {record && (
          <>
            <div className="qa-casefields qa-even">
              <Input
                label="Page or part"
                value={part}
                type="number"
                min={1}
                max={5000}
                set={(v) => {
                  number(v)
                  agree(false)
                }}
              />
              <Input
                label="Section, row or cell"
                value={location}
                set={(v) => {
                  where(v)
                  agree(false)
                }}
              />
            </div>
            <Memo
              label="Exact source passage"
              value={excerpt}
              set={(v) => {
                quote(v)
                agree(false)
              }}
            />
            {/\.(?:pdf|png|jpe?g)$/i.test(record.title) && (
              <Tick
                checked={transcribed}
                set={(v) => {
                  copy(v)
                  agree(false)
                }}
              >
                This is an image without searchable text. I verified the transcription against the
                original.
              </Tick>
            )}
            <Tick checked={checked} set={agree}>
              I verified the passage, dates and instructions against this source.
            </Tick>
          </>
        )}
      </div>
    ),
  }
}
export const replaceAt = <T,>(list: T[], i: number, update: Partial<T>) =>
  list.map((x, n) => (n === i ? { ...x, ...update } : x))
export const removeAt = <T,>(list: T[], i: number) => list.filter((_, n) => n !== i)
