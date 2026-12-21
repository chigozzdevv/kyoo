import { getAppContext } from '@forge/api'
import { z } from 'zod'
import { permissions } from '../integrations/setup'
import { localSettings, type Role, type Settings } from '../shared/access'
import { Problem, permit, type Result } from '../shared/errors'
import { allow } from './authority'
import { db, ready } from './database'
import type { Journal, Revision } from './journal'

export type Context = {
  actor: string
  cloud: string
  store: Journal
  config?: Revision<Settings>
  roles: Role[]
  connected: boolean
  admin: () => Promise<boolean>
}
export type Active = Context & { cfg: Settings }
export function active(ctx: Context, ...roles: Role[]): Active {
  allow(ctx, ...roles)
  permit(ctx.config)
  return { ...ctx, cfg: localSettings(ctx.config.data) }
}
export async function administrator(ctx: Context) {
  permit(await ctx.admin())
}
export function endpoint<S extends z.ZodType, T>(
  schema: S,
  handle: (ctx: Context, input: z.output<S>) => Promise<T>,
) {
  return async ({
    context,
    payload,
  }: {
    context: { accountId?: string; cloudId?: string }
    payload: z.input<S>
  }): Promise<Result<T>> => {
    try {
      const actor = context.accountId
      permit(actor)
      const input = schema.safeParse(payload)
      if (!input.success) {
        const issue = input.error.issues[0]
        const label = issue.path.join(' · ')
        throw new Problem(
          (label ? label + ' — ' : '') +
            (issue.code === 'custom' ? issue.message : 'Check this field and try again.'),
        )
      }
      const store = db(actor)
      const config = await ready(() => store.get<Settings>('settings', 'installation'))
      const roles = config?.data.members.find((m) => m.id === actor)?.roles ?? []
      const connected =
        getAppContext().installation?.contexts?.some((c) =>
          c.toString().startsWith('ari:cloud:jira:'),
        ) ?? false
      let status: Promise<boolean> | undefined
      const admin = () =>
        (status ??= connected
          ? permissions().then((p) => p.includes('ADMINISTER'))
          : Promise.resolve(false))
      const cloud =
        context.cloudId ||
        getAppContext()
          .installation?.contexts.map((a) => a.toString())
          .find((s) => s.startsWith('ari:cloud:confluence:'))
          ?.split(':')[3] ||
        ''
      const data = await handle(
        { actor, cloud, store, config, roles, connected, admin },
        input.data,
      )
      return { ok: true, data }
    } catch (e) {
      if (e instanceof Problem)
        return { ok: false, code: e.code, message: e.message, retryAfterMs: e.retryAfterMs }
      console.error('Kyoo resolver failed', e instanceof Error ? e.name : 'Unknown')
      return {
        ok: false,
        code: 'retry',
        message:
          'Kyoo could not complete this action. Refresh and check the current record before retrying.',
      }
    }
  }
}
export const empty = z.strictObject({})
export const mutation = { version: z.number().int().min(0), op: z.uuid() }
