import { getDocument } from 'unpdf/pdfjs'
import { cleanDelivery } from '../shared/delivery'
import { ensure, Problem } from '../shared/errors'
import { extension } from '../shared/source'
import { digest } from './journal'
import { extract, officeParts } from './text'

function comparable(v: string) {
  return v.normalize('NFKC').replace(/[\s\u00ad\u200b-\u200d]+/gu, '')
}
type Shape = { text: string; signature?: string; size: string }
export async function staticPdf(bytes: Uint8Array, signature = false) {
  const load = getDocument({
    data: Uint8Array.from(bytes),
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: 0,
    stopAtErrors: true,
    maxImageSize: 24000000,
  })
  try {
    const doc = await load.promise
    ensure(doc.numPages >= 1 && doc.numPages <= 400, 'Supply a PDF of 1 to 400 pages.')
    const actions = await doc.getJSActions()
    ensure(
      !actions && !(await doc.getAttachments()),
      'Remove scripts or embedded files before sharing this document.',
    )
    const pages: Shape[] = []
    let count = 0
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const viewport = page.getViewport({ scale: 1 })
      const annotations = await page.getAnnotations()
      const fields = annotations.filter((a) => a.subtype === 'Widget' && a.fieldType === 'Sig')
      ensure(
        annotations.every(
          (a) =>
            (a.subtype === 'Link' && a.dest && !a.url && !a.unsafeUrl && !a.action) ||
            (a.subtype === 'Widget' && a.fieldType === 'Sig') ||
            (signature && i === 59 && ['Ink', 'Stamp'].includes(a.subtype)),
        ),
        'Remove comments, external links or editable fields on PDF page ' + i + '.',
      )
      const layer = await page.getTextContent()
      const all: string[] = [],
        printed: string[] = []
      for (const item of layer.items) {
        if (!('str' in item)) continue
        all.push(item.str)
        const x = item.transform[4],
          y = viewport.height - item.transform[5]
        if (i !== 59 || !signature || x < 124 || x > 550 || y < 153 || y > 190)
          printed.push(item.str)
      }
      const text = all.join(' ')
      count += text.length
      ensure(count <= 3000000, 'Split this report into smaller files.')
      ensure(
        cleanDelivery(text) && cleanDelivery(all.join('')),
        'Remove internal workspace addresses from PDF page ' + i + '.',
      )
      let stamp: string | undefined
      if (signature && i === 59) {
        const ops = await page.getOperatorList()
        stamp = digest([
          ops.fnArray,
          ops.argsArray.map((args) => JSON.stringify(args)?.slice(0, 110)),
          annotations.map((a) => [a.subtype, a.rect]),
          fields.length,
        ])
      }
      if (!text.trim()) {
        const ops = await page.getOperatorList()
        ensure(ops.fnArray.length > 0, 'Page ' + i + ' appears empty. Check the source.')
      }
      pages.push({
        text: comparable(printed.join('')),
        size: [viewport.width, viewport.height, viewport.rotation].join('x'),
        signature: stamp,
      })
      page.cleanup()
    }
    return pages
  } catch (e) {
    if (e instanceof Problem) throw e
    throw new Problem('Kyoo could not read the PDF. Supply an unlocked, self-contained copy.')
  } finally {
    await load.destroy()
  }
}
export function compareSigned(source: Shape[], signed: Shape[]) {
  ensure(
    source.length >= 60 && source.length === signed.length,
    'The signed form must include every approved page in the same order.',
  )
  for (const [i, page] of source.entries()) {
    ensure(
      page.size === signed[i].size && page.text === signed[i].text,
      'Page ' +
        (i + 1) +
        ' differs from the approved form. Keep the original searchable PDF and sign only the certification line.',
    )
  }
  ensure(
    signed[58].signature && source[58].signature !== signed[58].signature,
    'The certification page is unchanged. Upload the externally signed copy.',
  )
}
export async function outward(title: string, bytes: Uint8Array, body: string, main = false) {
  const ext = extension(title)
  ensure(
    cleanDelivery(title) && !/\b(?:draft|preview|internal notes?)\b/i.test(title),
    'Select the release copy without comments or draft labels.',
  )
  if (body === 'ABET')
    ensure(!/\btranscripts?\b/i.test(title), 'Handle official transcripts separately.')
  if (ext === 'pdf') {
    const pages = await staticPdf(bytes)
    if (main)
      ensure(
        pages.every((p) => p.text.length > 0),
        'Use a readable, searchable final report.',
      )
    if (body === 'ABET')
      ensure(
        !pages.some((p) => p.text.match(/officialacademictranscript(?:student|name|record)/i)),
        'Use the separate transcript procedure.',
      )
    return pages.length
  }
  ensure(
    body !== 'ABET' && (!main || body === 'private'),
    'Use a self-contained, read-only PDF for this document.',
  )
  ensure(
    ['docx', 'xlsx', 'txt', 'csv', 'jpg', 'jpeg', 'png'].includes(ext),
    'Provide a publication copy in a supported document format.',
  )
  if (['jpg', 'jpeg', 'png'].includes(ext)) return 1
  if (ext === 'docx' || ext === 'xlsx') {
    const parts = officeParts(bytes, /\.xml$|\.rels$|vbaProject\.bin$/i)
    ensure(
      parts.every(
        (p) =>
          !/(?:comments|vbaProject|externalLinks)/i.test(p.key) &&
          !/(?:TargetMode="External"|<w:(?:del|ins|vanish)\b|state="(?:veryHidden|hidden)")/i.test(
            p.xml,
          ),
      ),
      'Remove tracked changes, hidden sheets, external links and reviewer comments or supply a clean PDF.',
    )
  }
  const { parts, issue } = await extract(title, bytes)
  ensure(parts.length && !issue, issue || 'Supply an accessible copy.')
  ensure(parts.every(cleanDelivery), 'Remove private workspace links before sharing this record.')
  return parts.length
}
