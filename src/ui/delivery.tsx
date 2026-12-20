import { useState } from 'react'
import { today } from '../shared/access'
import { ensure } from '../shared/errors'
import type { Delivery, FollowAction } from '../shared/follow'
import { baseRef, type RecordInfo } from '../shared/source'
import { Evidence } from './case'
import { useDesk } from './client'
import { Facts } from './evidence'
import { Group } from './packet'
import { Card, date, Input, Note, Tick } from './parts'
import { Inspect, Memo, ReceiptPicker } from './records'

export function useDelivery(min: string, combined = false) {
  const { auth } = useDesk()
  const [sent, set] = useState('')
  const [ref, edit] = useState('')
  const [proof, pick] = useState<RecordInfo>()
  const [observed, note] = useState('')
  const [verified, confirm] = useState(false)
  const [existing, already] = useState(false)
  const [grouped, share] = useState(false)
  function value(): Extract<FollowAction, { action: 'respond' }>['delivery'] {
    ensure(
      sent && ref.trim() && proof && observed.trim().length >= 4 && verified,
      'Record the date, reference and proof and verify successful delivery.',
    )
    return {
      receipt: { date: sent, reference: ref, observed, alreadySent: existing, confirmed: true },
      proof: baseRef(proof.ref),
      grouped,
    }
  }
  return {
    value,
    dirty: !!(sent || ref || proof || observed || verified || existing || grouped),
    fields: (
      <Group title="Confirmation">
        <div className="ky-stack">
          <div className="qa-casefields qa-even">
            <Input
              label="Date sent"
              type="date"
              max={today(auth.site?.zone ?? 'UTC')}
              min={min}
              value={sent}
              set={(s) => {
                set(s)
                confirm(false)
              }}
            />
            <Input
              label="Reference"
              value={ref}
              set={(s) => {
                edit(s)
                confirm(false)
              }}
            />
          </div>
          {proof ? (
            <>
              <Card
                title={proof.title}
                sub="Proof of delivery"
                right="Replace"
                onClick={() => {
                  pick(undefined)
                  confirm(false)
                }}
              />
              <Inspect source={proof.ref} />
            </>
          ) : (
            <ReceiptPicker
              onSelect={(record) => {
                pick(record)
                confirm(false)
              }}
            />
          )}
          <Memo
            label="What confirms successful delivery?"
            value={observed}
            set={note}
            limit={1500}
          />
          <Note>
            Use the confirmed reference and date. For a screenshot, transcribe the confirmation in
            your note.
          </Note>
          <Tick checked={existing} set={already}>
            This was already delivered outside Kyoo.
          </Tick>
          {combined && (
            <Tick checked={grouped} set={share}>
              The same receipt confirms delivery of several responses, including this one.
            </Tick>
          )}
          <Tick checked={verified} set={confirm}>
            I verified successful delivery of the exact files and the reference on the proof.
          </Tick>
        </div>
      </Group>
    ),
  }
}
export function ProofOfDelivery({ value }: { value: Delivery }) {
  return (
    <>
      <Facts>
        {[
          ['Date sent', date(value.date)],
          ['Reference', value.reference],
        ]}
      </Facts>
      <Evidence
        source={value.proof}
        title="View confirmation"
        sub={value.grouped ? 'Combined delivery' : undefined}
      />
    </>
  )
}
