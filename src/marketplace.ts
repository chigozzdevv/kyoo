import api, { getAppContext, privacy, route } from '@forge/api'
import * as app from './index'
import { db, ready, run } from './server/database'
import { syncProfiles } from './server/privacy'
import { line } from './shared/access'

// Only the licensed bundle uses this entry point. Never accept a licence from the browser.
function active() {
  return getAppContext().license?.active === true
}

export async function handler(...args: Parameters<typeof app.handler>) {
  if (!active())
    return {
      ok: false,
      code: 'access',
      message: 'Kyoo needs an active subscription or trial. Ask your site admin to check billing.',
    }
  return app.handler(...args)
}

function job<Args extends unknown[], Result>(run: (...args: Args) => Promise<Result>) {
  return async (...args: Args) => {
    if (active()) return run(...args)
  }
}

export const checkPage = job(app.checkPage)
export const scheduledChecks = job(app.scheduledChecks)
export const sourceChanged = job(app.sourceChanged)

// Schema setup and deletion of expired data must still run without an entitlement.
export const upgrade = app.upgrade
export const garbage = app.garbage

export async function reportProfiles() {
  const store = db('system')
  await ready(() => store.get('settings', 'installation'))
  await syncProfiles(store, run, privacy.reportPersonalData, async (accountId) => {
    const r = await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`)
    if (!r.ok) return
    const user = await r.json()
    if (user.accountId === accountId && user.active) return line.safeParse(user.displayName).data
  })
}
