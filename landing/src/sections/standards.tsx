import { ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import type { Question, Template } from '../../../src/forms/schema'
import { TemplateField } from '../../../src/ui/templateField'
import { unit } from '../../../src/ui/unit'

const editions = [
  {
    code: 'NUC/SSF/UG',
    label: 'NUC Undergraduate',
    edition: 'August 2025',
    fields: ['courses', 'projects'],
  },
  {
    code: 'C002B',
    label: 'ABET Computing',
    edition: 'CAC · 2027–28',
    fields: ['project', 'prerequisites'],
  },
  {
    code: 'E002',
    label: 'ABET Engineering',
    edition: 'EAC · 2027–28',
    fields: ['designTitles', 'design'],
  },
]

// Only these public field definitions and document references cross into the client.
// The full templates, PDF coordinates and submission records never ship to the page.
function fieldGuides(templates: Template[]) {
  return editions.map(({ code, label, edition, fields }) => {
    const template = templates.find((t) => t.code === code)
    const sheet = template?.sheets.find((s) =>
      fields.every((id) => s.fields.some((f) => f.id === id)),
    )
    if (!template?.official || !sheet) throw new Error(`Missing field guide for ${code}`)
    const { url, type } = template.official
    return {
      code,
      label,
      edition,
      title: template.title,
      sectionCount: template.sheets.length,
      fieldCount: new Set(template.sheets.flatMap((s) => s.fields.map((f) => f.id))).size,
      reference: `${sheet.clause} · p. ${sheet.page}`,
      url: type === 'pdf' ? `${url}#page=${sheet.page}` : url,
      format: type.toUpperCase(),
      fields: fields.map((key) => {
        const f = sheet.fields.find((field) => field.id === key)
        if (!f) throw new Error(`Missing ${key} in ${code}`)
        const { id, title, kind, help, columns, na } = f
        return { id, title, kind, help, columns, na }
      }),
    }
  })
}

type Guide = ReturnType<typeof fieldGuides>[number]

function BlankField({ field, reference }: { field: Question; reference: string }) {
  const columns = field.columns
  return (
    <article className="fx-paper ky-word">
      <div className="field-reference">{reference}</div>
      <h4>{field.title}</h4>
      {columns ? (
        <table aria-label={field.title}>
          <thead>
            <tr>
              {columns.map((col) => (
                <th scope="col" key={col.title}>
                  {col.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody aria-hidden="true">
            {[1, 2, 3].map((line) => (
              <tr key={line}>
                {columns.map((col) => (
                  <td key={col.title} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="field-lines" aria-hidden="true" />
      )}
    </article>
  )
}

function FieldGuide({ guide }: { guide: Guide }) {
  const [current, select] = useState(guide.fields[0])
  const [expanded, expand] = useState(true)
  return (
    <div className="fx-reader">
      <div className="fx-head">
        <div className="fx-heading" aria-live="polite" aria-atomic="true">
          <h3>{guide.title}</h3>
          <span className="qa-micro">
            {guide.code} · {unit(guide.sectionCount, 'section')} · {unit(guide.fieldCount, 'field')}
          </span>
        </div>
        <a href={guide.url} target="_blank" rel="noreferrer">
          Original {guide.format} <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </div>
      <div className="fx-stage">
        <div className="fx-paperwell">
          <BlankField field={current} reference={guide.reference} />
        </div>
      </div>
      <aside className="fx-rail" aria-label="Template fields">
        <div className="fx-records">
          {guide.fields.map((field) => {
            const open = current === field && expanded
            return (
              <TemplateField
                key={field.id}
                field={field}
                open={open}
                compact
                toggle={() => {
                  select(field)
                  expand(!open)
                }}
              />
            )
          })}
        </div>
      </aside>
    </div>
  )
}

export function FormPreview({ guides }: { guides: Guide[] }) {
  const [selected, select] = useState(0)
  const guide = guides[selected]
  return (
    <>
      <fieldset className="edition-list" aria-label="Form edition">
        {guides.map(({ label, edition, code }, index) => (
          <button
            type="button"
            key={code}
            aria-pressed={selected === index}
            aria-controls="form-sample"
            onClick={() => select(index)}
          >
            <span>{label}</span>
            <small>{edition}</small>
          </button>
        ))}
      </fieldset>
      <div className="kyoo-product ui ui-template" id="form-sample">
        <FieldGuide guide={guide} key={guide.code} />
      </div>
    </>
  )
}

export function Standards({ templates }: { templates: Template[] }) {
  const guides = fieldGuides(templates)
  return (
    <section className="section ground-inverse" id="standards" aria-labelledby="standards-h">
      <div className="wrap">
        <div className="standards-intro">
          <h2 id="standards-h">Self-study forms</h2>
          <p className="t-lead">
            Choose an edition and open a field to see what your team needs to provide.
          </p>
        </div>
        <div id="form-preview" data-guides={JSON.stringify(guides)}>
          <FormPreview guides={guides} />
        </div>
        <p className="standards-note">
          For HLC and MSCHE, your team can check readiness and prepare an index of approved
          evidence.
        </p>
      </div>
    </section>
  )
}
