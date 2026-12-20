import { z } from 'zod'
import type { Template } from '../forms/schema'
import { mapped } from '../forms/templates'
import { present, rawSource } from '../integrations/sources'
import { key } from '../shared/access'
import { changed, ensure } from '../shared/errors'
import { type Proof, ref } from '../shared/source'
import { builtins } from './catalogue'
import { type Active, active, endpoint, mutation } from './context'
import { requireOriginal, saveOriginal, visibleOriginal } from './original'
import { blankSection, questionnaire } from './questionnaire'

function approved(id: string) {
  const edition = builtins.find((e) => e.id === id)
  const template = edition && mapped(edition)
  ensure(
    template?.official,
    'This edition does not have a verified form. Open the source document instead.',
  )
  return template
}

export function availableOriginal(c: Active, t: Template) {
  return visibleOriginal(c.store, t, async (proof) => (await present(c, [proof], true))(proof))
}

export const templateMethods = {
  templateOrigin: endpoint(z.strictObject({ id: key }), async (ctx, p) => {
    const c = active(ctx, 'lead', 'reviewer', 'officer')
    return availableOriginal(c, approved(p.id))
  }),
  linkTemplate: endpoint(z.strictObject({ id: key, source: ref, ...mutation }), async (ctx, p) => {
    const c = active(ctx, 'reviewer')
    const t = approved(p.id)
    ensure(p.source.kind === 'file', 'Choose the original file, not its containing page.')
    const raw = await rawSource(c, p.source)
    const saved = await saveOriginal(c.store, t, raw.proof, p.version, p.op)
    return { version: saved.version }
  }),
  templateSection: endpoint(
    z.strictObject({ id: key, version: z.number().int().positive(), sheet: key }),
    async (ctx, p) => {
      const c = active(ctx, 'lead', 'reviewer', 'officer')
      const t = approved(p.id)
      const section = t.sheets.find((s) => s.id === p.sheet)
      ensure(t.official?.type === 'docx' && section, 'Select a section of this questionnaire.')
      const saved = await c.store.require<Proof>('original', t.id)
      ensure(saved.version === p.version, changed, 'changed')
      const original = await rawSource(c, requireOriginal(t, saved.data))
      return blankSection(questionnaire(original.bytesData, t), section)
    },
  ),
}
