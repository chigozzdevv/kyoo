// Keep paths, file names, search terms and account identifiers out of Forge logs.
export function wikiStep(value: string) {
  const path = value.split('?')[0]
  if (path.endsWith('/permissions')) return 'permissions'
  if (path.endsWith('/restriction-state')) return 'restrictions'
  if (path.includes('/child/attachment')) return 'save-file'
  if (path.endsWith('/attachments')) return 'list-files'
  if (path.includes('/attachments/')) return 'file'
  if (path.endsWith('/pages')) return 'pages'
  if (path.includes('/pages/')) return 'page'
  if (path.includes('/spaces/')) return 'space'
  return 'other'
}

export function readDelay(value: string | null, attempt: number, now = Date.now()) {
  const backoff = 400 * 2 ** attempt
  if (!value) return backoff
  const delay = /^\d+(\.\d+)?$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now
  return Number.isNaN(delay) ? backoff : Math.max(delay, backoff)
}
