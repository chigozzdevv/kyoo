import { addDays, caseMilestones } from '../shared/follow'
import { isActive, type Review, requestPath, reviewPath } from '../shared/review'
import type { Packet } from '../shared/submission'
import { submissionEvents } from './deadlines'
import { digest } from './journal'

export type Reminder = {
  signal?: import('./sourceEvents').SourceSignal
  type: 'action' | 'received' | 'reminder' | 'due' | 'overdue' | 'change' | 'standard'
  review: string
  work?: string
  due?: string
  route: string
  token: string
}
export function urgency(
  day: string,
  due?: string,
  reminders: number[] = [],
): { type: Reminder['type']; offset: number } | undefined {
  if (!due) return
  if (due <= day) return { type: due === day ? 'due' : 'overdue', offset: 0 }
  const reached = reminders.filter((n) => day >= addDays(due, -n))
  if (reached.length) return { type: 'reminder', offset: Math.min(...reached) }
}
export function remindersFor(id: string, r: Review, packet: Packet | undefined, day: string) {
  const items: { actor: string; notice: Reminder }[] = []
  if (r.replacedBy) return items
  const add = (
    actor: string,
    route: string,
    key: unknown,
    type: Reminder['type'],
    work?: string,
    due?: string,
  ) => {
    items.push({
      actor,
      notice: { review: id, route, type, work, due, token: digest([id, key, type, work]) },
    })
  }
  const deadline = (
    actor: string,
    route: string,
    key: unknown,
    due?: string,
    offsets?: number[],
    work?: string,
  ) => {
    const status = urgency(day, due, offsets)
    if (status) add(actor, route, [key, due, status.offset], status.type, work, due)
    return !!status
  }
  for (const w of r.work) {
    if (!isActive(w)) continue
    const route = requestPath(id, w.id)
    const round = w.rounds.at(-1)
    if (w.phase !== 'open' || !w.jira || w.conflict) {
      add(w.by, route, ['sync', w.id, w.phase, w.conflict ? true : false], 'action', w.id)
      continue
    }
    const unread = w.rounds.filter((x) => !x.review)
    if (unread.length) add(w.by, route, ['received', unread.map((x) => x.at)], 'received', w.id)
    const unanswered = w.items.some((item) => {
      const last = w.rounds.findLast((x) => x.item === item)
      return !last || last.review?.decision === 'returned'
    })
    if (unanswered) {
      if (!deadline(w.assigned, route, 'assignment', w.due, [], w.id))
        add(
          w.assigned,
          route,
          ['supply', w.assigned, round?.review?.at ?? w.created],
          'action',
          w.id,
          w.due,
        )
      if (w.due < day) deadline(w.by, route, 'escalation', w.due, [], w.id)
    }
  }
  if (!r.filed) {
    const route = reviewPath(id)
    deadline(r.owner, route, 'review', r.plan.target)
    deadline(r.owner, route, 'visit', r.plan.visit)
    for (const m of r.plan.milestones) deadline(r.owner, route, ['milestone', m.name], m.due)
  }
  if (packet) {
    const dates = caseMilestones(r)
    for (const item of submissionEvents(id, r, packet, day)) {
      const event = dates.find((d) => item.id === id + '/' + d.id)
      const owner = item.owner ?? r.owner
      if (!deadline(owner, item.to, item.id, item.due, event?.reminders) && item.focus)
        add(owner, item.to, [item.id, item.action, item.due], 'action', undefined, item.due)
    }
  }
  return items
}
