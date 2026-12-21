import type { ReactNode } from 'react'
import type { Offering } from '../shared/directory'
import type { Assessment } from '../shared/review'
import { unit } from './unit'

export function Grid({
  columns,
  rows,
  custom = false,
}: {
  columns: string[]
  rows: ReactNode[][]
  custom?: boolean
}) {
  const style = custom
    ? {
        gridTemplateColumns: '0.8fr repeat(' + (columns.length - 1) + ',minmax(115px,1fr))',
        minWidth: Math.max(310, (columns.length - 1) * 115 + 95),
      }
    : undefined
  return (
    // biome-ignore lint/a11y/useSemanticElements: the supplied responsive layout uses an ARIA table with grid rows.
    <div className="qa-table" role="table">
      {[columns, ...rows].map((row, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: presentation-only grid with no component state
        // biome-ignore lint/a11y/useSemanticElements: ARIA table row matches the original responsive table layout.
        // biome-ignore lint/a11y/useFocusableInteractive: only the buttons inside the read-only cells are interactive.
        <div className="qa-tableline" role="row" key={i} style={style}>
          {row.map((cell, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: columns have fixed positions
            <span key={j} role={i ? 'cell' : 'columnheader'}>
              {cell}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

export function ExamSummary({
  sessions,
  terms,
  total,
  accepted = 0,
  matched,
  heading: Heading = 'h2',
  renderTerm,
}: {
  sessions: readonly string[]
  terms: readonly string[]
  total: number
  accepted?: number
  matched: number
  heading?: 'h2' | 'h4'
  renderTerm: (session: string, term: string) => ReactNode
}) {
  return (
    <section className="qa-matrix">
      <div className="qa-matrix-label">
        <Heading>
          {accepted || matched} of {unit(total, 'paper')} {accepted ? 'accepted' : 'matched'}
        </Heading>
      </div>
      <Grid
        columns={[
          'Session',
          ...terms.map((s) => s + (/semester|term/i.test(s) ? '' : ' semester')),
        ]}
        custom={terms.length !== 2}
        rows={sessions.map((session) => [
          session,
          ...terms.map((term) => renderTerm(session, term)),
        ])}
      />
    </section>
  )
}

export function ComparisonTable({
  item: i,
  candidate: m,
  expected,
}: {
  item: {
    course?: Pick<Offering, 'code' | 'name' | 'session' | 'semester' | 'date'>
    target?: string
    period: string
  }
  candidate: Pick<Assessment, 'points' | 'result' | 'location'>
  expected: string
}) {
  const point = (name: string) =>
    m.points.find((p) => p.startsWith(name + ' · '))?.slice(name.length + 3)
  const o = i.course
  const values = o
    ? [
        ['Course', o.code, point('Course code')],
        ['Title', o.name, point('Title')],
        ['Session', o.session, point('Session')],
        ['Semester', o.semester, point('Semester')],
        ...(o.date ? [['Exam date', o.date, point('Exam date')]] : []),
      ]
    : [
        ['Evidence', i.target || expected, m.points.join(' · ') || m.location],
        ...(i.period ? [['Period', i.period, point('Academic session')]] : []),
      ]
  const bad = m.result === 'wrong' || m.result === 'unreadable'
  return (
    <Grid
      columns={['Check', o ? 'Timetable' : 'Required', 'In the file']}
      rows={values.map(([n, b, a]) => [
        n,
        b,
        <span key={n} className={bad && b !== a ? 'qa-issue qa-em' : ''}>
          {a || 'Verify in source'}
        </span>,
      ])}
    />
  )
}
