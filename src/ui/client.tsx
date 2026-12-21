import { invoke, router, view } from '@forge/bridge'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { Methods } from '../index'
import { transferDelay } from '../integrations/recovery'
import type { Auth } from '../shared/access'
import { Problem } from '../shared/errors'
export type Input<K extends keyof Methods> = Parameters<Methods[K]>[0]['payload']
type Result<K extends keyof Methods> = Awaited<ReturnType<Methods[K]>>
export type Output<K extends keyof Methods> = Extract<Result<K>, { ok: true }>['data']
export async function call<K extends keyof Methods>(name: K, body: Input<K>): Promise<Output<K>> {
  const send = async () => {
    const response = await invoke<Input<K>, Result<K>>(name, body).catch(() => {
      throw new Problem(
        'Connection interrupted. Refresh and check whether the action completed before retrying.',
        'unknown',
      )
    })
    return ('body' in response ? response.body : response) as Result<K>
  }
  let r = await send()
  if (!r.ok) {
    const wait = transferDelay(name, r.code, r.retryAfterMs)
    if (wait) {
      await new Promise((resolve) => setTimeout(resolve, wait))
      r = await send()
    }
  }
  if (!r.ok) throw new Problem(r.message, r.code)
  return r.data as Output<K>
}
export const external = (url: string) => router.open(url)
export const history = () => view.createHistory()
export function message(e: unknown) {
  return e instanceof Problem
    ? e.message
    : 'Something interrupted this step. Refresh and try again.'
}
export type Desk = {
  auth: Auth
  path: string[]
  go: (path: string, replace?: boolean) => void
  refresh: () => void
  tick: number
  notify: (s: string) => void
  block: React.MutableRefObject<Set<symbol>>
  origin: string
}
export const Context = createContext<Desk | null>(null)
export function useDesk() {
  const desk = useContext(Context)
  if (!desk) throw new Error('Missing Kyoo context')
  return desk
}
export function useProtect(dirty: boolean) {
  const { block } = useDesk()
  const token = useRef(Symbol())
  useEffect(() => {
    const own = token.current
    if (!dirty) return
    block.current.add(own)
    return () => {
      block.current.delete(own)
    }
  }, [dirty, block])
  return () => {
    block.current.delete(token.current)
  }
}
export function useLoad<T>(load: () => Promise<T>, source: string, delay = 0) {
  const [state, set] = useState<{ key: string; data?: T; error?: string }>()
  const [n, again] = useState(0)
  const key = n + '|' + source
  const ref = useRef(load)
  ref.current = load
  useEffect(() => {
    let live = true
    set({ key })
    const start = () =>
      ref
        .current()
        .then((data) => {
          if (live) set({ key, data })
        })
        .catch((e) => {
          if (live) set({ key, error: message(e) })
        })
    const timer = delay ? window.setTimeout(() => void start(), delay) : undefined
    if (!delay) void start()
    return () => {
      live = false
      if (timer) window.clearTimeout(timer)
    }
  }, [key, delay])
  const current = state?.key === key ? state : undefined
  const retry = useCallback(() => again((x) => x + 1), [])
  return { ...current, retry }
}
export function useAction() {
  const busy = useRef(false)
  const [pending, set] = useState(false)
  const [error, warn] = useState('')
  const run = useCallback(async (fn: () => Promise<void>) => {
    if (busy.current) return
    busy.current = true
    set(true)
    warn('')
    try {
      await fn()
    } catch (e) {
      warn(message(e))
    } finally {
      busy.current = false
      set(false)
    }
  }, [])
  return { run, pending, error, warn }
}
export function Feedback({
  error,
  pending,
  children,
}: {
  error?: string
  pending?: boolean
  children?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (error) ref.current?.focus()
  }, [error])
  return error ? (
    <div id="qa-form-error" ref={ref} tabIndex={-1} role="alert">
      {error}
      {children}
    </div>
  ) : pending ? (
    <span role="status" className="qa-micro">
      Working…
    </span>
  ) : null
}
export function Loading({
  state,
  label = 'Loading workspace…',
}: {
  state: { error?: string; retry: () => void }
  label?: string
}) {
  return (
    <main className="qa-overview">
      <Feedback error={state.error}>
        <button type="button" onClick={state.retry} className="qa-lean">
          Try again
        </button>
      </Feedback>
      {!state.error && (
        <p className="qa-hint" role="status">
          {label}
        </p>
      )}
    </main>
  )
}
