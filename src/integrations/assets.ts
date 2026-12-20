import { route } from '@forge/api'
import type { Active } from '../server/context'
import { digest } from '../server/journal'
import { ensure, permit } from '../shared/errors'
import { jira } from './http'

type AssetItem = {
  id: string
  label: string
  objectKey: string
  workspaceId: string
  updated?: string
  objectType: { id: string; name: string; objectSchemaId?: string }
  attributes?: {
    objectTypeAttributeId: string
    objectAttributeValues?: {
      displayValue?: string
      value?: string
      referencedObject?: { id: string; label: string }
      user?: { accountId: string }
    }[]
  }[]
}
export async function readAsset(c: Active, id: string) {
  const workspace = c.cfg.assets
  ensure(workspace, 'Connect an Assets workspace in university settings first.')
  const item = await jira<AssetItem>(route`/jsm/assets/workspace/${workspace}/v1/object/${id}`)
  permit(item.workspaceId === workspace && String(item.id) === id)
  const names = await jira<{ id: string; name: string }[]>(
    route`/jsm/assets/workspace/${workspace}/v1/objecttype/${item.objectType.id}/attributes`,
  )
  const attributes = (item.attributes || []).flatMap((a) => {
    const name = names.find((n) => String(n.id) === String(a.objectTypeAttributeId))?.name
    if (
      !name ||
      !/^(?:programme|program|campus|site|code|key|name|course|department|unit|award|degree|level|faculty|facility|facilities|coordinator|head|hod|exams officer|examinations officer|owner|aliases|alias|discipline|disciplines|has graduates|graduated)(?:s| id| code| name| title| level| of department)?$/i.test(
        name,
      )
    )
      return []
    const values = (a.objectAttributeValues || []).flatMap((v) => {
      const value = v.user?.accountId || v.referencedObject?.label || v.displayValue || v.value
      if (typeof value !== 'string' || value.length > 200 || value.includes('@')) return []
      return [{ value, ref: v.referencedObject?.id ? String(v.referencedObject.id) : undefined }]
    })
    return [{ name, values }]
  })
  const info = {
    id,
    label: item.label,
    key: item.objectKey,
    type: item.objectType.name,
    updated: item.updated,
    attributes,
  }
  return { ...info, stamp: digest([workspace, info]) }
}
