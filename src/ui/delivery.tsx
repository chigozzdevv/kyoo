import { useState } from 'react'
import { today } from '../shared/access'
import { ensure } from '../shared/errors'
import type { Delivery, FollowAction } from '../shared/follow'
import { baseRef, type RecordInfo, revKey } from '../shared/source'
import { Evidence } from './case'
import { call, useDesk, useLoad } from './client'
import { Facts } from './evidence'
import { Group } from './packet'
import { Btn, date, Input, Tick } from './parts'
import { Inspect, Memo, ReceiptPicker } from './records'

type DeliveryOptions = {
  min?: string
  approvedAt?: number
  prior?: Delivery[]
  submission?: boolean
  email?: boolean
}

export function useDelivery({ min, approvedAt, prior, submission, email }: DeliveryOptions = {}) {
  const { auth } = useDesk()
  const zone = auth.site?.zone ?? 'UTC'
  const max = today(zone)
  const [dateEdit, set] = useState<string>()
  const [refEdit, edit] = useState<string>()
  const [proof, pick] = useState<RecordInfo>()
  const [observed, note] = useState('')
  const [verified, confirm] = useState(false)
  const [existing, already] = useState(false)
  const [grouped, share] = useState(false)
  const image = proof && /\.(?:png|jpe?g)$/i.test(proof.title)
  const hints = useLoad(
    () =>
      proof && !image
        ? call('receiptHints', { ref: baseRef(proof.ref), email: !!email })
        : Promise.resolve(undefined),
    proof ? revKey(proof.ref) + '/' + !!email : '',
  )
  const reading = !!proof && !image && !hints.data && !hints.error
  const suggested = hints.data?.date
  const sent =
    dateEdit ?? (suggested && suggested <= max && (!min || suggested >= min) ? suggested : '')
  const ref = refEdit ?? hints.data?.reference ?? ''
  const early = !!approvedAt && !!sent && sent < today(zone, approvedAt)
  const combined = prior?.some((r) => r.date === sent && r.reference === ref.trim())
  function changed() {
    confirm(false)
    already(false)
    share(false)
  }
  function select(record?: RecordInfo) {
    pick(record)
    changed()
    set(undefined)
    edit(undefined)
    note('')
  }
  function value(): Extract<FollowAction, { action: 'respond' }>['delivery'] {
    ensure(proof, 'Attach the delivery receipt.')
    ensure(sent && ref.trim(), 'Check the receipt date and reference.')
    ensure(
      !image || observed.trim().length >= 10,
      'Transcribe the delivery status, date and reference.',
    )
    ensure(!early || existing, 'Confirm the earlier delivery.')
    ensure(!reading && verified, 'Verify the files and receipt before recording delivery.')
    return {
      receipt: {
        date: sent,
        reference: ref.trim(),
        observed: image ? observed : '',
        alreadySent: submission || (early && existing),
        confirmed: true,
      },
      proof: baseRef(proof.ref),
      grouped: !!combined && grouped,
    }
  }
  return {
    value,
    dirty: !!proof,
    fields: (
      <Group
        title="Delivery receipt"
        action={
          proof && (
            <Btn className="qa-lean" onClick={() => select()}>
              Replace
            </Btn>
          )
        }
      >
        <div className="ky-stack">
          {!proof ? (
            <ReceiptPicker onSelect={select} />
          ) : (
            <>
              <Inspect key={revKey(proof.ref)} source={proof.ref} compact />
              {reading ? (
                <span className="qa-micro" role="status">
                  Reading receipt…
                </span>
              ) : (
                <>
                  <div className="qa-casefields qa-even">
                    <Input
                      label={submission ? 'Date submitted' : 'Date sent'}
                      type="date"
                      max={max}
                      min={min}
                      value={sent}
                      set={(s) => {
                        changed()
                        set(s)
                      }}
                    />
                    <Input
                      label={email ? 'Message ID' : 'Reference'}
                      value={ref}
                      set={(s) => {
                        changed()
                        edit(s)
                      }}
                    />
                  </div>
                  {image && (
                    <Memo
                      label="Delivery status, date and reference in the screenshot"
                      value={observed}
                      set={(s) => {
                        confirm(false)
                        note(s)
                      }}
                      limit={1500}
                    />
                  )}
                  {early && (
                    <Tick
                      checked={existing}
                      set={(v) => {
                        already(v)
                        confirm(false)
                      }}
                    >
                      These files were delivered before approval.
                    </Tick>
                  )}
                  {combined && (
                    <Tick
                      checked={grouped}
                      set={(v) => {
                        share(v)
                        confirm(false)
                      }}
                    >
                      This receipt covers both responses.
                    </Tick>
                  )}
                  <Tick checked={verified} set={confirm}>
                    I verified delivery of these files against the receipt.
                  </Tick>
                </>
              )}
            </>
          )}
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
