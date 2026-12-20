import api, { route } from '@forge/api'
import type { Settings } from '../shared/access'
import { Problem } from '../shared/errors'
import type { Ref } from '../shared/source'
import { response } from './http'

export type Probe = { state: 'checked'; version: number } | { state: 'skipped' | 'failed' }
// Background functions have no reviewer. Check version metadata as the app, never
// fetch bodies, download an attachment or reuse a user's previous authorisation.
export async function probe(cfg: Settings, ref: Ref): Promise<Probe> {
  try {
    if (ref.kind === 'jira') {
      if (ref.space !== cfg.project) return { state: 'skipped' }
      const result = await response(
        () => api.asApp().requestJira(route`/rest/api/3/issue/${ref.id}?fields=updated,project`),
        'Jira',
      )
      const current = (await result.json()) as {
        id: string
        fields?: { updated?: string; project?: { key?: string } }
      }
      const version = Date.parse(current.fields?.updated ?? '')
      if (current.id !== ref.id || current.fields?.project?.key !== cfg.project)
        return { state: 'skipped' }
      return Number.isSafeInteger(version) ? { state: 'checked', version } : { state: 'failed' }
    }
    if (!cfg.spaces.includes(ref.space) && cfg.responseSpace !== ref.space)
      return { state: 'skipped' }
    const path =
      ref.kind === 'page'
        ? route`/wiki/api/v2/pages/${ref.id}`
        : route`/wiki/api/v2/attachments/${ref.id}`
    const responseData = await response(() => api.asApp().requestConfluence(path), 'Confluence')
    const current = (await responseData.json()) as {
      id: string
      version?: { number: number }
      status: string
      spaceId?: string
      pageId?: string
    }
    if (
      current.id !== ref.id ||
      current.status !== 'current' ||
      (ref.kind === 'page' ? current.spaceId !== ref.space : current.pageId !== ref.page)
    )
      return { state: 'skipped' }
    const version = current.version?.number
    return version && Number.isSafeInteger(version) && version > 0
      ? { state: 'checked', version }
      : { state: 'failed' }
  } catch (e) {
    return { state: e instanceof Problem && e.code === 'access' ? 'skipped' : 'failed' }
  }
}
