import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crop,
  FileText,
  Maximize2,
  Minimize2,
  PenLine,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { applies, type Question, type Sheet, type Template } from '../forms/schema'
import { answersOf } from '../forms/templates'
import { fieldPath, submissionPath } from '../shared/submission'
import { AnswerPanel, answerText } from './answers'
import { call, Loading, useDesk, useLoad } from './client'
import { editable, type Flow, formRoute, readPacket } from './packet'
import { Btn, Next, Note, Select } from './parts'
import { Pdf } from './pdf'
import { Questionnaire, SectionDraft, UndergraduatePreview } from './preview'

export function Reader({ p, t, reload }: { t: Template } & Flow) {
  const { path, go, auth } = useDesk()
  const s = t.sheets.find((sh) => sh.id === path[3]) ?? t.sheets[0]
  const index = t.sheets.indexOf(s)
  const [wide, expand] = useState(false)
  const [blank, original] = useState(false)
  const [full, entire] = useState(false)
  const location = (sh: Sheet, q?: string) => fieldPath(p.id, sh.id, q)
  const nuc = t.official?.type === 'pdf'
  const here = submissionPath(p.id)
  const back = here + '/submission'
  const choices = answersOf({ entries: p.fields })
  const fields = s.fields.filter((f) => applies(f, choices))
  const focus = fields.find((f) => f.id === path[4])?.id ?? ''
  const nextId = p.remaining.find((k) => k !== focus)
  const toggle = (id: string) => go(location(s, focus === id ? undefined : id))
  const state = useLoad(
    () => call('formSheet', { ...readPacket(p), sheet: s.id }),
    p.id + '/' + p.version + '/' + s.id,
  )
  const entries = state.data ?? {}
  const properties = { p, s, entries, questions: fields, focus, pick: toggle, full }
  const locked = !editable(p)
  const [prepared, show] = useState(true)
  const found = fields.flatMap((f) => p.prepared?.locations[f.id] ?? [])
  const actual = p.prepared && (p.prepared.locations[focus]?.[0] ?? found[0])
  const linked = !!(p.prepared && actual && prepared && !blank && !nuc)
  useEffect(() => {
    if (!focus || wide || !state.data) return
    const item = document.getElementById('review-' + focus)
    if (
      item &&
      (item.getBoundingClientRect().bottom > window.innerHeight ||
        item.getBoundingClientRect().top < 0)
    )
      item.scrollIntoView({ block: 'nearest' })
  }, [focus, wide, state.data])
  function summary(f: Question) {
    if (p.deniedFields.includes(f.id)) return 'Review source access'
    const e = entries[f.id]
    const text = answerText(f, e?.answer)
    return text.length > 140 ? text.slice(0, 139) + '…' : text || 'Needs review'
  }
  return (
    <main className={'fx-reader qa-arrive' + (wide ? ' fx-wide' : '')}>
      <header className="fx-head">
        <Btn className="fx-arrow" aria-label="Back to submission" to={back}>
          <ArrowLeft />
        </Btn>
        <div className="fx-heading">
          <h1>
            {p.review.code} {t.title}
          </h1>
          <span className="qa-micro">
            {p.review.name} · {p.review.cycle}
          </span>
        </div>
        {locked ? (
          <Btn to={back}>Done</Btn>
        ) : nextId ? (
          <Next to={formRoute(p, t, nextId)}>Review flagged answer</Next>
        ) : (
          <Next to={back}>Review submission</Next>
        )}
      </header>
      <div className="fx-layout">
        <section className="fx-stage" aria-label="Document preview">
          <div className="fx-toolbar">
            <div className="fx-pager">
              <Btn
                className="fx-arrow"
                aria-label="Previous section"
                disabled={!index}
                to={index ? location(t.sheets[index - 1]) : undefined}
              >
                <ChevronLeft />
              </Btn>
              <Select
                bare
                label="Document section"
                choices={t.sheets.map((sh) => ({ id: sh.id, name: sh.title }))}
                value={s.id}
                set={(v) => go(fieldPath(p.id, v))}
              />
              <Btn
                className="fx-arrow"
                aria-label="Next section"
                disabled={index === t.sheets.length - 1}
                to={index < t.sheets.length - 1 ? location(t.sheets[index + 1]) : undefined}
              >
                <ChevronRight />
              </Btn>
            </div>
            <div className="fx-tools">
              <fieldset className="fx-toggle ky-plain" aria-label="Preview">
                <Btn className="fx-mode" aria-pressed={!blank} onClick={() => original(false)}>
                  Filled
                </Btn>
                <Btn className="fx-mode" aria-pressed={blank} onClick={() => original(true)}>
                  {nuc ? 'Blank' : 'Template'}
                </Btn>
              </fieldset>
              <Btn
                className="fx-arrow"
                aria-label={wide ? 'Show evidence' : 'Expand page'}
                aria-pressed={wide}
                onClick={() => expand(!wide)}
              >
                {wide ? <Minimize2 /> : <Maximize2 />}
              </Btn>
            </div>
          </div>
          {!p.blank && p.hidden > 0 ? (
            <Note>
              The original is unavailable to this account.{' '}
              <Btn className="qa-lean" to={here + '/sources'}>
                Check access
              </Btn>
            </Note>
          ) : (
            !p.blank && (
              <Note>
                Connect the unchanged original to review the blank document and render this edition.{' '}
                {auth.roles.includes('reviewer') && editable(p) && (
                  <Btn className="qa-lean" to={here + '/template'}>
                    Connect original
                  </Btn>
                )}
              </Note>
            )
          )}
          <div className="fx-paperwell">
            {blank && !p.blank ? (
              <Note>No verified original is linked.</Note>
            ) : nuc && p.blank ? (
              <UndergraduatePreview {...properties} blank={blank} />
            ) : blank ? (
              <Questionnaire p={p} s={s} />
            ) : linked && p.prepared && actual ? (
              <Pdf proof={p.prepared.proof} page={actual} caption={p.prepared.name} />
            ) : (
              <SectionDraft {...properties} />
            )}
          </div>
          <div className="fx-caption">
            <span className="qa-micro">
              {s.clause} · {linked ? 'PDF p. ' + actual : 'p. ' + s.page}
            </span>
            {p.prepared && !nuc && actual && !blank ? (
              <Btn className="qa-lean" onClick={() => show(!prepared)}>
                {prepared ? 'View answers' : 'Prepared PDF'}
              </Btn>
            ) : (
              <Btn className="qa-lean" aria-pressed={full} onClick={() => entire(!full)}>
                {full ? (
                  <>
                    <Crop />
                    Fit section
                  </>
                ) : (
                  <>
                    <FileText />
                    Full page
                  </>
                )}
              </Btn>
            )}
          </div>
          {!blank &&
            nuc &&
            !p.prepared &&
            fields.some((f) => f.grid || f.continuation || f.kind === 'narrative') && (
              <span className="qa-micro">
                Review full values and additional rows in the answer panel. The prepared PDF
                includes continuation sheets.
              </span>
            )}
          {p.prepared && (
            <Btn className="qa-lean" to={here + '/pdf'}>
              Review every page of the prepared copy
            </Btn>
          )}
        </section>
        <aside hidden={wide} className="fx-rail" aria-label="Answer review">
          <div className="fx-rail-title">
            <h2>{blank ? 'Available evidence' : 'Filled from evidence'}</h2>
            <span className="qa-micro">{fields.length}</span>
          </div>
          {!state.data ? (
            <Loading state={state} label="Checking answer sources…" />
          ) : (
            <div className="fx-records">
              {fields.map((f) => {
                const open = f.id === focus
                return (
                  <section
                    key={s.id + '/' + f.id}
                    className={'fx-record' + (open ? ' fx-open' : '')}
                    id={'review-' + f.id}
                  >
                    <Btn className="fx-field" aria-expanded={open} onClick={() => toggle(f.id)}>
                      <span className="qa-name">
                        <span className="fx-field-name">{f.title}</span>
                        <span className="fx-field-value">{summary(f)}</span>
                      </span>
                      {open ? <ChevronUp /> : <ChevronDown />}
                    </Btn>
                    {open && (
                      <AnswerPanel p={p} t={t} reload={reload} f={f} entry={entries[f.id]} />
                    )}
                  </section>
                )
              })}
              {!fields.length && (
                <Note>No responses apply here. Review the choices in the earlier sections.</Note>
              )}
            </div>
          )}
          {s.id === 'n59' && (
            <Note icon={PenLine}>The officer signs the final form outside Kyoo.</Note>
          )}
        </aside>
      </div>
      <footer className="fx-bottom">
        <span className="qa-micro">
          {t.code} · {p.review.edition}
        </span>
        <span className="qa-micro">{p.state}</span>
      </footer>
    </main>
  )
}
