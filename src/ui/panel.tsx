import { Download } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ensure, Problem } from '../shared/errors'
import { call, Feedback, Loading, type Output, useAction, useDesk, useLoad } from './client'
import { FlowPage, Group, Heading } from './packet'
import { Btn, Card, date, Note } from './parts'
import { decode, download, fingerprint } from './records'

type Access = Output<'panelList'>['items'][number]
async function list() {
  // A host can revoke access during pagination. Discard every page and
  // read the current grants once before displaying any document titles.
  try {
    return await currentGrants()
  } catch (e) {
    if (e instanceof Problem && e.code === 'changed') return currentGrants()
    throw e
  }
}
async function currentGrants() {
  const items: Access[] = []
  let after: string | undefined
  let restricted = false
  do {
    const page = await call('panelList', { after })
    restricted ||= page.restricted
    items.push(...page.items)
    after = page.after
  } while (after)
  return { items, restricted }
}
function AccessFile({ x }: { x: Access }) {
  const { pending, error, run } = useAction()
  const [opened, save] = useState(false)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  async function open() {
    const { id, visit, grant, record, size } = x
    const bytes = new Uint8Array(size)
    let sha = '',
      title = ''
    for (let offset = 0; offset < size; ) {
      if (!live.current) return
      const data = await call('panelPart', { id, visit, grant, record, offset })
      const slice = decode(data.data)
      ensure(
        data.size === size && slice.length && (!sha || sha === data.sha),
        'Check access to this version again.',
      )
      sha = data.sha
      title = data.title
      bytes.set(slice, offset)
      offset += slice.length
    }
    ensure((await fingerprint(bytes)) === sha, 'The download was interrupted. Reopen this record.')
    if (!live.current) return
    download(title, bytes)
    save(true)
  }
  return (
    <>
      <Card
        title={x.title}
        sub={'v' + x.version + ' · Through ' + date(x.until)}
        disabled={pending}
        onClick={() => void run(open)}
        right={<Download />}
      />
      <Feedback pending={pending} error={error} />
      {opened && !error && (
        <span role="status" className="qa-micro">
          Download requested. Check your downloads.
        </span>
      )}
    </>
  )
}
export function PanelFiles() {
  const { tick } = useDesk()
  const state = useLoad(list, String(tick))
  const retry = state.retry
  const cb = useRef(retry)
  cb.current = retry
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible') cb.current()
    }
    const t = setInterval(check, 60000)
    document.addEventListener('visibilitychange', check)
    return () => {
      document.removeEventListener('visibilitychange', check)
      clearInterval(t)
    }
  }, [])
  return (
    <FlowPage>
      <Heading
        action={
          <Btn className="qa-lean" onClick={retry}>
            Check access
          </Btn>
        }
      >
        Visit documents
      </Heading>
      {!state.data ? (
        <Loading state={state} label="Checking panel access…" />
      ) : (
        <>
          {state.data.restricted && (
            <Note>
              Some shared files need Confluence access. Ask the host for an authorised copy.
            </Note>
          )}
          {state.data.items.length ? (
            <Group title="Approved evidence">
              {state.data.items.map((x) => (
                <AccessFile key={x.grant + x.record} x={x} />
              ))}
            </Group>
          ) : (
            <Note>
              No visit documents are available. Check with your host that the inspection has started
              and access is still active.
            </Note>
          )}
        </>
      )}
    </FlowPage>
  )
}
