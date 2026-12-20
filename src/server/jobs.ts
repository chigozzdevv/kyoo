import { type AsyncEvent, InvocationError, InvocationErrorCode, Queue } from '@forge/events'
import { probe } from '../integrations/monitor'
import type { Settings } from '../shared/access'
import { builtins } from './catalogue'
import { Checks, dayMs } from './checkStore'
import { db, ready, run } from './database'
import { digest, type Journal } from './journal'
import { type ChangeEvent, sourceSignal } from './sourceEvents'
import { firstPage, logRun, nextPage, type RunMode, type Sweep } from './watch'

const queue = new Queue<Sweep>({ key: 'kyoo-review-events' })
const push = async (page: Sweep, delayInSeconds = 0) =>
  queue.push({ body: page, delayInSeconds, concurrency: { key: 'review-checks', limit: 1 } })
async function options(store: Journal) {
  return ready(() => store.get<Settings>('settings', 'installation'))
}
export async function startSweep(store: Journal, mode: RunMode, op: string, delay = 0) {
  const checks = new Checks(store.tenant, run)
  const id = digest([store.tenant, mode, op])
  const page = firstPage(mode, id)
  if (!(await ready(() => logRun(checks, page, 'Queued')))) return { queued: false }
  try {
    await push(page, delay)
    return { queued: true }
  } catch {
    await logRun(checks, page, 'Failed')
    return { queued: false }
  }
}
export async function scheduledChecks() {
  const store = db('system')
  const hour = Math.floor(Date.now() / 3600000)
  await startSweep(store, 'Scheduled', String(hour))
}

export async function sourceChanged(event: ChangeEvent) {
  const store = db('system')
  const cfg = await options(store)
  if (!cfg) return
  const signal = sourceSignal(store.tenant, event, cfg.data)
  if (!signal) return
  const checks = new Checks(store.tenant, run)
  const key = [signal.reason, signal.version, signal.at]
  const saved = await ready(() =>
    checks.save('signal', key, signal.key, signal, Date.now(), 7 * dayMs),
  )
  if (saved) {
    // Coalesce related edits. Queue only opaque run identifiers and counters.
    const window = 120000
    const now = Date.now()
    await startSweep(
      store,
      'Event',
      String(Math.floor(now / window)),
      Math.ceil((window - (now % window)) / 1000) + 2,
    )
  }
}

export async function checkPage({ body: page, retryContext }: AsyncEvent<Sweep>) {
  const store = db('system')
  const checks = new Checks(store.tenant, run)
  const key = [page.id, page.after, page.offset]
  const attempt = retryContext?.retryCount ?? 0
  try {
    if (await checks.exists('page', key, page.mode)) return
    const cfg = (await options(store))?.data
    if (!cfg) {
      await logRun(checks, page, 'Skipped', attempt)
      return
    }
    const result = await nextPage({ store, checks, cfg, editions: builtins, inspect: probe }, page)
    if (result.done) {
      const end = result.page
      await logRun(checks, end, end.failed || end.skipped ? 'Partial' : 'Complete', attempt)
    } else {
      if (!page.offset) await logRun(checks, result.page, 'Checking', attempt)
      await push(result.page)
    }
    await checks.save('page', key, page.mode, { done: true }, Date.now(), 2 * dayMs)
  } catch {
    const retry = attempt < 3
    await logRun(checks, page, retry ? 'Retrying' : 'Failed', attempt).catch(() => undefined)
    if (retry)
      return new InvocationError({
        retryAfter: Math.min(120, 5 * 3 ** attempt),
        retryReason: InvocationErrorCode.FUNCTION_RETRY_REQUEST,
      })
  }
}
