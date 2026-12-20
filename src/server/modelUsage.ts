import { randomUUID } from 'node:crypto'
import { dailyModelLimit } from '../shared/access'
import { Problem } from '../shared/errors'
import { digest, type Journal } from './journal'

// Reserve once per actor and operation before doing billable work. A lost
// response must never turn a replay of the same request into another charge.
export async function reserveModelCall(
  store: Journal,
  operation: string,
  kind: string,
  model: string,
  now = Date.now(),
) {
  const day = new Date(now).toISOString().slice(0, 10)
  const budget = await store.get('model-usage', day)
  if ((budget?.version ?? 0) >= dailyModelLimit) return false
  try {
    // Different attempts must not be treated as successful identical writes.
    const attempt = randomUUID()
    await store.together([
      {
        kind: 'model-call',
        id: digest([store.actor, operation]),
        expected: 0,
        action: 'Claimed model request',
        op: operation,
        data: { day, attempt },
      },
      {
        kind: 'model-usage',
        id: day,
        expected: budget?.version ?? 0,
        action: 'Reserved model call',
        op: operation,
        data: { kind, model, attempt },
      },
    ])
    return true
  } catch (e) {
    if (e instanceof Problem && e.code === 'changed') return false
    throw e
  }
}
