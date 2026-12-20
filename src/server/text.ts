import { decodeHTMLStrict } from 'entities'
import { strFromU8, unzipSync } from 'fflate'
import { SaxesParser } from 'saxes'
import { getDocument } from 'unpdf/pdfjs'
import { ensure, Problem } from '../shared/errors'
import { extension, MAX_BYTES, type TextFile } from '../shared/source'

const maxText = 2_000_000
function bounded(parts: string[]): TextFile {
  const size = parts.reduce((n, p) => n + p.length, 0)
  ensure(
    size <= maxText,
    'The text exceeds the processing limit. Provide a smaller extract with a reference to the full document.',
  )
  if (parts.every((p) => !p.trim()))
    return {
      parts: [],
      issue:
        'No readable text. Request a searchable, accessible copy or transcribe the relevant passages for verification.',
    }
  return { parts }
}
const strip = (text: string) =>
  text
    .replaceAll('\0', '')
    .replace(/[ \u00a0]+/g, ' ')
    .replace(/ *\t */g, '\t')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
// Parse only text from the document. There is no macro expansion, network fetch or HTML rendering.
export function storageText(body: string) {
  ensure(body.length <= maxText * 4, 'This page is too long. Link a smaller source.')
  const xml = new SaxesParser({ xmlns: false, fragment: true })
  let out = '',
    cell = -1,
    skip = 0
  xml.on('doctype', () => {
    throw new Error('Doctype')
  })
  xml.on('opentag', ({ name }) => {
    if (['ac:parameter', 'script', 'style', 'w:del', 'w:instrText'].includes(name)) skip++
    if (skip) return
    if (['br', 'w:br', 'w:cr', 'hr'].includes(name)) out += '\n'
    if (['td', 'th', 'w:tc'].includes(name)) cell = out.length
    if (name === 'w:tab') out += '\t'
  })
  xml.on('closetag', ({ name }) => {
    if (['ac:parameter', 'script', 'style', 'w:del', 'w:instrText'].includes(name)) skip--
    if (skip) return
    if (['td', 'th', 'w:tc'].includes(name) && cell >= 0) {
      out =
        out.slice(0, cell) +
        out
          .slice(cell)
          .trim()
          .replace(/[\t\n]+/g, ' ') +
        '\t'
      cell = -1
    }
    if (
      ['p', 'li', 'div', 'tr', 'w:p', 'w:tr', 'ac:structured-macro'].includes(name) ||
      /^h\d$/.test(name)
    )
      out += '\n'
  })
  const add = (x: string) => {
    if (!skip) out += x
  }
  xml.on('text', add)
  xml.on('cdata', add)
  // Confluence uses named HTML characters in its XML. Resolve a name only
  // once, as text, and leave literals in macro bodies untouched.
  function write(input: string) {
    xml.write(
      input
        .replace(/<\?xml[^>]*\?>/g, '')
        .replace(/&([A-Za-z][A-Za-z0-9]{0,31});|&(?!#\d+;|#x[0-9a-fA-F]+;)/g, (token, name) => {
          if (!name) return '&amp;'
          if (!xml.ENTITIES[name]) {
            const value = decodeHTMLStrict(token)
            if (value === token) return '&amp;' + name + ';'
            xml.ENTITIES[name] = value
          }
          return token
        }),
    )
  }
  let from = 0
  for (let at = body.indexOf('<![CDATA['); at >= 0; at = body.indexOf('<![CDATA[', from)) {
    write(body.slice(from, at))
    const end = body.indexOf(']]>', at + 9)
    ensure(end !== -1, 'The page contains an incomplete text block.')
    from = end + 3
    xml.write(body.slice(at, from))
  }
  write(body.slice(from))
  xml.close()
  return strip(out)
}
export function adfText(obj: unknown, depth = 0): string {
  if (!obj || typeof obj !== 'object' || depth > 35) return ''
  const n = obj as { text?: string; content?: unknown[]; type?: string }
  const sub = Array.isArray(n.content) ? n.content.map((c) => adfText(c, depth + 1)).join('') : ''
  return (
    (n.type === 'text' && typeof n.text === 'string' ? n.text : sub) +
    (['paragraph', 'hardBreak', 'listItem', 'tableRow', 'heading'].includes(n.type ?? '')
      ? '\n'
      : '')
  )
}
export function officeParts(bytes: Uint8Array, pattern: RegExp) {
  let total = 0,
    count = 0
  const parts = unzipSync(bytes, {
    filter: (f) => {
      ensure(++count < 4000, 'Too many files inside this document.')
      if (!pattern.test(f.name)) return false
      total += f.originalSize
      ensure(
        total <= 24 * 1024 * 1024 && f.originalSize < 16 * 1024 * 1024,
        'The uncompressed document is too large. Upload selected sections.',
      )
      return true
    },
  })
  return Object.keys(parts)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((k) => ({ key: k, xml: strFromU8(parts[k]) }))
}
function spreadsheet(bytes: Uint8Array) {
  const sheets = officeParts(bytes, /^xl\/(worksheets\/sheet\d+|sharedStrings)\.xml$/)
  const shared: string[] = [],
    parts: string[] = []
  for (const { key, xml } of sheets) {
    const parser = new SaxesParser()
    let value = '',
      cellType = '',
      capture = false,
      row: string[] = [],
      out = '',
      column = 0
    parser.on('doctype', () => {
      throw new Error()
    })
    parser.on('opentag', (tag) => {
      if (['si', 'c'].includes(tag.name)) value = ''
      if (tag.name === 'c') {
        cellType = String(tag.attributes.t ?? '')
        const name = String(tag.attributes.r ?? '').replace(/\d/g, '')
        column = [...name].reduce((v, ch) => v * 26 + ch.charCodeAt(0) - 64, 0) - 1
        ensure(column >= 0 && column < 2048, 'Unsupported column layout.')
      }
      if (tag.name === 't' || tag.name === 'v') capture = true
    })
    parser.on('text', (s) => {
      if (capture) value += s
    })
    parser.on('closetag', ({ name }) => {
      if (name === 't' || name === 'v') capture = false
      if (name === 'si') shared.push(value)
      if (name === 'c') row[column] = cellType === 's' ? (shared[Number(value)] ?? '') : value
      if (name === 'row') {
        out += row.join('\t') + '\n'
        row = []
        ensure(out.length <= maxText, 'Sheet too large.')
      }
    })
    parser.write(xml).close()
    if (key.includes('/worksheets/')) parts.push(out.trimEnd())
  }
  return bounded(parts)
}
async function pdf(bytes: Uint8Array) {
  const load = getDocument({
    data: Uint8Array.from(bytes),
    useSystemFonts: false,
    verbosity: 0,
    disableFontFace: true,
    maxImageSize: 8_000_000,
    stopAtErrors: true,
  })
  try {
    const d = await load.promise
    ensure(
      d.numPages > 0 && d.numPages <= 400,
      'This PDF has too many pages. Attach the relevant sections separately.',
    )
    let total = 0
    const parts: string[] = []
    for (let n = 1; n <= d.numPages; n++) {
      const p = await d.getPage(n)
      const layer = await p.getTextContent()
      let page = ''
      for (const item of layer.items) {
        if (!('str' in item)) continue
        page += item.str + (item.hasEOL ? '\n' : ' ')
      }
      total += page.length
      ensure(
        total <= maxText,
        'This document is too long to process in one pass. Attach a smaller extract.',
      )
      parts.push(strip(page))
      p.cleanup()
    }
    return bounded(parts)
  } finally {
    await load.destroy()
  }
}
export async function extract(name: string, bytes: Uint8Array): Promise<TextFile> {
  try {
    ensure(
      bytes.byteLength > 0 && bytes.byteLength <= MAX_BYTES,
      'The file is empty or too large for verification.',
    )
    const ext = extension(name)
    if (ext === 'pdf' || Buffer.from(bytes.subarray(0, 5)).toString() === '%PDF-')
      return await pdf(bytes)
    if (ext === 'docx')
      return bounded(officeParts(bytes, /^word\/document\.xml$/).map((p) => storageText(p.xml)))
    if (ext === 'xlsx') return spreadsheet(bytes)
    if (['txt', 'csv', 'json', 'eml'].includes(ext)) {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      ensure(!text.includes('\0'), 'Use a UTF-8 text file.')
      return bounded([text.replaceAll('\r\n', '\n').trim()])
    }
    return {
      parts: [],
      issue:
        'No accessible text. Request a searchable copy or record a verified manual observation.',
    }
  } catch (e) {
    return {
      parts: [],
      issue:
        e instanceof Problem
          ? e.message
          : 'Kyoo could not read this file. Request an unlocked, searchable copy.',
    }
  }
}
