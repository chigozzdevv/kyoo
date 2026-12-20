import { z } from 'zod'
export const dailyModelLimit = 16
export const modelLimitUSD = 5
export const modelHoldUSD = 0.2
export const assistedReadingModel = { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' } as const
export const roleLabels = {
  lead: 'Academic Planning',
  reviewer: 'Academic reviewer',
  contributor: 'Contributor',
  officer: 'Authorised officer',
  panel: 'Visiting panel',
  editor: 'Standards editor',
} as const
export type Role = keyof typeof roleLabels
export const key = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{1,100}$/)
export const numeric = z.string().regex(/^[1-9]\d{0,31}$/)
export const account = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9:_-]{3,128}$/)
export const line = z.string().trim().min(1).max(200)
export const person = z.strictObject({ id: account, name: line })
export const member = person.extend({
  roles: z
    .array(z.enum(Object.keys(roleLabels) as [Role, ...Role[]]))
    .min(1)
    .max(6),
})
export type Person = z.infer<typeof person>
export type Member = Person & { roles: Role[] }
export type Space = { id: string; key: string; name: string }
export type Project = { id: string; key: string; name: string }
export type Page = { id: string; space: string; title: string; version: number }
export type Option = { id: string; name: string }
export const settings = z
  .strictObject({
    name: line,
    campus: line,
    zone: line.refine((t) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: t })
        return true
      } catch {
        return false
      }
    }, 'Choose a recognised time zone.'),
    sessions: z
      .array(
        z.strictObject({
          name: line,
          terms: z
            .array(z.strictObject({ name: line, start: z.iso.date(), end: z.iso.date() }))
            .max(12),
        }),
      )
      .max(60),
    spaces: z.array(numeric).min(1).max(25),
    home: numeric,
    homeSpace: numeric.optional(),
    responseSpace: numeric.optional(),
    project: key,
    issueType: numeric,
    closedTransition: z.string().trim().max(100),
    members: z.array(member).min(1).max(1000),
    separate: z.boolean(),
    retention: z.number().int().min(1).max(100),
    ai: z.boolean(),
    graphQuery: z
      .string()
      .trim()
      .max(250)
      .regex(/^[a-zA-Z0-9:._-]*$/),
    assets: z
      .string()
      .trim()
      .max(100)
      .regex(/^[a-zA-Z0-9-]*$/),
  })
  .superRefine((v, c) => {
    const add = (message: string) => c.addIssue({ code: 'custom', message })
    if (v.homeSpace && !v.spaces.includes(v.homeSpace))
      add('Select the space containing your evidence page.')
    if (!v.members.some((m) => m.roles.includes('lead'))) add('Assign an Academic Planning lead.')
    if (new Set(v.members.map((m) => m.id)).size !== v.members.length)
      add('Assign all roles for each person on a single row.')
    if (new Set(v.sessions.map((s) => s.name)).size !== v.sessions.length)
      add('Give each academic session a unique name.')
    for (const s of v.sessions) {
      if (new Set(s.terms.map((t) => t.name)).size !== s.terms.length)
        add('Use a unique name for each semester within a session.')
      if (s.terms.some((t) => t.end < t.start)) add('A semester cannot end before it starts.')
    }
  })
export type Settings = z.infer<typeof settings>
export type Site = Pick<Settings, 'name' | 'campus' | 'zone'>
export type Auth = {
  actor: Person
  roles: Role[]
  admin: boolean
  site?: Site
  connected: boolean
  revision: number
}
export type Check = { label: string; ok: boolean; message: string }
export const canPlan = (roles: Role[]) => roles.includes('lead')
export const academic = (roles: Role[]) =>
  roles.some((r) => ['lead', 'reviewer', 'officer'].includes(r))
export function today(zone: string, at = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(at)
  const get = (s: string) => parts.find((p) => p.type === s)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}
