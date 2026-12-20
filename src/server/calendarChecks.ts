import { dateOptions } from '../forms/citations'
import type { Assessment } from '../shared/review'
import type { Rule } from '../shared/standards'

export const calendarTitle = /\b(?:academic|institutional|school|university|teaching)\s+calendar\b/i
const approval = /\b(?:approved|ratified|adopted)\b/i
const pending =
  /\b(?:draft|provisional|unapproved|proposed|awaiting|pending|subject to approval|(?:yet to|will|must|should|to)\s+be\s+(?:approved|adopted|ratified)|revoked|withdrawn|superseded|rescinded|rejected|not\s+(?:\w+\s+){0,3}(?:approved|ratified|adopted)|no\s+approval|approval\s*(?:[:=-]\s*)?(?:no|not|denied|withheld)|(?:approved|ratified|adopted)\s*[:=-]\s*no)\b/i
const period = /\b(?:semester|term|resumption|session starts|teaching|lectures?|classes)\b/i
const month =
  /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may(?=\s+\d|[.,;]|$)|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i

export function checkCalendar(
  rule: Rule,
  parts: string[],
  session: string,
  location: string,
  several: boolean,
): Assessment {
  const points = ['Academic session · ' + session]
  const ask = (reason: string): Assessment => ({ result: 'question', reason, points, location })
  if (several)
    return ask(
      'This record names several sessions. Identify the dates and approval for this session.',
    )
  const text = parts.join('\n').replace(/n['’]t\b/gi, ' not')
  if (!calendarTitle.test(text))
    return ask('Confirm that the source is the official university calendar.')
  if (!approval.test(text) || pending.test(text))
    return ask(
      'Approval is missing or in doubt. Check the current calendar against its approval record.',
    )
  const approved = parts.findIndex((p) => approval.test(p))
  points.push('Approval wording · Part ' + (approved + 1))

  // A session heading or the date of a senate meeting is not a teaching period.
  const rows = parts.flatMap((part, i) =>
    part
      .split(/[\r\n;]+|\.\s+/)
      .map((line) => {
        const start = line.search(period)
        // PDF extraction can collapse the heading, approval and timetable into a single line.
        return start > 0 && /\b(?:approved|ratified|adopted|approval)\b/i.test(line.slice(0, start))
          ? line.slice(start)
          : line
      })
      .filter(
        (line) =>
          period.test(line) &&
          !/\b(?:approval|approved|ratified|adopted|pending|tbd|tba|unconfirmed)\b/i.test(line),
      )
      .map((line) => ({ line, part: i + 1 })),
  )
  const startYear = session.match(/\d{4}/)?.[0]
  const terms = rows.filter(({ line }) => month.test(line) || dateOptions(line).length)
  if (!terms.length)
    return ask('Teaching dates are unclear. Check when the semester or term takes place.')
  if (
    startYear &&
    terms.some(({ line }) =>
      line
        .match(/\b(?:19|20)\d{2}\b/g)
        ?.some((y) => y !== startYear && Number(y) !== Number(startYear) + 1),
    )
  )
    return ask(
      'The teaching dates may fall outside the named session. Confirm the applicable period.',
    )
  const exact = /\b(?:exact|specific|teaching|semester|term|start|end|resumption)\s+dates?\b/i.test(
    [rule.title, rule.definition, rule.proof, ...rule.checks].join(' '),
  )
  const days = new Set(
    terms.flatMap(({ line }) =>
      dateOptions(line.replace(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{4}\b/g, '')),
    ),
  )
  if (exact && days.size < 2)
    return ask('Verify the exact start and end dates. Cite the dated schedule for this session.')
  points.push((days.size ? 'Teaching dates' : 'Teaching months') + ' · Part ' + terms[0].part)
  return {
    result: 'match',
    reason: 'The calendar names this session and includes approval wording and teaching periods.',
    points,
    location,
  }
}
