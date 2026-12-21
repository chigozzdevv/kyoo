export class Problem extends Error {
  constructor(
    message: string,
    readonly code:
      | 'invalid'
      | 'access'
      | 'changed'
      | 'retry'
      | 'unavailable'
      | 'unknown' = 'invalid',
    readonly retryAfterMs?: number,
  ) {
    super(message)
  }
}
export function ensure(test: unknown, message: string, code?: Problem['code']): asserts test {
  if (!test) throw new Problem(message, code)
}
export function permit(test: unknown): asserts test {
  ensure(
    test,
    'Access is unavailable. Check your Kyoo role and permissions on the source, then try again.',
    'access',
  )
}
export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; code: Problem['code']; retryAfterMs?: number }
export const changed =
  'This record changed. Refresh it and review the new version before continuing.'
