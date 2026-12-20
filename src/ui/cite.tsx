import { BookOpen } from 'lucide-react'
import { useState } from 'react'
import type { Citation } from '../forms/schema'
import { revKey } from '../shared/source'
import type { Handoff, PacketInfo } from '../shared/submission'
import { choices } from './packet'
import { Btn, Input, Select } from './parts'
import { Inspect, Memo } from './records'

export const emptyCitation = () => ({ source: '', part: 1, location: '', excerpt: '' })
export function Count({
  label,
  value,
  set,
  min = 1,
  max = 100000,
}: {
  label: string
  value?: number
  set: (n: number) => void
  min?: number
  max?: number
}) {
  return (
    <Input
      type="number"
      min={min}
      max={max}
      step={1}
      label={label}
      value={value || min === 0 ? String(value ?? '') : ''}
      set={(v) => set(Math.max(0, Math.min(Math.floor(Number(v)), max)))}
    />
  )
}
export function Locate({
  p,
  value,
  set,
  attachment = false,
  children,
}: {
  p: PacketInfo
  value: Handoff['instructions']
  set: (v: Handoff['instructions']) => void
  attachment?: boolean
  children?: React.ReactNode
}) {
  const [visible, toggle] = useState(false)
  const row = p.available.find((s) => revKey(s.proof) === value.source)
  const options = choices(p).filter(
    (c) => !attachment || p.available.find((d) => revKey(d.proof) === c.id)?.proof.kind === 'file',
  )
  return (
    <>
      <Select
        label="Approved record"
        placeholder="Choose a record"
        choices={options}
        value={options.some((c) => c.id === value.source) ? value.source : ''}
        set={(source) => {
          set({ ...emptyCitation(), source, location: attachment ? 'Complete file' : '' })
          toggle(false)
        }}
      />
      {row && (
        <>
          <Btn className="qa-lean" onClick={() => toggle(!visible)}>
            <BookOpen />
            {visible ? 'Close source' : 'Open source'}
          </Btn>
          {visible && (
            <Inspect
              key={value.source + value.part}
              source={row.proof}
              initialPart={value.part}
              history
              close={() => toggle(false)}
            />
          )}
        </>
      )}
      {!attachment && (
        <Count
          label="Page or part"
          value={value.part}
          max={5000}
          set={(part) => set({ ...value, part })}
        />
      )}
      {children}
      <Input
        label="Section, row or cell"
        value={value.location}
        set={(location) => set({ ...value, location })}
      />
      {!attachment && (
        <Memo
          label="Exact source passage"
          value={value.excerpt}
          set={(excerpt) => set({ ...value, excerpt })}
        />
      )}
    </>
  )
}
export function Ranges({ value, set }: { value: Citation; set: (c: Citation) => void }) {
  return (
    <>
      <div className="qa-even">
        <Count
          label="First answer row"
          max={5000}
          value={value.first}
          set={(n) => set({ ...value, first: n || undefined })}
        />
        <Count
          label="Last answer row"
          max={5000}
          value={value.last}
          set={(n) => set({ ...value, last: n || undefined })}
        />
      </div>
      <details open={value.fromLine !== undefined || undefined}>
        <summary>Source line range for longer tables</summary>
        <div className="qa-even">
          <Count
            label="First source line"
            value={value.fromLine}
            set={(n) => set({ ...value, fromLine: n || undefined })}
          />
          <Count
            label="Last source line"
            value={value.toLine}
            set={(n) => set({ ...value, toLine: n || undefined })}
          />
        </div>
      </details>
    </>
  )
}
