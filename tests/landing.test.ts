import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { LandingPage } from '../landing/src/landing-page'
import { PaperPreview } from '../landing/src/review/paper-preview'
import { papers } from '../landing/src/review/papers'
import { ssf } from '../src/forms/nuc'
import { questions } from '../src/forms/schema'
import { TemplateField } from '../src/ui/templateField'

it('connects both install links, the demo and the round trip through privacy', () => {
  const page = renderToStaticMarkup(createElement(LandingPage))
  const privacy = readFileSync(
    new URL('../landing/public/privacy/index.html', import.meta.url),
    'utf8',
  )
  expect(page.match(/href="\/install">Install Kyoo<\/a>/g)).toHaveLength(2)
  expect(page).toContain('href="#review">Interactive demo</a>')
  expect(page).toContain('href="#standards">View standards</a>')
  expect(page).toContain('href="/privacy/">Privacy</a>')
  expect(page).toContain('href="mailto:kyoo@muwa.io">Support</a>')
  expect(privacy).toContain('href="/" aria-label="Kyoo home"')
})

it('renders the public review and form guide without a browser or a Forge session', () => {
  const page = renderToStaticMarkup(createElement(LandingPage))
  expect(page).toContain('28 of 30 papers matched')
  expect(page).toContain('Request 2 papers')
  expect(page).toContain('Course outline')
  expect(page).not.toContain('Approve paper')
  expect(page).not.toContain('data-moment=')
  expect(page).toContain('id="review-demo"')
  expect(page).toContain('id="form-preview"')
})

it('shows the two file discrepancies against the timetable', () => {
  const [duplicate, wrongSession] = papers.map((paper) =>
    renderToStaticMarkup(createElement(PaperPreview, { paper })),
  )
  expect(duplicate).toContain('Timetable')
  expect(duplicate).toContain('In the file')
  expect(duplicate).toContain('class="qa-issue qa-em">BF415<')
  expect(wrongSession).toContain('class="qa-issue qa-em">2021/2022<')
  expect(wrongSession).not.toContain('class="qa-issue qa-em">BF413<')
})

it('keeps all NUC course columns in the app when the preview shows them on the document', () => {
  const field = questions(ssf).find((f) => f.id === 'courses')
  if (!field?.columns) throw new Error('Missing course outline')
  const props = { field, open: true, toggle: () => {} }
  const app = renderToStaticMarkup(createElement(TemplateField, props))
  const preview = renderToStaticMarkup(createElement(TemplateField, { ...props, compact: true }))
  for (const { title } of field.columns) {
    expect(app).toContain(`<li>${title}</li>`)
    expect(preview).not.toContain(`<li>${title}</li>`)
  }
  expect(preview).toContain(field.help)
})
