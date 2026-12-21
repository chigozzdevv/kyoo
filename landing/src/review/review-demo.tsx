import { ArrowLeft, ChevronRight, FileStack, History, Send } from 'lucide-react'
import { useState } from 'react'
import { ExamSummary } from '../../../src/ui/evidenceTables'
import { paper } from '../../../src/ui/illustration'
import { unit } from '../../../src/ui/unit'
import { PaperPreview } from './paper-preview'
import {
  type ExamPaper,
  expected,
  papers,
  papersPerTerm,
  period,
  semester,
  semesters,
  session,
  sessions,
} from './papers'

function RequestPreview() {
  const [chosen, choose] = useState(papers)
  return (
    <div id="review-request" className="qa-stack">
      <div>
        <h3 className="review-title">Request exam papers</h3>
        <p className="qa-hint">Banking and Finance · {period}</p>
      </div>
      <fieldset className="qa-table qa-ruleline" aria-label="Papers to request">
        {papers.map((item) => (
          <label key={item.code} className="qa-cardrow">
            <input
              type="checkbox"
              checked={chosen.includes(item)}
              onChange={(event) =>
                choose(event.target.checked ? [...chosen, item] : chosen.filter((i) => i !== item))
              }
            />
            <span className="qa-name">
              <span className="qa-em">
                {item.code} · {item.name}
              </span>
              <span className="qa-micro">{item.issue}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="qa-preview">
        <span className="qa-micro">Send to</span>
        <strong>Exams officer</strong>
        <span role="status">{unit(chosen.length, 'paper')} selected</span>
      </div>
      <p className="qa-hint">Preview only. No Jira request will be sent.</p>
    </div>
  )
}

type View = 'request' | ExamPaper

export function ReviewDemo() {
  const [view, setView] = useState<View | null>(null)

  function open(next: View | null) {
    const target = next ? 'review-back' : view === 'request' ? 'review-ask' : view?.code
    setView(next)
    if (target) requestAnimationFrame(() => document.getElementById(target)?.focus())
  }

  if (view)
    return (
      <div className="review-screen">
        <button id="review-back" className="qa-back" type="button" onClick={() => open(null)}>
          <ArrowLeft aria-hidden="true" />
          Final-year exam papers
        </button>
        {view === 'request' ? <RequestPreview /> : <PaperPreview paper={view} />}
      </div>
    )

  return (
    <div className="review-screen">
      <h3 className="review-title">Final-year exam papers</h3>
      <ExamSummary
        heading="h4"
        sessions={sessions}
        terms={semesters}
        total={expected}
        matched={expected - papers.length}
        renderTerm={(year, term) => {
          const issues = year === session && term === semester
          return issues ? (
            <span className="qa-status qa-issue">
              <FileStack aria-hidden="true" />
              {unit(papers.length, 'issue')}
            </span>
          ) : (
            <span className="qa-status qa-pend">
              <History aria-hidden="true" />
              {unit(papersPerTerm, 'match', 'matches')}
            </span>
          )
        }}
      />
      <section className="qa-block qa-findings">
        <h4>{period}</h4>
        <div className="qa-table qa-ruleline">
          {papers.map((item) => (
            <button
              type="button"
              key={item.code}
              id={item.code}
              className="qa-courserow"
              onClick={() => open(item)}
            >
              <span className="qa-course">
                {paper}
                <span className="qa-name">
                  <span className="qa-em">{item.name}</span>
                  <span className="qa-micro">{item.code}</span>
                </span>
              </span>
              <span className="qa-status qa-issue">{item.issue}</span>
              <ChevronRight aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>
      <div className="qa-footer">
        <span className="qa-hint">Exams officer</span>
        <button
          type="button"
          className="qa-b qa-action"
          id="review-ask"
          onClick={() => open('request')}
        >
          Request {unit(papers.length, 'paper')} <Send aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
