import { ChevronLeft, ChevronRight, Download as DownloadIcon } from 'lucide-react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { certification } from '../forms/nuc'
import type { Box } from '../forms/schema'
import { ensure, Problem } from '../shared/errors'
import { type Proof, revKey } from '../shared/source'
import { Feedback, message, useAction } from './client'
import { Btn, Select } from './parts'
import { download, exactBytes } from './records'

type PdfProps = { proof: Proof; page: number; caption: string; region?: Box; children?: ReactNode }
export function Pdf({ proof, page, caption, region, children }: PdfProps) {
  const [tick, retry] = useState(0)
  return (
    <OpenPdf
      retry={() => retry((n) => n + 1)}
      key={revKey(proof) + proof.sha + tick}
      {...{ proof, page, caption, region }}
    >
      {children}
    </OpenPdf>
  )
}
function OpenPdf({
  proof,
  page,
  caption,
  region,
  children,
  retry,
}: PdfProps & { retry: () => void }) {
  const [doc, set] = useState<PDFDocumentProxy>()
  const [error, issue] = useState('')
  const value = useRef(proof)
  useEffect(() => {
    let current = true
    let task: PDFDocumentLoadingTask | undefined
    const open = async () => {
      issue('')
      set(undefined)
      const [lib, bytes] = await Promise.all([import('pdfjs-dist'), exactBytes(value.current)])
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
  }, [])
  if (error)
    return (
      <Feedback error={error}>
        <Btn onClick={retry} className="qa-lean">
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
  return (
    <Draw key={page + '|' + region?.join()} {...{ doc, page, caption, region }}>
      {children}
    </Draw>
  )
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
  const [page, show] = useState(1)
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
        <Download name={name} proof={proof} />
      </div>
      <div className="ky-pdf-compare">
        <div>
          {other && <span className="qa-hint">Approved copy</span>}
          <Pdf proof={proof} page={page} caption={name} />
        </div>
        {other && (
          <div>
            <span className="qa-hint">Signed copy</span>
            <Pdf proof={other} page={page} caption="Signed copy" />
          </div>
        )}
      </div>
    </div>
  )
}
