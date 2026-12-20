import type { PDFPage } from 'pdf-lib'
import { calculated, formattedCell, groups, printable } from '../forms/calculate'
import type { Answers, Question } from '../forms/schema'
import { ensure } from '../shared/errors'
import type { Paper } from './pdf'

export class Sheets {
  private top = 0
  private current?: PDFPage
  private wide = false
  private title = ''
  private margin = 40
  private inset = 0
  private get page() {
    ensure(this.current, 'Select the section first.')
    return this.current
  }
  private get bottom() {
    return this.page.getHeight() - 55 - this.inset
  }
  private get width() {
    return this.page.getWidth() - 2 * this.margin
  }
  constructor(
    private paper: Paper,
    private heading: string,
  ) {}
  get number() {
    return this.paper.index(this.page)
  }
  begin(title: string, landscape = false, appendix = false) {
    this.margin = appendix ? 74 : 40
    this.inset = appendix ? 49 : 0
    this.title = title
    this.wide = landscape
    this.newPage(false)
  }
  private newPage(continued = true) {
    const { paper, margin } = this
    const p = paper.add(this.wide)
    this.current = p
    ensure(
      paper.fit(p, [margin, 27 + this.inset, this.width, 19], this.heading, {
        size: 10,
        blue: true,
      }),
      'Shorten the document heading.',
    )
    paper.line(p, margin, 49 + this.inset, p.getWidth() - margin, 49 + this.inset)
    const heading = this.title + (continued ? ' (continued)' : '')
    this.top = 61 + this.inset
    for (const line of paper.wrap(heading, this.width, 16)) {
      paper.print(p, line, margin, this.top, 16)
      this.top += 22
    }
    this.top += 10
    paper.line(
      p,
      margin,
      p.getHeight() - 42 - this.inset,
      p.getWidth() - margin,
      p.getHeight() - 42 - this.inset,
    )
    paper.print(
      p,
      'Page ' + this.number,
      p.getWidth() - margin - 55,
      p.getHeight() - 35 - this.inset,
      this.inset ? 10 : 9,
    )
  }
  private space(height: number) {
    if (this.top + height > this.bottom) this.newPage()
    ensure(
      this.top + height <= this.bottom,
      'The page heading leaves too little room for this table.',
    )
  }
  text(value: string, id?: string, size = 11, tint = false) {
    for (const line of this.paper.wrap(value, this.width, size)) {
      this.space(size * 1.5)
      this.paper.print(this.page, line, this.margin, this.top, size, tint)
      if (id) this.paper.mark(id, this.page)
      this.top += size * 1.48
    }
    this.top += 9
  }
  titleLine(text: string, id?: string) {
    this.space(63)
    this.text(text, id, 12, true)
  }
  tabular(head: string[], rows: string[][], id: string, weights?: number[]) {
    const { paper } = this
    ensure(head.length <= 13, 'Split this table over multiple pages.')
    const w =
      weights ??
      head.map((_, j) => {
        let m = 0
        for (const r of rows) m = Math.max(m, r[j].length)
        return m > 60 ? 2.2 : m > 20 ? 1.65 : m > 9 ? 1.2 : 1
      })
    const total = w.reduce((s, n) => s + n, 0)
    const size = head.length > 7 ? 8.5 : 9.5
    const minimum = head.map((h) =>
      Math.max(32, ...h.split(/\s/).map((word) => paper.width(word, size) + 11)),
    )
    const widthLeft = this.width - minimum.reduce((n, x) => n + x, 0)
    const widths = w.map((v, i) =>
      widthLeft >= 0
        ? minimum[i] + (widthLeft * v) / total
        : (minimum[i] * this.width) / (this.width - widthLeft),
    )
    const lineHeight = size * 1.38
    const wrap = (row: string[]) => row.map((s, j) => paper.wrap(s, widths[j] - 10, size))
    const header = wrap(head)
    const lineCount = (r: string[][]) => Math.max(1, ...r.map((a) => a.length))
    const h = (n: number) => lineHeight * n + 10
    const height = h(lineCount(header))
    const draw = (cells: string[][], n: number, heading = false) => {
      const dy = h(n)
      let x = this.margin
      const p = this.page
      if (heading) paper.cover(p, [x, this.top, this.width, dy], false)
      paper.line(p, x, this.top, x + this.width, this.top)
      for (const [j, cell] of cells.entries()) {
        paper.line(p, x, this.top, x, this.top + dy)
        cell.slice(0, n).forEach((line, k) => {
          paper.print(p, line, x + 5, this.top + 4 + lineHeight * k, size, heading)
        })
        x += widths[j]
      }
      paper.line(p, x, this.top, x, this.top + dy)
      this.top += dy
      paper.line(p, this.margin, this.top, this.margin + this.width, this.top)
      paper.mark(id, p)
    }
    this.space(height + h(2))
    draw(header, lineCount(header), true)
    const nextPage = () => {
      this.newPage()
      this.space(height + h(1))
      draw(header, lineCount(header), true)
    }
    for (const row of rows) {
      ensure(row.length === head.length, 'Check the column count for ' + id + '.')
      let cells = wrap(row)
      let remaining = lineCount(cells)
      if (this.top + h(remaining) > this.bottom && this.top > height + 110) nextPage()
      while (remaining > 0) {
        const count = Math.min(remaining, Math.floor((this.bottom - this.top - 10) / lineHeight))
        if (count <= 0) {
          nextPage()
          continue
        }
        draw(cells, count)
        remaining -= count
        cells = cells.map((c) => c.slice(count))
        if (remaining > 0) nextPage()
      }
    }
    this.top += 14
  }
  answer(
    f: Question,
    data: Answers,
    options: { label?: string; extra?: string; prefix?: string; intro?: string } = {},
  ) {
    const a = data[f.id]
    if (!a) return
    this.titleLine(options.label ?? f.title, f.id)
    if (options.intro) this.text(options.intro, f.id, 10)
    if (f.kind !== 'table' || a.na) {
      this.text(options.extra ?? printable(f, data), f.id)
      return
    }
    const cols = f.columns ?? []
    for (const group of groups(f, calculated(f, a.rows))) {
      const headings = ['No.', ...cols.map((c) => c.title)]
      if (group.name) this.titleLine(group.name)
      const rows = group.rows.map((r, i) => [
        String(i + 1),
        ...r.map((cell, j) => formattedCell(cell, cols[j])),
      ])
      if (group.totals.length) rows.push(['', ...group.totals])
      if (options.prefix) {
        headings.splice(2, 0, 'Programme')
        for (const row of rows) row.splice(2, 0, row[0] ? options.prefix : '')
      }
      const limit = 12
      for (let i = 1; i < headings.length; i += limit - 1) {
        const take = (r: string[]) => [r[0] || (i > 1 ? 'Total' : ''), ...r.slice(i, i + limit - 1)]
        if (i > 1) this.titleLine(f.title + ' (remaining columns)')
        this.tabular(take(headings), rows.map(take), f.id)
      }
    }
  }
}
