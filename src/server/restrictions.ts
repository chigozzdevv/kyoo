import { ensure } from '../shared/errors'
export type Principal = { principalType: string; principalId: string }
export type Bounds = {
  state: string
  results: { operation: string; principal: Principal }[]
  next?: string
}
export function restrictedPage(
  { state, results, next }: Bounds,
  allowed: string[],
  actor: string,
  write = false,
) {
  const users = results?.map((p) => p.principal?.principalId)
  ensure(
    state === 'VIEW_RESTRICTED' &&
      !next &&
      results?.length &&
      results.every(
        (p) =>
          p.principal?.principalType === 'user' &&
          allowed.includes(p.principal.principalId) &&
          ['read', 'update'].includes(p.operation),
      ) &&
      results.some(
        (p) => p.principal.principalId === actor && (!write || p.operation === 'update'),
      ),
    'Set page viewing to Restricted in Confluence. Limit access to named authorised people, remove groups and give yourself editing access.',
    'access',
  )
  return users
}
