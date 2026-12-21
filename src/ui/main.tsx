import { view } from '@forge/bridge'
import { BookOpen, Files, Inbox, Landmark, LayoutGrid, ListChecks, Menu, X } from 'lucide-react'
import { Component, lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { academic, roleLabels } from '../shared/access'
import { Context, call, external, history, Loading, useDesk, useLoad } from './client'
import { Library } from './dashboard'
import { Checklist } from './evidence'
import { fitFrame } from './frame'
import { campus, logo } from './illustration'
import { Btn, HomeTitle, Note, Screen, Title, Who } from './parts'
import { New } from './planning'
import { Requests, useTasks, WorkspaceHome } from './requests'
import { Standards } from './standards'
import './kyoo.css'
import './extra.css'

const Submissions = lazy(() => import('./submissions').then((m) => ({ default: m.Submissions })))
const Setup = lazy(() => import('./setup').then((m) => ({ default: m.Setup })))
const Programmes = lazy(() => import('./programmes').then((m) => ({ default: m.Programmes })))
const PanelFiles = lazy(() => import('./panel').then((m) => ({ default: m.PanelFiles })))

class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Screen>
        <Title>Page unavailable</Title>
        <Note>Reload Kyoo and check the latest saved version before retrying an action.</Note>
        <Btn onClick={() => window.location.reload()}>Reload Kyoo</Btn>
      </Screen>
    )
  }
}
const links = [
  ['overview', 'Overview', LayoutGrid],
  ['programmes', 'Programmes', Landmark],
  ['checklists', 'Checklists', ListChecks],
  ['requests', 'Requests', Inbox],
  ['submissions', 'Submissions', Files],
  ['standards', 'Standards', BookOpen],
] as const
function Layout({ children, count = 0 }: { children: ReactNode; count?: number }) {
  const { auth, path, go } = useDesk()
  const [open, toggle] = useState(false)
  const menu = useRef<HTMLButtonElement>(null)
  const current = path[0] === 'new' ? 'checklists' : path[0] || 'overview'
  const user = (
    <Who
      actor={auth.actor}
      job={auth.position ?? roleLabels[auth.roles[0]] ?? 'Site administrator'}
      self
    />
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: close on path changes including browser navigation
  useEffect(() => {
    toggle(false)
  }, [path.join('/')])
  return (
    <div className="qa-studio">
      <aside
        className="qa-rail"
        onKeyDown={(e) => {
          if (open && e.key === 'Escape') {
            toggle(false)
            menu.current?.focus()
          }
        }}
      >
        <div className="qa-railhead">
          <Btn
            className="qa-brand"
            to="overview"
            aria-label={'Kyoo home, ' + (auth.site?.name ?? 'University setup')}
          >
            {logo}
            <span className="qa-wordmark">
              <span>Kyoo</span>
              <span className="qa-institution">{auth.site?.name ?? 'University setup'}</span>
            </span>
          </Btn>
          <button
            ref={menu}
            type="button"
            className="qa-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-controls="qa-drawer"
            aria-expanded={open}
            onClick={() => toggle(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
        <div id="qa-drawer" className={'qa-drawer' + (open ? ' qa-open' : '')}>
          <nav className="qa-navigate" aria-label="Workspace">
            {auth.site ? (
              links
                .filter(
                  ([id]) =>
                    academic(auth.roles) ||
                    id === 'overview' ||
                    (auth.roles.includes('contributor') && id === 'requests') ||
                    (auth.roles.includes('editor') && id === 'standards') ||
                    (auth.roles.includes('panel') && id === 'submissions'),
                )
                .map(([id, title, Icon]) => (
                  <Btn
                    key={id}
                    className="qa-item"
                    aria-label={title}
                    aria-current={id === current ? 'page' : undefined}
                    onClick={() => {
                      toggle(false)
                      go(id)
                    }}
                  >
                    <Icon />
                    <span>{title}</span>
                    {id === 'requests' && count > 0 && <span className="qa-tally">{count}</span>}
                  </Btn>
                ))
            ) : (
              <Btn className="qa-item" to="setup" aria-current="page">
                <Landmark />
                <span>University setup</span>
              </Btn>
            )}
          </nav>
          <div className="qa-railfoot">
            {campus}
            {auth.admin ? (
              <Btn to="setup" title="University settings" className="qa-identity">
                {user}
              </Btn>
            ) : (
              <div className="qa-identity">{user}</div>
            )}
          </div>
        </div>
      </aside>
      <div className="qa-work">
        <PageBoundary key={current}>
          <Suspense fallback={<span role="status">Opening workspace…</span>}>{children}</Suspense>
        </PageBoundary>
      </div>
    </div>
  )
}
function Workspace() {
  const { auth, path, origin, refresh } = useDesk()
  const home = !path[0] || path[0] === 'overview'
  const inbox = path[0] === 'requests' && !path[1]
  const participant = academic(auth.roles) || auth.roles.includes('contributor')
  const tasks = useTasks(!!auth.site && participant && (home || inbox), home)
  if (!auth.connected)
    return (
      <Screen>
        <Title>Connect Jira</Title>
        <Note>
          Ask your site administrator to connect Jira to this Kyoo installation. Open Manage apps in
          Confluence and choose Kyoo, then connect Jira on this site.
        </Note>
        <Btn onClick={() => void external(origin + '/wiki/plugins/servlet/upm')}>Manage apps</Btn>
        <Btn onClick={refresh}>Check connection</Btn>
      </Screen>
    )
  if ((!auth.site || path[0] === 'setup') && auth.admin)
    return (
      <Layout>
        <Setup />
      </Layout>
    )
  if (!auth.site || !auth.roles.length)
    return (
      <Screen>
        <Title>University access</Title>
        <Note>
          Ask your site administrator to complete university setup and assign your Atlassian account
          a Kyoo role.
        </Note>
        <Btn onClick={refresh}>Check access</Btn>
      </Screen>
    )
  if (
    (path[0] === 'standards' || (home && !participant)) &&
    (academic(auth.roles) || auth.roles.includes('editor'))
  )
    return (
      <Layout>
        <Standards key={path.join('/')} />
      </Layout>
    )
  if (
    auth.roles.includes('panel') &&
    !academic(auth.roles) &&
    (path[0] === 'submissions' || (home && !participant))
  )
    return (
      <Layout>
        <PanelFiles />
      </Layout>
    )
  if (participant && path[0] === 'requests')
    return (
      <Layout count={tasks.count}>
        <Requests tasks={tasks} />
      </Layout>
    )
  if (participant && home)
    return (
      <Layout count={tasks.count}>
        <WorkspaceHome tasks={tasks} />
      </Layout>
    )
  if (academic(auth.roles)) {
    if (path[0] === 'new' && auth.roles.includes('lead'))
      return (
        <Layout>
          <New />
        </Layout>
      )
    if (path[0] === 'submissions')
      return (
        <Layout>
          <Submissions />
        </Layout>
      )
    if (path[0] === 'checklists') return <Layout>{path[1] ? <Checklist /> : <Library />}</Layout>
  }
  if (path[0] === 'programmes' && academic(auth.roles))
    return (
      <Layout>
        <Programmes />
      </Layout>
    )
  return (
    <Layout>
      <main className="qa-overview qa-arrive">
        <HomeTitle>Access unavailable</HomeTitle>
        <Note>
          Check the link and your university role. A coordinator can help you restore access.
        </Note>
        {auth.roles.includes('contributor') ? (
          <Btn to="requests">Go to requests</Btn>
        ) : (
          <Btn to="overview">Back to overview</Btn>
        )}
        {auth.admin && (
          <Btn to="setup" className="qa-lean">
            University settings
          </Btn>
        )}
      </main>
    </Layout>
  )
}
type History = Awaited<ReturnType<typeof history>>
function Unsaved({ stay, discard }: { stay: () => void; discard: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current
    d?.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog ref={dialog} className="ky-confirm" aria-labelledby="unsaved-title" onCancel={stay}>
      <h2 id="unsaved-title">Leave without saving?</h2>
      <p>Changes on this screen have not been saved. Stay to finish your work.</p>
      <div className="ky-actions">
        <Btn onClick={stay}>Stay</Btn>
        <Btn className="qa-subtle" onClick={discard}>
          Discard changes
        </Btn>
      </div>
    </dialog>
  )
}
function App() {
  useEffect(fitFrame, [])
  const [path, setPath] = useState('')
  const block = useRef(new Set<symbol>())
  const [leaving, leave] = useState<string>()
  const currentPath = useRef(path)
  currentPath.current = path
  const [tick, inc] = useState(0)
  const [notice, notify] = useState('')
  const [connection, attach] = useState<{ h?: History; origin: string }>()
  const state = useLoad(async () => {
    const [auth, info, h] = await Promise.all([
      call('welcome', {}),
      view.getContext(),
      history().catch(() => undefined),
    ])
    if (!connection) {
      attach({ h, origin: new URL(info.siteUrl).origin })
      setPath(h?.location.pathname || '/overview')
    }
    return auth
  }, String(tick))
  useEffect(
    () =>
      connection?.h?.listen((loc) => {
        if (loc.pathname !== currentPath.current && block.current.size) {
          leave(loc.pathname)
          connection?.h?.replace(currentPath.current)
          return
        }
        setPath(loc.pathname)
      }),
    [connection],
  )
  useEffect(() => {
    const check = (event: BeforeUnloadEvent) => {
      if (block.current.size) {
        event.preventDefault()
        event.returnValue = true
      }
    }
    window.addEventListener('beforeunload', check)
    return () => window.removeEventListener('beforeunload', check)
  }, [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: each route change resets keyboard focus
  useEffect(() => {
    window.scrollTo(0, 0)
    const before = document.activeElement
    const focusTitle = () => {
      const heading = document.querySelector('h1')
      if (!heading) return false
      // A page may finish fetching after the user moves to another control.
      if (document.activeElement === before || document.activeElement === document.body) {
        heading.setAttribute('tabindex', '-1')
        heading.focus({ preventScroll: true })
        // Confluence may be the scrolling container outside the Forge iframe.
        heading.closest('main')?.scrollIntoView({ block: 'start' })
      }
      return true
    }
    if (focusTitle()) return
    const observer = new MutationObserver(() => {
      if (focusTitle()) observer.disconnect()
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [path])
  useEffect(() => {
    if (notice) {
      const id = setTimeout(() => notify(''), 6000)
      return () => clearTimeout(id)
    }
  }, [notice])
  if (!connection || !state.data) return <Loading state={state} />
  function go(target: string, replace = false) {
    const next = '/' + target.replace(/^\/+/, '')
    if (next === path) return
    if (block.current.size) {
      leave(next)
      return
    }
    currentPath.current = next
    if (replace) connection?.h?.replace(next)
    else connection?.h?.push(next)
    setPath(next)
    notify('')
  }
  return (
    <Context.Provider
      value={{
        auth: state.data,
        block,
        path: path.split('/').filter(Boolean),
        go,
        refresh: () => inc((n) => n + 1),
        notify,
        tick,
        origin: connection.origin,
      }}
    >
      {notice && (
        <div className="ky-message" role="status">
          {notice}
          <Btn className="qa-lean" aria-label="Dismiss" onClick={() => notify('')}>
            <X />
          </Btn>
        </div>
      )}
      {leaving && (
        <Unsaved
          stay={() => leave(undefined)}
          discard={() => {
            block.current.clear()
            leave(undefined)
            go(leaving)
          }}
        />
      )}
      <Workspace />
    </Context.Provider>
  )
}
const root = document.getElementById('qa-ui')
if (root) createRoot(root).render(<App />)
