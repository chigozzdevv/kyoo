import { numeric } from './access'
import { ensure } from './errors'
export const isPageCandidate = (input: string) => /^(?:\d+$|https?:)/i.test(input.trim())
export function pageIdentity(input: string, origin: string) {
  const value = input.trim()
  if (numeric.safeParse(value).success) return value
  const help = 'Open the published page and paste its Confluence address or numerical page ID.'
  ensure(URL.canParse(value), help)
  const url = new URL(value)
  ensure(
    url.origin === origin && !url.username && !url.password,
    'Use a Confluence page on this site.',
  )
  const path = url.pathname
  const id =
    path.match(/^\/wiki\/(?:spaces\/[^/]+\/)?(?:pages|attachments)\/([1-9]\d*)(?:\/|$)/)?.[1] ??
    (/^\/wiki\/pages\/(?:viewpage|viewpageattachments)\.action$/.test(path)
      ? url.searchParams.get('pageId')
      : undefined)
  ensure(id && numeric.safeParse(id).success, help)
  return id
}
