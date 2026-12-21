import { ChevronDown, ChevronUp } from 'lucide-react'
import type { Question } from '../forms/schema'
import { unit } from './unit'

type FieldProps = {
  field: Question
  open: boolean
  toggle: () => void
  condition?: string
  used?: string[]
  compact?: boolean
}

// The standard viewer and the public field guide use the same disclosure.
// Location and cross-reference lookups stay with the caller that owns the template.
export function TemplateField({ field: f, open, toggle, condition, used, compact }: FieldProps) {
  return (
    <section className={'fx-record' + (open ? ' fx-open' : '')}>
      <button type="button" className="fx-field" aria-expanded={open} onClick={toggle}>
        <span className="qa-name">
          <span className="fx-field-name">{f.title}</span>
          <span className="fx-field-value">
            {f.kind === 'table'
              ? unit(f.columns?.length ?? 0, 'column')
              : f.kind[0].toUpperCase() + f.kind.slice(1)}
            {f.when ? ' · Conditional' : ''}
          </span>
        </span>
        {open ? <ChevronUp /> : <ChevronDown />}
      </button>
      {open && (
        <div className="ky-mapping qa-col">
          {f.help && <p>{f.help}</p>}
          {f.when && condition && (
            <p>
              Applies when “{condition}” is “{f.when[1]}”.
            </p>
          )}
          {!!f.choices?.length && <p>{f.choices.join(' · ')}</p>}
          {f.periods && (
            <p>
              {unit(f.periods.count, 'period')}
              {f.periods.each ? ' · ' + unit(f.periods.each, 'row') + ' per period' : ''}
            </p>
          )}
          {!compact && !!f.columns?.length && (
            <ol>
              {f.columns.map((col, i) => (
                <li key={col.title + String(i)}>
                  {col.title}
                  {col.calculation ? ' · ' + col.calculation.note : ''}
                </li>
              ))}
            </ol>
          )}
          {!compact && !!f.totals?.length && (
            <p>Kyoo calculates a total across rows for {unit(f.totals.length, 'column')}.</p>
          )}
          {f.na && <p>Explain any “not applicable” decision.</p>}
          {!!used?.length && <p>Also used in {used.join(', ')}.</p>}
          {!compact && (
            <span className="qa-micro">
              A reviewer checks the source and version before approval.
            </span>
          )}
        </div>
      )}
    </section>
  )
}
