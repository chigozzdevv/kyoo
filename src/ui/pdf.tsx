import { ChevronLeft, ChevronRight, Download as DownloadIcon } from 'lucide-react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { certification } from '../forms/nuc'
import type { Box } from '../forms/schema'
import { ensure, Problem } from '../shared/errors'
import { pdfPageText, plainText } from '../shared/pdfText'
import { type Proof, revKey } from '../shared/source'
import { Feedback, message, useAction } from './client'
import { Btn, Select } from './parts'
import { download, exactBytes } from './records'

type PdfProps = { proof: Proof; page: number; caption: string; region?: Box; children?: ReactNode }
export function Pdf({ proof, page, caption, region, children }: PdfProps) {
  return (
    <OpenPdf proof={proof} key={revKey(proof) + proof.sha}>
      {(doc) => (
        <Draw key={page + '|' + region?.join()} {...{ doc, page, caption, region }}>
          {children}
        </Draw>
      )}
    </OpenPdf>
  )
}
function OpenPdf({
  proof,
  first,
  children,
}: {
  proof: Proof
  first?: string
  children: (doc: PDFDocumentProxy) => ReactNode
}) {
  const [tick, retry] = useState(0)
  const [doc, set] = useState<PDFDocumentProxy>()
  const [error, issue] = useState('')
  const value = useRef({ proof, first })
  useEffect(() => {
    let current = true
    let task: PDFDocumentLoadingTask | undefined
    const open = async () => {
      issue('')
      set(undefined)
      const [lib, bytes] = await Promise.all([
        import('pdfjs-dist'),
        exactBytes(value.current.proof, undefined, tick ? undefined : value.current.first),
      ])
      if (!current) return
      lib.GlobalWorkerOptions.workerSrc = worker
      task = lib.getDocument({
        data: Uint8Array.from(bytes),
        useSystemFonts: true,
        useWasm: false,
        maxImageSize: 24000000,
        verbosity: 0,
        stopAtErrors: true,
      })
      const loaded = await task.promise
      if (current) set(loaded)
    }
    void open().catch((e) => {
      if (current)
        issue(
          e instanceof Problem
            ? message(e)
            : 'The PDF could not be displayed. Download this version to review it.',
        )
    })
    return () => {
      current = false
      void task?.destroy().catch(() => {})
    }
  }, [tick])
  if (error)
    return (
      <Feedback error={error}>
        <Btn onClick={() => retry((n) => n + 1)} className="qa-lean">
          Try again
        </Btn>
      </Feedback>
    )
  if (!doc)
    return (
      <span role="status" className="qa-micro">
        Checking and opening this PDF…
      </span>
    )
  return children(doc)
}
function Draw({
  doc,
  page,
  caption,
  region,
  children,
}: { doc: PDFDocumentProxy } & Omit<PdfProps, 'proof'>) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [size, set] = useState<number[]>()
  const [error, warn] = useState('')
  useEffect(() => {
    let current = true
    let paint: RenderTask | undefined
    const render = async () => {
      ensure(page > 0 && page <= doc.numPages, 'Choose a page in this document.')
      const item = await doc.getPage(page)
      if (!current || !ref.current) return
      const viewport = item.getViewport({ scale: 1 })
      const [x, y, w, h] = region ?? [0, 0, viewport.width, viewport.height]
      const scale = Math.min(4, Math.max(1, 1900 / w), Math.sqrt(10000000 / (w * h)))
      const canvas = ref.current
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      paint = item.render({
        canvas,
        viewport: item.getViewport({ scale }),
        transform: [1, 0, 0, 1, -x * scale, -y * scale],
      })
      await paint.promise
      if (current) set([w, h])
    }
    void render().catch((e) => {
      if (current)
        warn(
          e instanceof Problem
            ? message(e)
            : 'This page could not be rendered. Check the downloaded copy.',
        )
    })
    return () => {
      current = false
      paint?.cancel()
    }
  }, [doc, page, region])
  return (
    <div className="fx-paper ky-paper">
      {error ? (
        <Feedback error={error} />
      ) : (
        !size && (
          <span className="qa-micro" role="status">
            Rendering page {page}…
          </span>
        )
      )}
      <canvas aria-label={caption + ' · page ' + page} ref={ref} hidden={!size} />
      {size && children}
    </div>
  )
}
export function Download({
  proof,
  name,
  label = 'Download this version',
}: {
  proof: Proof
  name: string
  label?: string
}) {
  const { run, pending, error } = useAction()
  return (
    <>
      <Btn
        className="qa-lean"
        disabled={pending}
        onClick={() =>
          void run(async () =>
            download(
              name,
              await exactBytes(proof),
              /\.pdf$/i.test(name) ? 'application/pdf' : undefined,
            ),
          )
        }
      >
        <DownloadIcon />
        {label}
      </Btn>
      <Feedback error={error} pending={pending} />
    </>
  )
}
export function ComparePdf({
  proof,
  pages,
  name,
  other,
}: {
  proof: Proof
  pages: number
  name: string
  other?: Proof
}) {
  const [page, show] = useState(other && pages >= certification.page ? certification.page : 1)
  return (
    <div className="ky-stack">
      <div className="ky-space">
        <div className="ky-options">
          <Btn
            className="fx-arrow"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => show(page - 1)}
          >
            <ChevronLeft />
          </Btn>
          <Select
            bare
            label="PDF page"
            choices={Array.from({ length: pages }, (_, i) => ({
              id: String(i + 1),
              name: 'Page ' + (i + 1) + ' of ' + pages,
            }))}
            set={(n) => show(Number(n))}
            value={String(page)}
          />
          <Btn
            className="fx-arrow"
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => show(page + 1)}
          >
            <ChevronRight />
          </Btn>
        </div>
        {other && pages >= certification.page && page !== certification.page && (
          <Btn className="qa-lean" onClick={() => show(certification.page)}>
            Certification · Page {certification.page}
          </Btn>
        )}
        {!other && <Download name={name} proof={proof} />}
      </div>
      <div className="ky-pdf-compare">
        <div>
          {other && <Download name={name} proof={proof} label="Download approved copy" />}
          <Pdf proof={proof} page={page} caption={name} />
        </div>
        {other && (
          <div>
            <Download
              name={name.replace(/\.pdf$/i, '') + '-signed.pdf'}
              proof={other}
              label="Download signed copy"
            />
            <Pdf proof={other} page={page} caption="Signed copy" />
          </div>
        )}
      </div>
    </div>
  )
}

type Reading = { name: string; start: number }
export function PdfReader({ proof, first, ...props }: Reading & { proof: Proof; first: string }) {
  return (
    <OpenPdf proof={proof} first={first}>
      {(doc) =>
        doc.numPages > 400 ? (
          <Feedback error="This PDF has over 400 pages. Download the original to read it." />
        ) : (
          <Pages doc={doc} {...props} />
        )
      }
    </OpenPdf>
  )
}

function Pages({ doc, name, start }: Reading & { doc: PDFDocumentProxy }) {
  const region = useRef<HTMLElement>(null)
  const [page, mark] = useState(Math.min(doc.numPages, Math.max(1, start)))
  const anchor = useRef(page)
  const [text, setText] = useState<string[]>()
  const [reading, setReading] = useState(false)
  const { run, pending, error } = useAction()
  const [visible, paint] = useState(() => new Set([page]))
  const numbers = Array.from({ length: doc.numPages }, (_, i) => i + 1)
  const go = useCallback((n: number) => {
    const root = region.current
    const target = root?.children[n - 1] as HTMLElement | undefined
    if (root && target) root.scrollTop = target.offsetTop - 10
    mark(n)
  }, [])
  useLayoutEffect(() => {
    const root = region.current
    if (!root) return
    go(anchor.current)
    if (reading) return
    const observer = new IntersectionObserver(
      (entries) => {
        paint((previous) => {
          const next = new Set(previous)
          for (const entry of entries) {
            const n = Number(entry.target.getAttribute('data-page'))
            if (entry.isIntersecting) next.add(n)
            else next.delete(n)
          }
          return next
        })
      },
      { root, rootMargin: '300px 0px' },
    )
    for (const child of root.children) observer.observe(child)
    return () => observer.disconnect()
  }, [reading, go])
  function toggle() {
    anchor.current = page
    if (text) return setReading(!reading)
    void run(async () => {
      const pages: string[] = []
      let length = 0
      for (const n of numbers) {
        if (!region.current) return
        const layer = await (await doc.getPage(n)).getTextContent()
        const body = pdfPageText(layer.items)
        length += body.length
        ensure(length <= 2_000_000, 'Too much text. Use a shorter PDF for text conversion.')
        pages.push(body)
      }
      ensure(
        pages.some(Boolean),
        'No selectable text in this PDF. Use a searchable PDF for text conversion.',
      )
      if (region.current) {
        setText(pages)
        setReading(true)
      }
    })
  }
  function track() {
    const root = region.current
    if (!root) return
    const pos = root.scrollTop + root.clientHeight * 0.35
    let n = 1
    while (n < root.children.length && (root.children[n] as HTMLElement).offsetTop <= pos) n++
    mark(root.scrollHeight - root.clientHeight - root.scrollTop < 2 ? doc.numPages : n)
  }
  return (
    <div className="ky-reader">
      <div className="ky-space">
        <div className="ky-page-nav">
          {doc.numPages > 1 && (
            <Btn
              className="qa-lean"
              aria-label="Previous page"
              disabled={page === 1}
              onClick={() => go(page - 1)}
            >
              <ChevronLeft />
            </Btn>
          )}
          <span className="qa-micro">
            Page {page} of {doc.numPages}
          </span>
          {doc.numPages > 1 && (
            <Btn
              className="qa-lean"
              aria-label="Next page"
              disabled={page === doc.numPages}
              onClick={() => go(page + 1)}
            >
              <ChevronRight />
            </Btn>
          )}
        </div>
        <div className="ky-options">
          <Btn className="qa-lean" onClick={toggle} disabled={pending}>
            {pending ? 'Converting…' : reading ? 'View PDF' : 'View text'}
          </Btn>
          {reading && text && (
            <Btn
              className="qa-lean"
              onClick={() =>
                download(
                  name.replace(/\.pdf$/i, '') + '.txt',
                  plainText(text),
                  'text/plain;charset=utf-8',
                )
              }
            >
              <DownloadIcon />
              Download text
            </Btn>
          )}
        </div>
      </div>
      <Feedback error={error} />
      <section
        ref={region}
        aria-label={reading ? 'PDF text' : 'PDF pages'}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users scroll the document independently.
        tabIndex={0}
        onScroll={track}
        className={'ky-pages' + (reading ? ' ky-plain' : '')}
      >
        {numbers.map((n) =>
          reading && text ? (
            <section key={n} className="ky-wrap" aria-label={'Page ' + n}>
              {text[n - 1] || <span className="qa-micro">Page {n} has no selectable text.</span>}
            </section>
          ) : (
            <div key={n} data-page={n} className="ky-page">
              {visible.has(n) && <Draw doc={doc} page={n} caption={name} />}
            </div>
          ),
        )}
      </section>
    </div>
  )
}
