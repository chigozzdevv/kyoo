import type { PDFPage } from 'pdf-lib'
import { calculated, formattedCell, NA, printable, sum, validateAnswer } from '../forms/calculate'
import { ssf } from '../forms/nuc'
import { nucChecks, nucReconcile } from '../forms/nucChecks'
import {
  type Answers,
  activeFields,
  applies,
  assertTemplate,
  type Box,
  type Question,
} from '../forms/schema'
import { ensure } from '../shared/errors'
import { fingerprint, Paper } from './pdf'
import { Sheets } from './sheets'

function checkmark(paper: Paper, p: PDFPage, [x, y, w, h]: Box, id: string) {
  const left = x + w / 2 - 5,
    top = y + h / 2
  paper.line(p, left, top, left + 3.5, top + 4, true)
  paper.line(p, left + 3.5, top + 4, left + 11, top - 5, true)
  paper.mark(id, p)
}
function cells(paper: Paper, p: PDFPage, f: Question, data: Answers) {
  const grid = f.grid
  ensure(grid, 'Missing table placement.')
  const { x, y, serial, indices } = grid
  const a = data[f.id]
  let more = false
  if (a.na) {
    const j = serial ? 1 : 0
    if (
      !paper.fit(p, [x[j] + 1, y[0] + 1, x[j + 1] - x[j] - 2, y[1] - y[0] - 2], NA, {
        size: 9,
        blue: true,
        center: true,
      })
    )
      return true
    paper.mark(f.id, p)
    return false
  }
  const rows = calculated(f, a.rows)
  const columns = f.columns ?? []
  const places = indices ?? columns.map((_, j) => j).slice(grid.skip ?? 0)
  const rating = f.id.endsWith('Ratings')
  const totalled = columns.some((c) => c.calculation) || Boolean(f.totals?.length)
  const displayRows =
    f.id === 'workload'
      ? ['General studies', 'Core', 'Elective'].map((label) => rows.find((r) => r[1] === label))
      : rows
  for (const [i, row] of displayRows.entries()) {
    if (!row) continue
    if (i >= y.length - 1) {
      more = true
      break
    }
    const box = (j: number): Box => [
      x[j] + 0.6,
      y[i] + 0.6,
      x[j + 1] - x[j] - 1.2,
      y[i + 1] - y[i] - 1.2,
    ]
    if (serial === 'new')
      ensure(
        paper.fit(p, box(0), String(i + 1), { size: 9, center: true }),
        'The row number cannot fit in the original table.',
      )
    for (const [j, index] of places.entries()) {
      const target = box(j + (serial ? 1 : 0))
      if (rating) {
        if ('ABCDE'[j] === row[1]) checkmark(paper, p, target, f.id)
        continue
      }
      if (f.id === 'teaching' && index === 3) {
        if (['FT', 'PT', 'Adjunct'][j - 3] === row[index]) checkmark(paper, p, target, f.id)
        continue
      }
      const value = Array.isArray(index)
        ? index.map((t) => row[t]).join(' · ')
        : index === -1
          ? data.programme.value
          : formattedCell(row[index], columns[index])
      const ok = paper.fit(p, target, value, {
        size: 10,
        blue: true,
        center: true,
        white: f.id === 'workload' && i === 0,
      })
      if (!ok) {
        more = true
        ensure(
          paper.fit(p, target, '*', { size: 8, blue: true, center: true }),
          'The table cannot be read at this size.',
        )
      }
      paper.mark(f.id, p)
    }
  }
  return more || totalled || Boolean(f.continuation)
}

function finance(paper: Paper, page: number, data: Answers) {
  const p = paper.page(page)
  const show = (id: string, text: string, x: number, end: number, y: number, h = 13) => {
    const box: Box = [x + 2, y, end - x - 4, h]
    const options = { size: 9, center: true, blue: true, white: y <= 150 }
    if (!paper.fit(p, box, text, options)) paper.fit(p, box, '*', options)
    paper.mark(id, p)
  }
  if (page === 15 || page === 16) {
    for (const [i, [year, allocation]] of data.allocation.rows.entries()) {
      if ((page === 16) !== (i === 2)) continue
      const x = [
        [234, 311, 374, 428, 491],
        [491, 554, 617, 702, 765],
        [72, 190, 308, 425, 540],
      ][i]
      const cy = i === 2 ? 193 : 198
      show(
        'allocation',
        year + ' (' + (i + 1) + ')',
        x[0],
        x[4],
        i === 2 ? 104 : 141,
        i === 2 ? 12 : 10,
      )
      show('allocation', allocation, x[0], x[1], cy + 1)
      for (const key of ['librarySpend', 'programmeSpend']) {
        const f = ssf.sheets.find((s) => s.page === 15)?.fields.find((f) => f.id === key)
        if (!f) continue
        const values = calculated(
          f,
          data[key].rows.filter((r) => r[0].slice(0, 4) === year.slice(0, 4)),
        )
        values.forEach((r, k) => {
          const y = cy + (k + (key === 'librarySpend' ? 1 : 9)) * (i === 2 ? 25.6 : 17.2) + 1
          ;[2, 3, 5, 4].forEach((j, t) => {
            show(key, formattedCell(r[j], f.columns?.[j]), x[t], x[t + 1], y)
          })
        })
        if (key === 'librarySpend')
          for (const [j, col] of [
            [0, 2],
            [1, 3],
            [3, 4],
          ])
            show(key, sum(values.map((r) => r[col])), x[j], x[j + 1], i === 2 ? 590 : 459)
      }
    }
  } else if (page === 53 || page === 54) {
    const income = page === 53 ? data.income.rows : []
    const key = page === 53 ? 'expenses' : 'capital'
    const years = Array.from(new Set(data[key].rows.map((r) => r[0])))
    const xs =
      page === 53
        ? [369, 441, 513, 583, 643, 703, 764]
        : [189, 248, 320, 378, 450, 511, 586, 657, 731]
    const xi = [99, 159, 222, 280]
    years.forEach((year, i) => {
      show(
        key,
        'Year ' + year,
        xs[2 * i],
        xs[2 * i + 2],
        page === 53 ? 134 : 103,
        page === 53 ? 10 : 13,
      )
      if (page === 53) {
        show('income', year, xi[i], xi[i + 1], 148, 12)
        const amounts = income.filter((r) => r[0].slice(0, 4) === year.slice(0, 4))
        amounts.forEach((r, k) => {
          show('income', r[2], xi[i], xi[i + 1], [206, 275, 295, 327, 345, 377][k])
        })
        show('income', sum(amounts.map((r) => r[2])), xi[i], xi[i + 1], 396)
      }
      const values = data[key].rows.filter((r) => r[0] === year)
      values.forEach((r, k) => {
        const y = (
          page === 53
            ? [204, 216, 231, 247, 262, 276, 296, 311, 332, 345, 357, 369]
            : [228, 269, 311, 353]
        )[k]
        for (let j = 0; j < 2; j++)
          show(key, r[j + 2], xs[2 * i + j], xs[2 * i + j + 1], y, page === 53 ? 11 : 15)
      })
      if (page === 53)
        for (let j = 0; j < 2; j++)
          show(key, sum(values.map((r) => r[j + 2])), xs[2 * i + j], xs[2 * i + j + 1], 396)
    })
  }
}

export async function undergraduate(original: Uint8Array, data: Answers, at: number) {
  assertTemplate(ssf)
  ensure(
    fingerprint(original) === ssf.official?.sha,
    'This is not the verified August 2025 NUC form. Upload the unchanged PDF from the listed source.',
  )
  const fields = activeFields(ssf, data)
  for (const f of fields) {
    ensure(Object.hasOwn(data, f.id), 'Complete ' + f.title + ' first.')
    const rows = validateAnswer(f, data[f.id])
    if (!data[f.id].na) nucChecks(f, rows, data)
  }
  nucReconcile(data)
  const pdf = await Paper.open('NUC/SSF/UG · ' + data.programme.value, at, original)
  ensure(pdf.count === ssf.official?.pages, 'The form has the wrong page count.')
  const sheets = new Sheets(pdf, ssf.code + ' · ' + data.university.value)
  let library = 0
  for (const section of ssf.sheets) {
    const p = pdf.page(section.page)
    const extra: Question[] = []
    for (const f of section.fields) {
      if (!applies(f, data)) continue
      if (f.ticks) {
        const index = f.choices?.indexOf(data[f.id].value) ?? -1
        ensure(f.ticks[index], 'Check ' + f.title + '.')
        checkmark(pdf, p, f.ticks[index], f.id)
      } else if (f.box) {
        const ok = pdf.fit(p, f.box, printable(f, data), {
          blue: true,
          white: true,
          center: section.page === 2 && f.id === 'university',
          top: f.kind === 'narrative',
          size: section.page === 2 ? 14 : 12,
        })
        if (ok) pdf.mark(f.id, p)
        else {
          ensure(
            !['signatory', 'rank', 'completed'].includes(f.id),
            'Shorten the certification entry for ' + f.title + '.',
          )
          pdf.fit(p, f.box, 'See additional sheet', { size: 9, blue: true, white: true })
          extra.push(f)
        }
      } else if (f.grid) {
        if (cells(pdf, p, f, data)) extra.push(f)
      } else if (f.kind === 'attachment' && !f.continuation) pdf.mark(f.id, p)
      else if (f.continuation) extra.push(f)
    }
    const files = section.fields.filter(
      (f) => applies(f, data) && f.kind === 'attachment' && !f.box,
    )
    if (files.length) {
      const listing = files.map((f) => f.title + ' · ' + printable(f, data)).join('   |   ')
      if (
        !pdf.fit(p, [43, p.getHeight() - 49, p.getWidth() - 86, 16], listing, {
          blue: true,
          size: 9,
        })
      )
        extra.push(...files)
    }
    finance(pdf, section.page, data)
    if (!extra.length) continue
    const start = section.page === 16 ? library : pdf.count + 1
    if (section.page === 15) library = start
    if (section.page !== 16) {
      sheets.begin(
        section.clause + ' · ' + section.title,
        extra.some((f) => (f.columns?.length ?? 0) > 5),
      )
      for (const f of extra) {
        const prefix = f.grid?.indices?.includes(-1) ? data.programme.value : undefined
        sheets.answer(f, data, { prefix })
      }
    }
    const pageRange = start === pdf.count ? String(start) : start + '–' + pdf.count
    pdf.print(
      p,
      'Additional sheet' +
        (start === pdf.count ? '' : 's') +
        ' · ' +
        pageRange +
        '   |   * See full entry on the additional sheet',
      43,
      p.getHeight() - 31,
      9,
      true,
    )
  }
  return pdf.finish(
    fields.map((f) => f.id),
    [60],
  )
}
