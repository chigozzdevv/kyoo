import type { Settings } from '../shared/access'
import type { Ref } from '../shared/source'
import { digest } from './journal'

type ObjectId = { id?: unknown }
export type ChangeEvent = {
  eventType?: string
  eventCreatedDate?: string
  timestamp?: number
  content?: ObjectId & { space?: ObjectId; version?: { number?: number } }
  attachment?: ObjectId & { space?: ObjectId; version?: { number?: number }; container?: ObjectId }
  issue?: ObjectId & { fields?: { project?: { key?: string }; updated?: string } }
  changelog?: ObjectId
}

export type SourceSignal = {
  key: string
  topic: Ref['kind']
  reason: 'content' | 'location' | 'access' | 'removed' | 'returned'
  at: number
  version?: number
}
export function topicKey(tenant: string, kind: Ref['kind'], id: unknown) {
  const n = String(id ?? '').replace(kind === 'file' ? /^att/ : /^$/, '')
  if (!/^[1-9]\d{0,31}$/.test(n)) return
  return digest([tenant, kind, n])
}
export function relatedKeys(tenant: string, ref: Ref) {
  return [
    topicKey(tenant, ref.kind, ref.id),
    ref.kind === 'file' ? topicKey(tenant, 'page', ref.page) : undefined,
  ].filter((x): x is string => !!x)
}
// Never pass event payloads, actors, filenames or page bodies to a queue or log.
export function sourceSignal(
  tenant: string,
  event: ChangeEvent,
  cfg: Pick<Settings, 'project' | 'spaces' | 'responseSpace'>,
  now = Date.now(),
): SourceSignal | undefined {
  const [avi, product, change, entity] = String(event.eventType || '').split(':')
  if (avi !== 'avi' || !['confluence', 'jira'].includes(product)) return
  const jira = product === 'jira'
  if (jira ? entity !== 'issue' : !['attachment', 'page'].includes(entity)) return
  if (
    ![
      'updated',
      'deleted',
      'trashed',
      'archived',
      'restored',
      'unarchived',
      'moved',
      'permissions_updated',
    ].includes(change)
  )
    return
  const topic = jira ? 'jira' : entity === 'attachment' ? 'file' : 'page'
  const source = entity === 'attachment' ? event.attachment : event.content
  const key = topicKey(tenant, topic, jira ? event.issue?.id : source?.id)
  if (!key) return
  const project = event.issue?.fields?.project?.key
  if (jira && project && project !== cfg.project) return
  const space = source?.space?.id
  if (
    !jira &&
    space &&
    change !== 'moved' &&
    ![...cfg.spaces, cfg.responseSpace].includes(String(space))
  )
    return
  const stamp = Date.parse(event.eventCreatedDate || '') || Number(event.timestamp) || now
  const at = Number.isSafeInteger(stamp) && stamp > 0 && stamp <= now + 60000 ? stamp : now
  const version = jira ? Date.parse(event.issue?.fields?.updated || '') : source?.version?.number
  return {
    key,
    topic,
    at,
    version: version && Number.isSafeInteger(version) && version > 0 ? version : undefined,
    reason:
      change === 'permissions_updated'
        ? 'access'
        : change === 'moved'
          ? 'location'
          : ['trashed', 'deleted', 'archived'].includes(change)
            ? 'removed'
            : ['restored', 'unarchived'].includes(change)
              ? 'returned'
              : 'content',
  }
}

export function affected(tenant: string, refs: Ref[], signal: SourceSignal) {
  return refs.some((ref) => {
    if (!relatedKeys(tenant, ref).includes(signal.key)) return false
    if (signal.reason !== 'content') return true
    // Ordinary edits to a parent page do not change an attachment revision.
    return ref.kind === signal.topic && (!signal.version || signal.version > ref.version)
  })
}
