import { getAppContext } from '@forge/api'
import { sql } from '@forge/sql'
import { Problem, permit } from '../shared/errors'
import { Checks, checksDdl } from './checkStore'
import { ddl, digest, Journal, type Query } from './journal'

import { expire, temporary } from './transfer'
export const run: Query = async <T>(statement: string, values: (number | string)[]) => {
  const r = await sql
    .prepare<T>(statement)
    .bindParams(...values)
    .execute()
  return Array.isArray(r.rows) ? r.rows : []
}
export async function upgrade() {
  await sql.executeDDL(ddl)
  await sql.executeDDL(temporary)
  await sql.executeDDL(checksDdl)
}
export async function garbage() {
  const store = db('system')
  await ready(() => expire(run, store.tenant))
  await ready(() => new Checks(store.tenant, run).expire())
}
export function db(actor: string) {
  const { installationAri } = getAppContext()
  permit(installationAri?.installationId && actor)
  return new Journal(digest(installationAri.installationId), actor, run)
}
export async function ready<T>(load: () => Promise<T>) {
  try {
    return await load()
  } catch (initial) {
    if (initial instanceof Problem) throw initial
    try {
      await upgrade()
      return await load()
    } catch (retry) {
      if (retry instanceof Problem) throw retry
      throw new Problem(
        'Kyoo storage is not ready. Refresh in a moment. If this continues, ask the site administrator to check Forge SQL.',
        'retry',
      )
    }
  }
}
