import { abetChecks, comparePlan, planGroups } from '../forms/abetChecks'
import { calculated, printable, validateAnswer } from '../forms/calculate'
import {
  type Answers,
  activeFields,
  applies,
  assertTemplate,
  type Question,
  type Template,
} from '../forms/schema'
import type { CreditMap } from '../shared/credits'
import { lookup } from '../shared/directory'
import { ensure } from '../shared/errors'
import { Paper } from './pdf'
import { questionnaire } from './questionnaire'
import { Sheets } from './sheets'

function appendix(sheets: Sheets, field: Question, data: Answers, plan: string[][]) {
  const syllabus = field.id === 'syllabi'
  const limit = syllabus ? 2 : 3
  for (const r of data[field.id].rows) {
    const course = syllabus ? plan.find((c) => lookup(c[2]) === lookup(r[0])) : undefined
    const heading = syllabus ? 'Appendix A · ' + r[0] + ' · ' + course?.[3] : 'Appendix B · ' + r[0]
    ensure(heading.length < 240, 'Check the name for appendix entry ' + r[0] + '.')
    sheets.begin(heading, false, true)
    const start = sheets.number
    if (course) sheets.text('Semester credit hours · ' + course.at(-1), field.id)
    for (const [i, c] of (field.columns ?? []).entries()) {
      if (i === 0) continue
      sheets.titleLine(c.title, field.id)
      sheets.text(r[i], field.id)
    }
    ensure(
      sheets.number - start < limit,
      'Shorten ' + r[0] + ' to ' + limit + ' pages. Keep the required information and margins.',
    )
  }
}
export async function abetReport(
  t: Template,
  source: Uint8Array,
  data: Answers,
  at: number,
  maps: CreditMap[],
) {
  assertTemplate(t)
  const original = questionnaire(source, t)
  const eng = t.code === 'E002'
  const fields = activeFields(t, data)
  for (const f of fields) {
    ensure(Object.hasOwn(data, f.id), 'Complete ' + f.title + ' first.')
    const rows = validateAnswer(f, data[f.id])
    if (!data[f.id].na) abetChecks(f, rows, data, eng)
  }
  const plan = t.sheets.find((s) => s.id === 'plan')?.fields.find((f) => f.id === 'plan')
  ensure(plan, 'Select the right commission and cycle.')
  const full = calculated(plan, data.plan.rows)
  const mandatory = eng ? ['Mathematics and basic science', 'Engineering'] : ['Computing']
  for (const category of mandatory) {
    const approved = maps.filter((m) => m.category === category)
    ensure(
      approved.length,
      'Use a complete, approved ' + category.toLowerCase() + ' course map to verify Table 5-1.',
    )
    for (const map of approved) comparePlan(full, map, eng)
  }
  const pdf = await Paper.open('ABET · ' + data.programme.value, at)
  const cover = pdf.add()
  const first = t.sheets[0]
  function centered(value: string, top: number, size: number, h: number, id?: string) {
    ensure(
      pdf.fit(cover, [68, top, 476, h], value, { size, min: 10, center: true }),
      'Shorten the cover entry for ' + (id || 'this programme') + '.',
    )
    if (id) pdf.mark(id, cover)
  }
  centered('ABET', 80, 21, 35)
  centered(t.title, 121, 19, 34)
  centered(t.code + ' · 2027–2028', 162, 12, 25)
  centered('for the', 208, 12, 22)
  centered(data.programme.value, 234, 17, 61, 'programme')
  centered('at', 306, 12, 20)
  centered(data.university.value, 332, 17, 60, 'university')
  centered(data.location.value, 400, 14, 57, 'location')
  centered(printable(first.fields[3], data), 469, 12, 29, 'reportDate')
  centered('CONFIDENTIAL', 548, 12, 22)
  centered(original.paragraphs[eng ? 123 : 120], 579, 11, 121)
  const sheets = new Sheets(pdf, 'ABET · ' + t.code + ' · 2027–2028   |   Confidential')
  const contents = [['Cover', '1']]
  for (const s of t.sheets.slice(1)) {
    contents.push([s.clause + ' · ' + s.title, String(pdf.count + 1)])
    if (s.id === 'syllabi' || s.id === 'vitae') {
      appendix(sheets, s.fields[0], data, full)
      continue
    }
    sheets.begin(s.clause + ' · ' + s.title, Boolean(s.landscape))
    if (s.id === 'certification')
      sheets.text(
        'Electronic submission is reserved for the dean or authorised delegate. The portal submission records the institution’s attestation of accuracy and compliance.',
      )
    for (const f of s.fields) {
      if (!applies(f, data)) continue
      if (f.id === 'plan') {
        for (const [i, rows] of planGroups(data.plan.rows).entries()) {
          if (i > 0) sheets.begin('Table 5-1 · ' + data.programme.value, true)
          sheets.answer(
            f,
            { ...data, plan: { ...data.plan, rows } },
            { label: 'Path · ' + rows[0][0] },
          )
          sheets.text(
            eng
              ? 'Minimum semester credit hours · 30 in mathematics and basic science, 45 in engineering topics.'
              : 'F and A denote fundamental and advanced computing topics.',
            f.id,
            10,
          )
        }
      } else
        sheets.answer(f, data, {
          extra:
            f.kind === 'attachment' && !data[f.id].na
              ? 'Supplied separately with the supporting PDFs.'
              : undefined,
        })
      if (f.kind === 'table' && (f.columns?.length ?? 0) > 11)
        sheets.text(
          'The table is split by column for readability. Matching row numbers refer to the same entry.',
          f.id,
          10,
        )
    }
  }
  sheets.begin('Section index')
  sheets.tabular(['Section', 'First page'], contents, 'contents', [5, 1])
  return pdf.finish(fields.map((f) => f.id))
}
