import { randomUUID } from 'node:crypto'
import { ensure, Problem } from '../shared/errors'
import { digest, type Journal } from './journal'

type Attempt<T> = {
  fingerprint: string
  phase: 'started' | 'unknown' | 'rejected' | 'cancelled' | 'confirmed'
  value?: T
}
export type Plan<T> = {
  key: string
  input: unknown
  lookup: (token: string) => Promise<T | undefined>
  // Only reads may run here. A failed preflight cannot have sent a write.
  preflight?: () => Promise<void>
  create: (token: string) => Promise<T>
  // Only for the Confluence create-only POST with a unique, deterministic
  // filename. Never enable for updates, Jira, email, or other side effects.
  createOnlyAttachment?: boolean
}
// A missing search result after a timeout is not proof that an external write failed.
// An uncertain operation can only be reconciled, never blindly sent a second time.
export async function once<T>(store: Journal, plan: Plan<T>): Promise<T> {
  const id = digest([store.tenant, plan.key])
  const token = 'kyoo-' + id.slice(0, 32)
  const fingerprint = digest(plan.input)
  let saved = await store.get<Attempt<T>>('operation', id)
  if (saved) {
    ensure(
      saved.data.fingerprint === fingerprint,
      'This operation already exists with different details. Check it before making changes.',
      'changed',
    )
    ensure(
      saved.data.phase !== 'cancelled',
      'This action has been cancelled. Refresh the request.',
      'changed',
    )
    if (saved.data.phase === 'confirmed') return saved.data.value as T
  }
  const found = await plan.lookup(token)
  if (found !== undefined) {
    await store.append('operation', id, saved?.version ?? 0, 'Reconciled', token, {
      fingerprint,
      phase: 'confirmed',
      value: found,
    })
    return found
  }
  if (saved && saved.data.phase !== 'rejected') {
    if (plan.createOnlyAttachment && plan.key.startsWith('file:')) {
      // The original resolver must have stopped. A late insert conflicts on
      // the same parent and filename, so it cannot append another version.
      ensure(
        Date.now() - saved.at >= 90000,
        'Confluence is confirming this upload. Retry in 90 seconds to check the same file.',
        'retry',
      )
    } else {
      throw new Problem(
        'This action is waiting for confirmation. Check the connected app, then refresh to reconcile it. Kyoo will not send it twice.',
        'unknown',
      )
    }
  }
  const op = randomUUID()
  saved = await store.append<Attempt<T>>('operation', id, saved?.version ?? 0, 'Started', op, {
    fingerprint,
    phase: 'started',
  })
  let value: T
  let dispatched = false
  try {
    await plan.preflight?.()
    dispatched = true
    value = await plan.create(token)
  } catch (e) {
    const rejected =
      !dispatched || (e instanceof Problem && ['invalid', 'access', 'changed'].includes(e.code))
    await store.append('operation', id, saved.version, 'Check external result', op, {
      fingerprint,
      phase: rejected ? 'rejected' : 'unknown',
    })
    throw e
  }
  await store.append('operation', id, saved.version, 'Confirmed', op, {
    fingerprint,
    phase: 'confirmed',
    value,
  })
  return value
}

export async function abandon(store: Journal, key: string) {
  const id = digest([store.tenant, key])
  const task = await store.get<Attempt<unknown>>('operation', id)
  if (task?.data.phase === 'cancelled') return
  ensure(
    !task || task.data.phase === 'rejected',
    'Jira may already have created this request. Check Jira before withdrawing it.',
    'unknown',
  )
  await store.append('operation', id, task?.version || 0, 'Cancelled', id, {
    fingerprint: task?.data.fingerprint || '',
    phase: 'cancelled',
  })
}
