import { ArrowUpRight, Check, Plus, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  assistedReadingModel,
  dailyModelLimit,
  localPerson,
  modelHoldUSD,
  modelLimitUSD,
  type Person,
  type Role,
  roleLabels,
  type Settings,
  type Check as Status,
} from '../shared/access'
import { Problem } from '../shared/errors'
import {
  call,
  external,
  Feedback,
  Loading,
  type Output,
  useAction,
  useDesk,
  useLoad,
} from './client'
import { CheckHistory } from './notifications'
import {
  Back,
  Btn,
  Card,
  Footer,
  Input,
  Next,
  Note,
  Screen,
  Section,
  Select,
  Tick,
  Title,
  Who,
} from './parts'
export function Setup() {
  const { tick } = useDesk()
  const state = useLoad(() => call('setup', {}), String(tick))
  return state.data ? <Configure data={state.data} /> : <Loading state={state} />
}
function Configure({ data: initial }: { data: Output<'setup'> }) {
  const [data, setData] = useState(initial)
  const [pageOp] = useState(() => crypto.randomUUID())
  const { auth, refresh, go, origin, notify } = useDesk()
  const [cfg, set] = useState<Settings>(
    () =>
      data.settings ?? {
        name: '',
        campus: '',
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        sessions: [],
        spaces: [],
        home: '',
        project: '',
        issueType: '',
        closedTransition: '',
        members: [{ ...auth.actor, roles: ['lead'] }],
        separate: true,
        retention: 7,
        ai: false,
        graphQuery: '',
        assets: '',
      },
  )
  const [space, selectSpace] = useState(cfg.homeSpace ?? cfg.spaces[0] ?? '')
  const [title, searchTitle] = useState('')
  const [query, search] = useState('')
  const [statuses, checked] = useState<Status[]>([])
  const [people, found] = useState<Output<'people'>>([])
  const [selected, pick] = useState<Person>()
  const [filter, apply] = useState('')
  const { error, pending, run, warn } = useAction()
  function update(p: Partial<Settings>) {
    set((prev) => ({ ...prev, ...p }))
    warn('')
    checked([])
  }
  const types = useLoad(
    () => (cfg.project ? call('types', { project: cfg.project }) : Promise.resolve([])),
    cfg.project,
  )
  const pages = useLoad(
    () => (space ? call('pages', { space, title: filter }) : Promise.resolve([])),
    space + ' ' + filter,
  )
  const zones = useMemo(
    () =>
      [...new Set([cfg.zone, 'UTC', ...Intl.supportedValuesOf('timeZone')])]
        .sort()
        .map((name) => ({ name, id: name })),
    [cfg.zone],
  )
  const change = (i: number, role: Role, yes: boolean) =>
    update({
      members: cfg.members.map((m, j) =>
        j === i ? { ...m, roles: yes ? [...m.roles, role] : m.roles.filter((r) => r !== role) } : m,
      ),
    })
  function editProfile(i: number, key: 'alias' | 'position', value: string) {
    update({
      members: cfg.members.map((m, j) =>
        j === i ? { ...m, [key]: value.trim() ? value : undefined } : m,
      ),
    })
  }
  function save(finish: boolean) {
    void run(async () => {
      if (!cfg.name || !cfg.campus)
        throw new Problem('Enter a university name and a campus or office.')
      if (!cfg.spaces.length || !space || !cfg.home)
        throw new Problem('Choose at least one source space and a restricted page for uploads.')
      if (!cfg.project || !cfg.issueType)
        throw new Problem('Choose a Jira project and the work type to use for requests.')
      if (cfg.members.some((m) => !m.roles.length))
        throw new Problem('Assign at least one role to each person, or remove them from setup.')
      if (!finish) {
        checked(await call('check', cfg))
        return
      }
      await call('configure', { settings: cfg, version: data.version, op: crypto.randomUUID() })
      go('overview', true)
      refresh()
      notify('University settings saved.')
    })
  }
  if (selected)
    return (
      <Screen>
        <Back
          disabled={pending}
          onClick={() => {
            pick(undefined)
            warn('')
          }}
        >
          University settings
        </Back>
        <Title>Grant contributor access</Title>
        <Card title={selected.name} icon={<ShieldCheck />} sub={selected.id} />
        <Note>
          Contributor only. This person can respond to assigned requests. This grants no review,
          planning, submission, administration or Confluence page permissions. Other settings stay
          unchanged.
        </Note>
        <Feedback error={error} pending={pending} />
        <Footer>
          <Btn
            disabled={pending}
            onClick={() => {
              pick(undefined)
              warn('')
            }}
          >
            Cancel
          </Btn>
          <Next
            disabled={pending}
            icon={Check}
            onClick={() =>
              void run(async () => {
                const result = await call('addContributor', {
                  account: selected.id,
                  version: data.version,
                  op: crypto.randomUUID(),
                })
                const previous = data.settings
                setData({
                  ...data,
                  settings: previous
                    ? { ...previous, members: [...previous.members, result.member] }
                    : previous,
                  version: result.version,
                })
                update({ members: [...cfg.members, result.member] })
                found([])
                search('')
                pick(undefined)
                notify(result.member.name + ' has contributor access only.')
              })
            }
          >
            Grant contributor access only
          </Next>
        </Footer>
      </Screen>
    )
  return (
    <Screen>
      {auth.site && <Back to="overview">Overview</Back>}
      <Title sub="Connect this site to the records Academic Planning uses.">
        {auth.site ? 'University settings' : 'Set up your university'}
      </Title>
      <div className="ky-stack">
        <Input
          label="University name"
          value={cfg.name}
          set={(name) => update({ name })}
          autoComplete="organization"
        />
        <div className="ky-grid">
          <Input
            label="Campus or university-wide office"
            value={cfg.campus}
            set={(campus) => update({ campus })}
          />
          <Select
            label="Time zone"
            choices={zones}
            value={cfg.zone}
            set={(zone) => update({ zone })}
          />
        </div>
      </div>
      <div className="ky-stack">
        <Section
          action={
            <Btn
              className="qa-lean"
              onClick={() => {
                void external(origin + '/wiki/spaces')
              }}
            >
              Open Confluence <ArrowUpRight />
            </Btn>
          }
        >
          Evidence sources
        </Section>
        <p className="qa-hint">
          Choose the spaces to search. Access to each record still depends on the person opening it.
        </p>
        <div>
          {!data.spaces.length && (
            <Note>
              No accessible spaces. Create one in Confluence, then refresh the connections.
            </Note>
          )}
          {data.spaces.map((s) => (
            <Tick
              key={s.id}
              checked={cfg.spaces.includes(s.id)}
              set={(yes) => {
                const spaces = yes ? [...cfg.spaces, s.id] : cfg.spaces.filter((i) => i !== s.id)
                const removeHome = !spaces.includes(space)
                if (removeHome) selectSpace(spaces[0] || '')
                update({ spaces, ...(removeHome ? { home: '', homeSpace: spaces[0] } : {}) })
              }}
            >
              {s.name} · {s.key}
            </Tick>
          ))}
        </div>
        {cfg.spaces.length > 0 && (
          <>
            <Select
              label="Storage space"
              value={space}
              set={(id) => {
                selectSpace(id)
                update({ home: '', homeSpace: id })
                apply('')
                searchTitle('')
              }}
              choices={data.spaces.filter((s) => cfg.spaces.includes(s.id))}
            />
            <div className="ky-inline">
              <Input label="Find a page by its exact title" value={title} set={searchTitle} />
              <Btn
                onClick={() => {
                  apply(title.trim())
                  pages.retry()
                }}
              >
                Find page
              </Btn>
            </div>
            <Select
              label="Restricted page for uploads and approved copies"
              value={cfg.home}
              placeholder="Choose a restricted page"
              set={(home) => update({ home, homeSpace: space })}
              choices={[
                ...(pages.data ?? []).map((p) => ({ id: p.id, name: p.title })),
                ...(cfg.home && !pages.data?.some((p) => p.id === cfg.home)
                  ? [{ id: cfg.home, name: 'Saved page · ' + cfg.home }]
                  : []),
              ]}
            />
            <Feedback error={pages.error} />
            <div className="ky-space">
              <Btn
                disabled={pending || !space}
                onClick={() =>
                  void run(async () => {
                    const p = await call('createHome', { space, op: pageOp })
                    searchTitle(p.title)
                    apply(p.title)
                    update({ home: p.id, homeSpace: space })
                    pages.retry()
                    notify('Restricted page ready. Only you can access it.')
                  })
                }
              >
                <Plus /> Create a page only I can access
              </Btn>
              {cfg.home && (
                <Btn
                  className="qa-lean"
                  onClick={() =>
                    void external(origin + '/wiki/pages/viewpage.action?pageId=' + cfg.home)
                  }
                >
                  Open page <ArrowUpRight />
                </Btn>
              )}
            </div>
            <Note icon={ShieldCheck}>
              In Confluence, limit viewing to named leads, reviewers and authorised officers.
              Include yourself. Kyoo checks restrictions before every upload.
            </Note>
          </>
        )}
      </div>
      <div className="ky-stack">
        <Section
          action={
            <Btn
              className="qa-lean"
              onClick={() => {
                void external(origin + '/jira/projects')
              }}
            >
              Open Jira <ArrowUpRight />
            </Btn>
          }
        >
          Department requests
        </Section>
        <div className="ky-grid">
          <Select
            label="Jira project"
            choices={data.projects.map((p) => ({ id: p.key, name: p.name + ' · ' + p.key }))}
            value={cfg.project}
            set={(project) => update({ project, issueType: '' })}
            placeholder="Choose a project"
          />
          <Select
            label="Work type"
            choices={types.data ?? []}
            value={cfg.issueType}
            set={(issueType) => update({ issueType })}
            placeholder="Choose a work type"
          />
        </div>
        <Feedback error={types.error} />
        <Select
          label="Space for restricted department replies"
          choices={data.spaces}
          placeholder="Use storage space"
          value={cfg.responseSpace ?? ''}
          set={(id) => update({ responseSpace: id || undefined })}
        />
        <p className="qa-hint">
          The contributor needs permission to create a page here. Replies are restricted to the
          contributor and assigned review team.
        </p>
        <Input
          label="Completion transition name, if required"
          value={cfg.closedTransition}
          set={(closedTransition) => update({ closedTransition })}
        />
        <p className="qa-hint">
          Leave blank to use the single available transition to Done. Only accepted or withdrawn
          requests can close.
        </p>
        <Btn
          className="qa-lean"
          disabled={pending}
          onClick={() =>
            void run(async () => {
              const latest = await call('setup', {})
              if (latest.version !== data.version)
                throw new Problem(
                  'Another administrator updated settings. Reopen settings to compare your changes.',
                )
              setData(latest)
              pages.retry()
              types.retry()
              checked([])
              notify('Connections refreshed.')
            })
          }
        >
          Refresh connections
        </Btn>
      </div>
      <div className="ky-stack">
        <Section>People and roles</Section>
        {cfg.members.map((m, i) => (
          <fieldset key={m.id} className="ky-member">
            <legend>{m.name}</legend>
            <div className="ky-space">
              <Who
                actor={localPerson(m, m)}
                job={m.position ?? m.roles.map((r) => roleLabels[r]).join(' · ')}
              />
              <Btn
                className="qa-lean"
                onClick={() => update({ members: cfg.members.filter((n) => n.id !== m.id) })}
              >
                Remove
              </Btn>
            </div>
            <details>
              <summary>Edit Kyoo profile</summary>
              <div className="ky-grid">
                <Input
                  label="Name in Kyoo"
                  maxLength={80}
                  placeholder={m.name}
                  value={m.alias ?? ''}
                  set={(value) => editProfile(i, 'alias', value)}
                />
                <Input
                  label="Job title"
                  maxLength={80}
                  value={m.position ?? ''}
                  set={(value) => editProfile(i, 'position', value)}
                />
              </div>
            </details>
            <div className="ky-options">
              {(Object.keys(roleLabels) as Role[]).map((r) => (
                <Tick key={r} checked={m.roles.includes(r)} set={(yes) => change(i, r, yes)}>
                  {roleLabels[r]}
                </Tick>
              ))}
            </div>
          </fieldset>
        ))}
        <div className="ky-inline">
          <Input
            label="Find an Atlassian user"
            value={query}
            set={(q) => {
              search(q)
              found([])
            }}
          />
          <Btn
            disabled={pending || query.trim().length < 2}
            onClick={() =>
              void run(async () => {
                const hits = await call('people', { query })
                found(hits)
                if (!hits.length)
                  warn(
                    'No matching Atlassian users. Check the user’s Jira access and your directory search permission.',
                  )
              })
            }
          >
            Search
          </Btn>
        </div>
        {people.length > 0 && people.every((p) => cfg.members.some((m) => m.id === p.id)) && (
          <Note>Everyone matching your search already has a role above.</Note>
        )}
        {people
          .filter((p) => !cfg.members.some((m) => m.id === p.id))
          .map((p) => (
            <Card
              key={p.id}
              title={p.name}
              sub={data.settings ? 'Add as contributor' : 'Add to university'}
              icon={<Plus />}
              onClick={() => {
                if (data.settings) {
                  warn('')
                  pick(p)
                  return
                }
                update({ members: [...cfg.members, { ...p, roles: ['contributor'] }] })
                found([])
                search('')
              }}
            />
          ))}
        <Tick checked={cfg.separate} set={(separate) => update({ separate })}>
          Require a different reviewer for evidence a contributor supplies
        </Tick>
      </div>
      <div className="ky-stack">
        <Section
          action={
            <Btn
              className="qa-lean"
              onClick={() => update({ sessions: [...cfg.sessions, { name: '', terms: [] }] })}
            >
              <Plus /> Add session
            </Btn>
          }
        >
          Academic sessions
        </Section>
        {cfg.sessions.map((s, i) => {
          const edit = (p: Partial<typeof s>) =>
            update({ sessions: cfg.sessions.map((q, j) => (i === j ? { ...s, ...p } : q)) })
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: names are editable and all controls are fully controlled
            <div key={i} className="ky-stack">
              <div className="ky-inline">
                <Input label="Academic session" value={s.name} set={(name) => edit({ name })} />
                <Btn onClick={() => update({ sessions: cfg.sessions.filter((_, j) => i !== j) })}>
                  Remove session
                </Btn>
              </div>
              {s.terms.map((t, j) => {
                const term = (p: Partial<typeof t>) =>
                  edit({ terms: s.terms.map((v, k) => (k === j ? { ...v, ...p } : v)) })
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: controlled semester fields have editable names
                  <div className="ky-grid" key={j}>
                    <Input label="Semester" value={t.name} set={(name) => term({ name })} />
                    <Input
                      label="Starts"
                      type="date"
                      value={t.start}
                      set={(start) => term({ start })}
                    />
                    <Input label="Ends" type="date" value={t.end} set={(end) => term({ end })} />
                    <Btn
                      className="qa-lean"
                      onClick={() => edit({ terms: s.terms.filter((_, k) => j !== k) })}
                    >
                      Remove semester
                    </Btn>
                  </div>
                )
              })}
              <Btn
                className="qa-lean"
                onClick={() => edit({ terms: [...s.terms, { name: '', start: '', end: '' }] })}
              >
                Add semester
              </Btn>
            </div>
          )
        })}
      </div>
      <div className="ky-stack">
        <Section>Processing and retention</Section>
        <Input
          label="Retention after the final decision, in years"
          type="number"
          min={1}
          max={100}
          value={cfg.retention}
          set={(n) => update({ retention: Number(n) })}
        />
        <span className="qa-hint">
          Kyoo flags records for review after this period and keeps them while obligations remain
          open. It never deletes evidence or decision history automatically.
        </span>
        <Tick checked={cfg.ai} set={(ai) => update({ ai })}>
          Allow approved records to be processed by Forge-hosted AI
        </Tick>
        <span className="qa-hint">
          {assistedReadingModel.name} · {data.budget.today} of {dailyModelLimit} attempts today
          (UTC). Kyoo limits this installation to ${modelLimitUSD} in cumulative model use at listed
          rates. ${(Math.floor(data.budget.available * 100) / 100).toFixed(2)} available.
          {data.budget.reserved > 0 && (
            <> ${data.budget.reserved.toFixed(2)} reserved for pending or unmetered calls.</>
          )}{' '}
          Each paid request needs at least ${modelHoldUSD.toFixed(2)} available. Reading sources and
          entering answers manually use no AI.{' '}
          <Btn
            className="qa-lean"
            onClick={() =>
              void external(
                'https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/',
              )
            }
          >
            Forge AI pricing <ArrowUpRight />
          </Btn>
        </span>
        <Input
          label="Registered Teamwork Graph query key, if configured"
          value={cfg.graphQuery}
          set={(graphQuery) => update({ graphQuery })}
        />
        <Input
          label="Jira Service Management Assets workspace ID, if connected"
          value={cfg.assets}
          set={(assets) => update({ assets })}
        />
      </div>
      {initial.settings && <CheckHistory />}
      {statuses.map((s) => (
        <Note
          key={s.label + s.message}
          icon={s.ok ? Check : TriangleAlert}
          tone={s.ok ? 'qa-ok' : 'qa-issue'}
        >
          {s.label} · {s.message}
        </Note>
      ))}
      <Feedback error={error} pending={pending} />
      <Footer>
        <Btn disabled={pending} onClick={() => save(false)}>
          Test connections
        </Btn>
        <Next icon={Check} disabled={pending} onClick={() => save(true)}>
          Save settings
        </Next>
      </Footer>
    </Screen>
  )
}
