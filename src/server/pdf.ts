import { createHash } from 'node:crypto'
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, type PDFFont, PDFName, type PDFPage, rgb } from 'pdf-lib'
import encoded from '../fonts/NotoSans-Regular.ttf?inline'
import type { Box } from '../forms/schema'
import { ensure, Problem } from '../shared/errors'
import { MAX_BYTES } from '../shared/source'
import { extract } from './text'

const fontData = Buffer.from(encoded.slice(encoded.indexOf(',') + 1), 'base64')
export const fingerprint = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const ink = rgb(0.09, 0.11, 0.13),
  blue = rgb(0.07, 0.3, 0.4),
  border = rgb(0.64, 0.68, 0.7)
const space = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[^\S\n]+/gu, ' ')
    .trim()
const comparable = (s: string) => s.normalize('NFKC').replace(/[\s\u00ad\u200b-\u200d]/gu, '')
export type Output = {
  bytes: Buffer
  pages: number
  hash: string
  locations: Record<string, number[]>
}
export type PageOptions = {
  blue?: boolean
  center?: boolean
  white?: boolean
  size?: number
  min?: number
  top?: boolean
}
export class Paper {
  private constructor(
    readonly doc: PDFDocument,
    private font: PDFFont,
  ) {}
  private readonly widths = new Map<string, number>()
  private readonly supported = new Set<number>()
  private readonly printed = new Map<PDFPage, string[]>()
  private readonly locations = new Map<string, Set<PDFPage>>()
  private chars = 0
  static async open(title: string, at: number, original?: Uint8Array) {
    const doc = original
      ? await PDFDocument.load(original, { updateMetadata: false })
      : await PDFDocument.create({ updateMetadata: false })
    doc.setTitle(title)
    doc.setCreationDate(new Date(at))
    doc.setModificationDate(new Date(at))
    doc.setProducer('Kyoo')
    doc.setCreator('Kyoo')
    doc.setSubject('')
    doc.setAuthor('')
    doc.setKeywords([])
    for (const key of [
      'AcroForm',
      'OpenAction',
      'AA',
      'Names',
      'Metadata',
      'Outlines',
      'PieceInfo',
    ])
      doc.catalog.delete(PDFName.of(key))
    for (const page of doc.getPages())
      for (const key of ['Annots', 'AA', 'Metadata', 'PieceInfo']) page.node.delete(PDFName.of(key))
    doc.registerFontkit(fontkit)
    const font = await doc.embedFont(fontData, {
      subset: true,
      features: { liga: false, clig: false, kern: false },
    })
    const paper = new Paper(doc, font)
    for (const point of font.getCharacterSet()) paper.supported.add(point)
    return paper
  }
  get count() {
    return this.doc.getPageCount()
  }
  page(n: number) {
    return this.doc.getPage(n - 1)
  }
  add(landscape = false) {
    ensure(
      this.count < 400,
      'The report exceeds 400 pages. Move lengthy supporting material into separate attachments.',
    )
    return this.doc.addPage(landscape ? [792, 612] : [612, 792])
  }
  mark(id: string, page: PDFPage) {
    const set = this.locations.get(id) ?? new Set<PDFPage>()
    set.add(page)
    this.locations.set(id, set)
  }
  index(page: PDFPage) {
    return this.doc.getPages().indexOf(page) + 1
  }
  width(text: string, size: number) {
    if (!text) return 0
    let units = this.widths.get(text)
    if (units === undefined) {
      units = this.font.widthOfTextAtSize(text, 1000)
      if (text.length < 256 && this.widths.size < 20000) this.widths.set(text, units)
    }
    return (units * size) / 1000
  }
  wrap(text: string, width: number, size: number) {
    ensure(width >= size * 1.1, 'A column is too narrow. Split the table into smaller groups.')
    const result: string[] = []
    for (const paragraph of space(text).split('\n')) {
      let line = ''
      for (const word of paragraph.split(' ')) {
        if (!word) continue
        const next = line ? line + ' ' + word : word
        if (next.length < 320 && this.width(next, size) <= width) {
          line = next
          continue
        }
        if (line) result.push(line)
        line = ''
        for (const c of word) {
          if (line && this.width(line + c, size) > width) {
            result.push(line)
            line = ''
          }
          line += c
        }
      }
      result.push(line)
    }
    return result
  }
  cover(page: PDFPage, [x, y, width, height]: Box, white = true) {
    page.drawRectangle({
      x,
      y: page.getHeight() - y - height,
      width,
      height,
      color: white ? rgb(1, 1, 1) : rgb(0.94, 0.96, 0.97),
    })
  }
  line(page: PDFPage, x: number, y: number, x2: number, y2: number, strong = false) {
    page.drawLine({
      start: { x, y: page.getHeight() - y },
      end: { x: x2, y: page.getHeight() - y2 },
      color: strong ? blue : border,
      thickness: strong ? 1.7 : 0.55,
    })
  }
  print(page: PDFPage, text: string, x: number, top: number, size: number, colour = false) {
    const message = space(text)
    if (!message) return
    ensure(
      !message.includes('\n') &&
        size >= 8 &&
        x >= 0 &&
        top >= 0 &&
        x + this.width(message, size) <= page.getWidth() + 0.1 &&
        top + size * 1.3 <= page.getHeight(),
      'Text would extend beyond page ' + this.index(page) + '. Check the field length.',
    )
    for (const ch of message)
      if (!this.supported.has(ch.codePointAt(0) ?? 0))
        throw new Problem(
          'A character on page ' +
            this.index(page) +
            ' needs a supported font. Check U+' +
            ch.codePointAt(0)?.toString(16).toUpperCase() +
            '.',
        )
    this.chars += message.length
    ensure(
      this.chars <= 1_600_000,
      'Move long supporting material to attachments before preparing the report.',
    )
    page.drawText(message, {
      font: this.font,
      x,
      y: page.getHeight() - top - size,
      size,
      color: colour ? blue : ink,
    })
    const entries = this.printed.get(page) ?? []
    entries.push(message)
    this.printed.set(page, entries)
  }
  fit(page: PDFPage, box: Box, text: string, options: PageOptions = {}) {
    const [x, y, width, height] = box
    const min = options.min ?? 8
    for (let size = options.size ?? 12; size >= min; size = Math.max(size - 0.5, min - 0.5)) {
      if (height < size * 1.25) continue
      const lines = this.wrap(text, width - 3, size)
      const lineHeight = size * 1.35
      const h = lineHeight * lines.length - 0.1 * size
      if (h > height) continue
      if (options.white) this.cover(page, box)
      const top = options.top ? y : y + (height - h) / 2
      lines.forEach((line, i) => {
        this.print(
          page,
          line,
          x + (options.center ? (width - this.width(line, size)) / 2 : 1.5),
          top + i * lineHeight,
          size,
          options.blue,
        )
      })
      return true
    }
    return false
  }
  async finish(required: string[] = [], blankPages: number[] = []): Promise<Output> {
    for (const id of required)
      ensure(
        this.locations.has(id),
        'A required field is absent from the rendered document. Check ' + id + '.',
      )
    const bytes = Buffer.from(
      await this.doc.save({ addDefaultPage: false, useObjectStreams: true, objectsPerTick: 250 }),
    )
    ensure(bytes.length <= MAX_BYTES, 'The prepared PDF exceeds 12 MB. Reduce supporting material.')
    const result = await extract('report.pdf', bytes)
    ensure(
      result.parts.length === this.count,
      result.issue || 'A report page is missing. Please check the document.',
    )
    const pages = this.doc.getPages()
    for (const [i, part] of result.parts.entries()) {
      ensure(
        blankPages.includes(i + 1) || part.trim(),
        'Page ' + (i + 1) + ' has no readable text.',
      )
      const actual = comparable(part)
      for (const text of this.printed.get(pages[i]) ?? []) {
        ensure(
          actual.includes(comparable(text)),
          'The PDF text on page ' +
            (i + 1) +
            ' could not be verified. Check for unsupported symbols or a clipped row.',
        )
      }
    }
    return {
      bytes,
      pages: this.count,
      hash: fingerprint(bytes),
      locations: Object.fromEntries(
        [...this.locations].map(([id, p]) => [id, [...p].map((page) => pages.indexOf(page) + 1)]),
      ),
    }
  }
}
