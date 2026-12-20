import type { Role } from '../shared/access'
import { ensure, permit } from '../shared/errors'
export type Authority = { actor: string; roles: Role[] }
export function allow(user: Authority, ...roles: Role[]) {
  permit(user.actor && roles.some((role) => user.roles.includes(role)))
}
export function assigned(user: Authority, owner: string) {
  allow(user, 'contributor')
  permit(user.actor === owner)
}
export function mayDecide(user: Authority, separate: boolean, suppliedBy?: string) {
  allow(user, 'reviewer')
  ensure(
    !separate || suppliedBy !== user.actor,
    'Ask a different academic reviewer to check evidence you supplied.',
    'access',
  )
}
export function mayShowPanel(
  user: Authority,
  guests: string[],
  start: number,
  end: number,
  at = Date.now(),
) {
  allow(user, 'panel')
  permit(guests.includes(user.actor) && start <= at && at < end)
}
