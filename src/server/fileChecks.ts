import { AnnotationMode, getDocument, OPS, type PDFPageProxy } from 'unpdf/pdfjs'
import { certification } from '../forms/nuc'
import { cleanDelivery } from '../shared/delivery'
import { ensure, Problem } from '../shared/errors'
import { extension } from '../shared/source'
import { digest } from './journal'
import { extract, officeParts } from './text'

function comparable(v: string) {
  return v.normalize('NFKC').replace(/[\s\u00ad\u200b-\u200d]+/gu, '')
}
type Shape = { text: string; signature?: string; size: string; drawing?: string }

// The approved NUC PDF is static. Compare its drawing instructions independently
// of any annotations. PDF.js creates fresh document prefixes for each load.
async function pageDrawing(page: PDFPageProxy) {
  const { fnArray, argsArray } = await page.getOperatorList({
    annotationMode: AnnotationMode.DISABLE,
  })
  return digest(JSON.stringify([fnArray, argsArray]).replace(/"g_d\d+_/g, '"g_doc_'))
}
const paint = new Set<number>([
  OPS.paintImageXObject,
  OPS.paintInlineImageXObject,
  OPS.paintImageMaskXObject,
  OPS.rawFillPath,
])
async function checkMark(page: PDFPageProxy) {
  const marks = await page.getAnnotations()
  if (!marks.length) return
  const viewport = page.getViewport({ scale: 1 })
  for (const a of marks) {
    ensure(
      (a.subtype === 'Widget' && a.fieldType === 'Sig') ||
        a.subtype === 'Ink' ||
        a.subtype === 'Stamp',
      'Leave only the officer’s signature on the certification page.',
    )
    const [x, y] = viewport.convertToViewportPoint(a.rect[0], a.rect[1])
    const [u, v] = viewport.convertToViewportPoint(a.rect[2], a.rect[3])
    ensure(
      Math.min(x, u) >= certification.left &&
        Math.max(x, u) <= certification.right &&
        Math.min(y, v) >= certification.top &&
        Math.max(y, v) <= certification.bottom &&
        x !== u &&
        y !== v,
      'Place the signature inside the line between Rank and Date on PDF page ' +
        certification.page +
        '.',
    )
    ensure(
      !a.actions && !a.oc && cleanDelivery(a.contentsObj?.str ?? ''),
      'Remove hidden layers, actions and private links from the signature.',
    )
  }
  // An empty field, a hidden widget or a comment cannot serve as a mark.
  // The officer still has to verify the signer and appearance on both copies.
  for (const intent of ['display', 'print'] as const) {
    const { fnArray, argsArray } = await page.getOperatorList({ intent })
    let printing = false
    const seen = new Set<string>()
    let id: string | undefined
    for (const [i, op] of fnArray.entries()) {
      const args = argsArray[i]
      if (op === OPS.beginAnnotation) {
        printing = false
        id = args[0]
      } else if (op === OPS.endAnnotation) {
        if (id && printing) seen.add(id)
        id = undefined
      } else if (
        id &&
        (paint.has(op) ||
          (op === OPS.constructPath && args[0] !== OPS.endPath && args[1]?.[0]?.length > 0) ||
          (op === OPS.showText && args[0]?.some((g: { unicode?: string }) => g?.unicode?.trim())))
      )
        printing = true
    }
    ensure(
      marks.every((a) => seen.has(a.id)),
      'Use a visible, printable signature on PDF page ' +
        certification.page +
        '. Remove blank or hidden fields.',
    )
  }
  return digest(marks.map((a) => [a.subtype, a.rect]))
}
type PageRange = { start: number; end: number; total: number; characters: number }
export async function staticPdf(bytes: Uint8Array, signature = false, range?: PageRange) {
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
    if (range)
      ensure(
        range.total === doc.numPages &&
          range.start >= 0 &&
          range.start < range.end &&
          range.end <= range.total,
        'The signed form must include every approved page in the same order.',
      )
    const actions = await doc.getJSActions()
    ensure(
      !actions && !(await doc.getAttachments()),
      'Remove scripts or embedded files before sharing this document.',
    )
    const pages: Shape[] = []
    let count = range?.characters ?? 0
    for (let i = (range?.start ?? 0) + 1; i <= (range?.end ?? doc.numPages); i++) {
      const page = await doc.getPage(i)
      const viewport = page.getViewport({ scale: 1 })
      const annotations = await page.getAnnotations()
      const cert = signature && i === certification.page
      ensure(
        !(await page.getJSActions()) &&
          (cert ||
            annotations.every(
              (a) =>
                !signature &&
                !a.actions &&
                ((a.subtype === 'Link' && a.dest && !a.url && !a.unsafeUrl && !a.action) ||
                  (a.subtype === 'Widget' && a.fieldType === 'Sig')),
            )),
        'Remove comments, external links or editable fields on PDF page ' +
          i +
          '.' +
          (signature ? ' Sign only on PDF page ' + certification.page + '.' : ''),
      )
      const layer = await page.getTextContent()
      const all: string[] = []
      for (const item of layer.items) if ('str' in item) all.push(item.str)
      const text = all.join(' ')
      count += text.length
      ensure(count <= 3000000, 'Split this report into smaller files.')
      ensure(
        cleanDelivery(text) && cleanDelivery(all.join('')),
        'Remove internal workspace addresses from PDF page ' + i + '.',
      )
      if (!text.trim()) {
        const ops = await page.getOperatorList()
        ensure(ops.fnArray.length > 0, 'Page ' + i + ' appears empty. Check the source.')
      }
      pages.push({
        text: comparable(all.join('')),
        size: [viewport.width, viewport.height, viewport.rotation].join('x'),
        drawing: signature ? await pageDrawing(page) : undefined,
        signature: cert ? await checkMark(page) : undefined,
      })
      page.cleanup()
    }
    if (range) range.characters = count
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
  compareRange(source, signed, 0)
}
function compareRange(source: Shape[], signed: Shape[], start: number) {
  for (const [i, page] of source.entries()) {
    ensure(
      page.size === signed[i].size &&
        page.text === signed[i].text &&
        page.drawing === signed[i].drawing,
      'Page ' +
        (start + i + 1) +
        ' differs from the approved form. Keep the original searchable PDF and add a signature annotation on page ' +
        certification.page +
        ' without flattening or reprinting.',
    )
  }
  const mark = certification.page - 1 - start
  if (mark >= 0 && mark < source.length)
    ensure(
      signed[mark].signature && !source[mark].signature,
      'The certification page is unchanged. Upload a copy with the officer’s visible signature on PDF page ' +
        certification.page +
        '.',
    )
}
export type PageProgress = { checked: number; original: number; returned: number }
export async function compareBatch(
  original: Uint8Array,
  returned: Uint8Array,
  total: number,
  progress: PageProgress,
) {
  const start = progress.checked
  const end = Math.min(total, start + 20)
  ensure(total >= 60 && start < end, 'Check the full approved PDF.')
  const a = { start, end, total, characters: progress.original },
    b = { start, end, total, characters: progress.returned }
  const approved = await staticPdf(original, true, a)
  const signed = await staticPdf(returned, true, b)
  compareRange(approved, signed, start)
  return { checked: end, original: a.characters, returned: b.characters }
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
