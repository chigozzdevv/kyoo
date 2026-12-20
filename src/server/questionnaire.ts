import { SaxesParser } from 'saxes'
import type { Sheet, Template } from '../forms/schema'
import { ensure } from '../shared/errors'
import { fingerprint } from './pdf'
import { officeParts } from './text'

export type WordTemplate = { paragraphs: string[]; tables: string[][][]; footnotes: string[] }
export function questionnaire(source: Uint8Array, t: Template): WordTemplate {
  ensure(
    t.official?.type === 'docx' && fingerprint(source) === t.official.sha,
    'Upload the original ' +
      t.code +
      ' questionnaire for the selected commission and review cycle.',
  )
  const parts = officeParts(source, /^word\/(document|footnotes)\.xml$/)
  const paragraphs: string[] = [],
    tables: string[][][] = [],
    footnotes: string[] = []
  for (const { key, xml } of parts) {
    const parser = new SaxesParser()
    const notes = key.endsWith('/footnotes.xml')
    const stack: string[] = []
    let table: string[][] | undefined,
      row: string[] = [],
      word = '',
      cell = '',
      note = ''
    parser.on('opentag', (tag) => {
      const name = tag.name
      stack.push(name)
      if (name === 'w:tbl') {
        table = []
        tables.push(table)
      }
      if (name === 'w:tr') row = []
      if (name === 'w:tc') cell = ''
      if (name === 'w:footnote') note = ''
      if (name === 'w:p') word = ''
      if (name === 'w:tab' || name === 'w:br') word += ' '
    })
    parser.on('text', (text) => {
      if (stack.at(-1) === 'w:t') word += text
    })
    parser.on('closetag', ({ name }) => {
      stack.pop()
      if (name === 'w:p') {
        if (notes) note += ' ' + word
        else if (table) cell += ' ' + word
        else if (stack.at(-1) === 'w:body') paragraphs.push(word.replace(/\s+/g, ' ').trim())
      }
      if (name === 'w:tc') row.push(cell.trim())
      if (name === 'w:tr') table?.push(row)
      if (name === 'w:tbl') table = undefined
      if (name === 'w:footnote' && note.trim()) footnotes.push(note.trim())
    })
    parser.write(xml).close()
  }
  const eng = t.code === 'E002'
  ensure(
    paragraphs.length === (eng ? 478 : 533) &&
      tables.length === 5 &&
      paragraphs[eng ? 103 : 100] === '<Program Name>',
    'The original questionnaire structure could not be verified.',
  )
  return { paragraphs, tables, footnotes }
}
export function blankSection(word: WordTemplate, s: Sheet) {
  const [start, end] = s.paragraphs ?? [0, 0]
  const index = ['plan', 'qualifications', 'workload', 'enrolment', 'personnel'].indexOf(s.id)
  return {
    paragraphs: word.paragraphs.slice(start, end + 1).filter(Boolean),
    table: word.tables[index] ?? [],
    notes: index < 0 ? [] : word.footnotes,
  }
}
