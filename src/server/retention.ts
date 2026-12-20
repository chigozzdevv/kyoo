import { ensure } from '../shared/errors'
import { missingReports, openFindings, type RetentionReview } from '../shared/follow'
import { isActive, type Review } from '../shared/review'
import type { Authority } from './authority'

export const recordsOfficer = (c: Authority, officer?: string) =>
  c.roles.includes('lead') || (c.roles.includes('officer') && c.actor === officer)

// A policy anniversary prompts a records review. It never authorises erasure of
// a source or an audit entry, including records used by a subsequent review.
export function retentionReview(
  r: Pick<Review, 'follow' | 'work'>,
  currentYears: number,
  day: string,
): RetentionReview | undefined {
  const f = r.follow
  if (!f?.outcome) return
  const result = f.outcome
  const years = Math.max(currentYears, result.retentionYears ?? currentYears)
  const when = new Date(result.date + 'T00:00:00Z')
  // Leap day rolls to March 1 when the anniversary year has no February 29.
  when.setUTCFullYear(when.getUTCFullYear() + years)
  const due = when.toISOString().slice(0, 10)
  const held = Boolean(
    f.visits.some((v) => !v.finished) ||
      missingReports(f) ||
      openFindings(f).length ||
      result.conditions.some((c) => !c.met) ||
      (result.report && !result.report.filed) ||
      r.work.some(isActive),
  )
  const reviewed = f.checks.findLast((c) => c.retentionChecked && c.date >= due)?.date
  return { years, due, held, reviewed, ready: !held && !reviewed && day >= due }
}
export function confirmRetention(r: Pick<Review, 'follow' | 'work'>, years: number, day: string) {
  const state = retentionReview(r, years, day)
  ensure(
    state && day >= state.due,
    'The minimum retention period has not elapsed on the selected date.',
  )
  ensure(!state.held, 'Close the outstanding obligations before completing the records review.')
  ensure(!state.reviewed, 'A records review has already been recorded for this period.')
}
