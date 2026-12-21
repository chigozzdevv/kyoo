import api, { type APIResponse, type RequestInit, type Route } from '@forge/api'
import { Problem } from '../shared/errors'
import { readDelay, wikiStep } from './recovery'
export async function response(
  send: () => Promise<APIResponse>,
  service: string,
  read = true,
  step = 'request',
) {
  for (let n = 0; n < 3; n++) {
    let r: APIResponse
    try {
      r = await send()
    } catch {
      if (read && n < 2) {
        await new Promise((resolve) => setTimeout(resolve, 300 * 2 ** n))
        continue
      }
      throw new Problem(
        read
          ? `Could not connect to ${service}. Check the connection and retry.`
          : `${service} did not confirm the write. Check its status before retrying.`,
        read ? 'retry' : 'unknown',
      )
    }
    if (r.ok) return r
    if (r.status === 401) throw new Problem(`Reconnect ${service} and grant Kyoo access.`, 'access')
    if (r.status === 403 || r.status === 404)
      throw new Problem(
        `${service} access is unavailable. Ask the administrator to check your permissions or choose another source.`,
        'access',
      )
    if (r.status === 409)
      throw new Problem(`${service} changed. Refresh and review this item again.`, 'changed')
    if (r.status === 429 || r.status >= 500) {
      const wait = readDelay(r.headers.get('Retry-After'), n)
      console.warn('Upstream unavailable', service, step, read ? 'read' : 'write', r.status, n + 1)
      if (read && n < 2 && wait <= 3000) {
        await new Promise((resolve) => setTimeout(resolve, wait))
        continue
      }
      throw new Problem(
        read
          ? wait > 3000 && Number.isFinite(wait)
            ? `${service} is busy. Retry in ${Math.ceil(wait / 1000)} seconds.`
            : `${service} is busy. Please retry shortly.`
          : `Check ${service} before retrying. The write could not be confirmed.`,
        read ? 'retry' : 'unknown',
        read && r.status === 429 && Number.isFinite(wait) ? Math.ceil(wait) : undefined,
      )
    }
    throw new Problem(
      `${service} rejected this request (${r.status}). Check the selected source and its configuration.`,
    )
  }
  throw new Problem('Please retry the connection.', 'retry')
}
export async function jira<T>(
  path: Route,
  init?: RequestInit,
  read = !init?.method || init.method === 'GET',
) {
  const r = await response(() => api.asUser().requestJira(path, init), 'Jira', read)
  return r.status === 204 ? (undefined as T) : ((await r.json()) as T)
}
export async function wiki<T>(path: Route, init?: RequestInit) {
  const r = await response(
    () => api.asUser().requestConfluence(path, init),
    'Confluence',
    !init?.method || init.method === 'GET',
    wikiStep(path.value),
  )
  return r.status === 204 ? (undefined as T) : ((await r.json()) as T)
}
export const json = (payload: unknown, method = 'POST'): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
})
export async function mapLimit<T, R>(
  items: T[],
  fn: (item: T, i: number) => Promise<R>,
  count = 4,
) {
  const result: R[] = []
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      result[i] = await fn(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(count, items.length) }, worker))
  return result
}
