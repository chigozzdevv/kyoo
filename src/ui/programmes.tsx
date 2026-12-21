import { Check, Plus, UploadCloud } from 'lucide-react'
import { useState } from 'react'
import { canPlan, type Member } from '../shared/access'
import {
  disciplines,
  type Offering,
  offeringKey,
  type Programme,
  periodLabel,
  programmeLocations,
  scheduleColumns,
} from '../shared/directory'
import { ensure } from '../shared/errors'
import { requestPath } from '../shared/review'
import { baseRef, fileLabel, labelAt, type RecordInfo, revKey } from '../shared/source'
import { call, Feedback, Loading, type Output, useAction, useDesk, useLoad } from './client'
import { ProgrammeReviews } from './dashboard'
import { AssetChoice, AssetDetails, ImportDirectory } from './importDirectory'
import {
  Back,
  Btn,
  Card,
  Chevron,
  Footer,
  HomeTitle,
  Input,
  Next,
  Note,
  options,
  Pair,
  Screen,
  Section,
  Select,
  Tick,
  Title,
  Who,
} from './parts'
import { Inspect, Lookup, Selected, Upload, uuid } from './records'

type Profile = Output<'programme'>
export function Programmes() {
  const { path, auth } = useDesk()
  const id = path[1]
  if (id === 'import' && canPlan(auth.roles)) return <ImportDirectory />
  if (id && id !== 'add') return <OneProgramme id={id} key={id} />
  return <Directory add={id === 'add' && canPlan(auth.roles)} />
}
function Directory({ add }: { add: boolean }) {
  const { auth } = useDesk()
  const state = useLoad(() => call('directory', {}), 'directory')
  if (!state.data) return <Loading state={state} />
  const { subjects, members } = state.data
  if (add) return <Edit members={members} assets={state.data.assets} />
  const locations = programmeLocations(subjects.map((p) => p.data))
  const heads = new Map(members.map((m) => [m.id, m.name]))
  const showHeads = subjects.some(({ data }) => data.head && heads.has(data.head))
  return (
    <main className="qa-overview qa-arrive">
      <HomeTitle
        action={
          canPlan(auth.roles) ? (
            <div className="ky-actions">
              <Btn to="programmes/import">Import directory</Btn>
              <Btn to="programmes/add" className="qa-b qa-action">
                <Plus /> Add programme
              </Btn>
            </div>
          ) : null
        }
      >
        Programmes
      </HomeTitle>
      <section className="qa-directory qa-faculty">
        {!!subjects.length && (
          <div className="qa-directory-head">
            <span>Programme</span>
            <span>{showHeads ? 'Head of department' : 'Campus'}</span>
          </div>
        )}
        {subjects.map(({ id, data }, i) => (
          <Btn key={id} className="qa-workrow qa-index-row" to={'programmes/' + id}>
            <Pair
              row
              title={
                showHeads ? (
                  <span className="qa-programme-location">
                    {data.name}
                    <span className="qa-micro">{locations[i]}</span>
                  </span>
                ) : (
                  data.name
                )
              }
              sub={showHeads ? heads.get(data.head || '') || 'Unassigned' : locations[i]}
            />
            <Chevron />
          </Btn>
        ))}
        {!subjects.length && <div className="qa-work-empty">No programmes registered yet.</div>}
      </section>
    </main>
  )
}
function Edit({
  profile,
  members,
  assets,
}: {
  profile?: Profile
  members: Member[]
  assets?: boolean
}) {
  const { auth, go, notify, path } = useDesk()
  const { run, error, pending } = useAction()
  const [info, set] = useState<Programme>(
    () =>
      profile?.data || {
        code: '',
        name: '',
        department: '',
        campus: auth.site?.campus || '',
        award: '',
        level: 'Undergraduate',
        aliases: [],
        graduated: 'Unknown',
      },
  )
  const [assetStamp, stamp] = useState(profile?.asset?.changed ? undefined : profile?.asset?.stamp)
  const [anchor, link] = useState(profile?.anchor)
  const [aliases, rename] = useState(info.aliases.join(', '))
  const fields = (k: 'code' | 'name' | 'campus' | 'department' | 'award', label: string) => (
    <Input
      label={label}
      value={info[k]}
      disabled={!!profile && (k === 'code' || k === 'campus')}
      set={(s) => set({ ...info, [k]: s })}
    />
  )
  const contact = (k: 'head' | 'owner' | 'exams', label: string) => (
    <Select
      label={label}
      value={info[k] || ''}
      set={(s) => set({ ...info, [k]: s || undefined })}
      choices={members}
      placeholder="Choose a person"
    />
  )
  const back = profile ? 'programmes/' + profile.id : 'programmes'
  return (
    <Screen>
      <Back to={back}>{profile ? info.name : 'Programmes'}</Back>
      <Title>{profile ? 'Edit programme' : 'Add programme'}</Title>
      <div className="ky-stack">
        {(assets || profile?.assets || info.asset) && (
          <AssetChoice
            existing={!!profile}
            value={info.asset}
            save={(asset, value, fields) => {
              set({ ...info, ...fields, asset })
              stamp(value)
            }}
          />
        )}
        {fields('name', 'Programme name')}
        <div className="ky-grid">
          {fields('code', 'Programme code')}
          {fields('department', 'Department')}
        </div>
        {fields('campus', 'Campus')}
        <div className="ky-grid">
          {fields('award', 'Award')}
          <Select
            label="Level"
            value={info.level}
            set={(v) => set({ ...info, level: v as Programme['level'] })}
            choices={options(['Undergraduate', 'Master’s', 'Doctoral', 'Other'])}
          />
        </div>
        <Input label="Other names and codes, separated by commas" value={aliases} set={rename} />
        <Select
          label="Has the programme graduated students?"
          choices={options(['Unknown', 'Yes', 'No'])}
          value={info.graduated}
          set={(v) => set({ ...info, graduated: v as Programme['graduated'] })}
        />
        <details>
          <summary className="qa-label">Discipline and equivalent titles</summary>
          <p className="qa-hint">
            Include all applicable disciplines, including those known by another name. Kyoo also
            checks the programme title.
          </p>
          <div className="ky-grid">
            {disciplines.map((d) => (
              <Tick
                key={d}
                checked={info.disciplines?.includes(d) ?? false}
                set={(v) =>
                  set({
                    ...info,
                    disciplines: v
                      ? [...(info.disciplines ?? []), d]
                      : (info.disciplines ?? []).filter((x) => x !== d),
                  })
                }
              >
                {d}
              </Tick>
            ))}
          </div>
        </details>
        <Section>Responsible people</Section>
        {contact('head', 'Head of department')}
        {contact('owner', 'Coordinator')}
        {contact('exams', 'Exams officer')}
        {profile?.hasAnchor && !profile.anchor && (
          <Note>A linked source is inaccessible. Saving other changes will keep the link.</Note>
        )}
        <Selected label="Programme page in Confluence" onlyPage value={anchor} set={link} />
        <Feedback error={error} pending={pending} />
        <Footer>
          <Btn to={back}>Cancel</Btn>
          <Next
            disabled={pending}
            icon={Check}
            onClick={() =>
              void run(async () => {
                const data = {
                  ...info,
                  aliases: aliases
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                  anchor: anchor?.ref.page,
                }
                const id = await call('saveProgramme', {
                  op: uuid(),
                  data,
                  id: profile?.id,
                  version: profile?.version ?? 0,
                  assetStamp,
                  clearAnchor: Boolean(profile?.anchor && !anchor),
                })
                go(path[2] === 'review' ? 'new/' + id : 'programmes/' + id, true)
                notify('Programme saved.')
              })
            }
          >
            Save programme
          </Next>
        </Footer>
      </div>
    </Screen>
  )
}
function OneProgramme({ id }: { id: string }) {
  const { path, auth } = useDesk()
  const state = useLoad(() => call('programme', { id }), path.join('/'))
  if (!state.data) return <Loading state={state} />
  const p = state.data
  if (path[2] === 'edit' && canPlan(auth.roles)) return <Edit profile={p} members={p.members} />
  if (path[2] === 'timetable' && auth.roles.includes('reviewer'))
    return path[5] ? <RequestedTimetable profile={p} /> : <Timetable profile={p} />
  if (path[2] === 'records') return <Records profile={p} />
  return <ProfileView profile={p} />
}
export function Courses({ rows }: { rows: Offering[] }) {
  const terms = [...new Set(rows.map(periodLabel))]
  const [v, choose] = useState(terms[0])
  const term = terms.includes(v) ? v : terms[0]
  if (!rows.length)
    return (
      <Note>Attach an approved exam timetable to establish the courses and teaching periods.</Note>
    )
  return (
    <section className="qa-offerings">
      <div className="qa-schedule">
        <h2>{rows.every((r) => r.final) ? 'Final-year courses' : 'Courses'}</h2>
        <Select label="Exam semester" bare value={term} set={choose} choices={options(terms)} />
      </div>
      <div className="qa-directory-head">
        <span>Exam timetable</span>
        <span>{rows.filter((o) => periodLabel(o) === term).length} exams</span>
      </div>
      {rows
        .filter((o) => periodLabel(o) === term)
        .map((o) => (
          <div className="qa-workrow qa-index-row" key={offeringKey(o)}>
            <Pair row title={o.name} sub={o.code} />
            <span className="qa-micro">{o.date ?? o.level}</span>
          </div>
        ))}
    </section>
  )
}
function ProfileView({ profile: p }: { profile: Profile }) {
  const { auth, refresh, notify } = useDesk()
  const { run, pending, error } = useAction()
  const [register, confirm] = useState(false)
  const a = p.data,
    b = 'programmes/' + p.id
  const contacts = [
    ['Head of department', a.head],
    ['Coordinator', a.owner],
    ['Exams officer', a.exams],
  ]
  const [show, inspect] = useState<RecordInfo>()
  return (
    <main className="qa-main qa-profile qa-arrive">
      <div className="qa-topline">
        <Back to="programmes">Programmes</Back>
        {canPlan(auth.roles) && (
          <Btn className="qa-lean" to={b + '/edit'}>
            Edit programme
          </Btn>
        )}
      </div>
      <Title sub={[a.code, a.award, a.department, a.campus].join(' · ')}>{a.name}</Title>
      <div className="qa-contacts">
        {contacts.map(([role, id]) => {
          const m = p.members.find((v) => v.id === id)
          return m && <Who key={role} actor={m} job={role} />
        })}
      </div>
      <section className="qa-agenda">
        <Section
          action={
            <Btn className="qa-lean" to={b + '/records'}>
              Find records
            </Btn>
          }
        >
          Sources
        </Section>
        {p.register && (
          <Card
            title={p.register.record.title}
            sub={
              p.register.location +
              ' · ' +
              (p.register.stale ? 'Source updated' : labelAt(p.register.proof))
            }
            onClick={() =>
              p.register && inspect({ ...p.register.record, ref: baseRef(p.register.proof) })
            }
          />
        )}
        {a.asset &&
          (p.asset ? (
            <details className="ky-detail">
              <summary>
                {p.asset.changed ? 'Assets object changed' : 'Assets · ' + p.asset.key}
              </summary>
              <AssetDetails record={p.asset} />
            </details>
          ) : (
            <Note>Assets is unavailable. The approved profile remains available.</Note>
          ))}
        {!p.hasAnchor &&
          canPlan(auth.roles) &&
          (!register ? (
            <Btn className="qa-lean ky-gap" onClick={() => confirm(true)}>
              <Plus /> Create programme page
            </Btn>
          ) : (
            <div className="ky-stack">
              <Note>
                Create a private Confluence page with the programme name, code and a link to the
                restricted evidence collection. Only you will have access.
              </Note>
              <div className="ky-options">
                <Btn disabled={pending} onClick={() => confirm(false)}>
                  Cancel
                </Btn>
                <Btn
                  disabled={pending}
                  onClick={() =>
                    void run(async () => {
                      await call('createRegister', { id: p.id, version: p.version, op: uuid() })
                      refresh()
                      notify('Programme page linked.')
                    })
                  }
                >
                  Create private page and link records
                </Btn>
              </div>
              <Feedback error={error} pending={pending} />
            </div>
          ))}
        {p.anchor && (
          <Card title={p.anchor.title} sub="Programme page" onClick={() => inspect(p.anchor)} />
        )}
        {p.hasAnchor && !p.anchor && (
          <Note>Programme page unavailable. Ask for access or update the link.</Note>
        )}
        {p.timetables.map((s) =>
          s.record ? (
            <Card
              key={revKey(s.record.ref)}
              title={fileLabel(s.record.title)}
              sub={
                labelAt(s.proof) +
                ' · ' +
                s.rows.length +
                ' exams · ' +
                (s.stale ? 'Source changed' : 'Approved')
              }
              onClick={() => inspect({ ...s.record, ref: baseRef(s.proof) })}
            />
          ) : (
            <Note key={s.index}>A timetable is inaccessible. Restore access to its source.</Note>
          ),
        )}
        {show && (
          <Inspect
            key={revKey(show.ref)}
            source={show.ref}
            history
            close={() => inspect(undefined)}
          />
        )}
        {auth.roles.includes('reviewer') && (
          <Btn className="qa-lean ky-gap" to={b + '/timetable'}>
            <Plus /> Add or revise timetable
          </Btn>
        )}
      </section>
      <ProgrammeReviews id={p.id} />
      <Courses rows={p.timetables.flatMap((s) => (s.rows && !s.stale ? s.rows : []))} />
    </main>
  )
}
function Records({ profile }: { profile: Profile }) {
  const [file, show] = useState<RecordInfo>()
  const [queue, saved] = useState<RecordInfo[]>([])
  return (
    <Screen>
      <Back to={'programmes/' + profile.id}>{profile.data.name}</Back>
      <Title>Find records</Title>
      {file ? (
        <Inspect source={file.ref} close={() => show(undefined)} />
      ) : (
        <Lookup anchor={profile.anchor?.ref} onSelect={show} upload={false} />
      )}
      {!file && (
        <Upload multiple label="Upload files" onSelect={(r) => saved((old) => [r, ...old])} />
      )}
      <div>
        {queue.map((r) => (
          <Card
            key={revKey(r.ref)}
            title={fileLabel(r.title)}
            sub={labelAt(r.ref)}
            onClick={() => show(r)}
          />
        ))}
      </div>
    </Screen>
  )
}
function RequestedTimetable({ profile }: { profile: Profile }) {
  const { path } = useDesk()
  const [, , , id, work, item] = path
  const state = useLoad(async () => {
    const d = await call('requestDetail', { id, work })
    const i = d.items.find((i) => i.need.id === item)
    const file = i?.candidate
    ensure(
      d.programme === profile.id &&
        i?.need.kind === 'baseline' &&
        file &&
        !file.stale &&
        !i.ready &&
        !i.rounds.at(-1)?.review,
      'Check the current request and programme first.',
    )
    const rows = await call('reviewSchedule', { id: profile.id, source: baseRef(file.proof) })
    return { rows, file: file.record }
  }, path.join('/'))
  const back = requestPath(id, work) + '/entry/' + item
  if (!state.data)
    return (
      <Screen>
        <Back to={back}>Review timetable</Back>
        <Loading state={state} />
      </Screen>
    )
  return <Timetable profile={profile} initial={state.data} returnPath={back} />
}
function Timetable({
  profile: p,
  initial,
  returnPath,
}: {
  profile: Profile
  initial?: { rows: Output<'reviewSchedule'>; file: RecordInfo }
  returnPath?: string
}) {
  const { go, notify } = useDesk()
  const [source, pick] = useState<RecordInfo | undefined>(initial?.file)
  const [rows, review] = useState<Output<'reviewSchedule'> | undefined>(initial?.rows)
  const [confirmed, confirm] = useState(false)
  const [reason, reasoning] = useState('')
  const { run, pending, error, warn } = useAction()
  const back = returnPath || 'programmes/' + p.id
  function choose(r: RecordInfo) {
    pick(r)
    review(undefined)
    confirm(false)
    reasoning('')
    void run(async () => review(await call('reviewSchedule', { id: p.id, source: r.ref })))
  }
  return (
    <Screen>
      <Back to={back}>{p.data.name}</Back>
      <Title>Exam timetable</Title>
      {!source && (
        <details className="ky-detail">
          <summary>Timetable format</summary>
          <Note icon={UploadCloud}>
            Confluence table, CSV or XLSX. The last three columns are optional.
          </Note>
          <p className="qa-hint">{scheduleColumns.join(' · ')}</p>
        </details>
      )}
      {source ? (
        <div className="ky-stack">
          <Card title={fileLabel(source.title)} sub={labelAt(source.ref)} />
          {initial ? (
            <Inspect source={source.ref} />
          ) : (
            <Btn
              className="qa-lean"
              disabled={pending}
              onClick={() => {
                pick(undefined)
                review(undefined)
                warn('')
              }}
            >
              Choose a different timetable
            </Btn>
          )}
        </div>
      ) : (
        <Lookup onSelect={choose} anchor={p.anchor?.ref} />
      )}
      {rows && source && (
        <>
          <Section>
            {rows.rows.length} exams across {new Set(rows.rows.map(periodLabel)).size} semesters
          </Section>
          {rows.skipped > 0 && (
            <Note>{rows.skipped} rows belong to other programmes and will be excluded.</Note>
          )}
          {rows.replacing > 0 && (
            <Note>
              This replaces the current timetable. Open reviews will need to check the affected
              courses again.
            </Note>
          )}
          <Courses rows={rows.rows} />
          <Input label="Approval reference or authority" value={reason} set={reasoning} />
          <Tick checked={confirmed} set={confirm}>
            I checked the source and confirm these are the official exam periods and courses for{' '}
            {p.data.name}.
          </Tick>
          <Footer>
            <Btn to={back}>Cancel</Btn>
            <Next
              icon={Check}
              disabled={pending || !confirmed || !reason.trim()}
              onClick={() =>
                void run(async () => {
                  ensure(confirmed, 'Confirm this schedule first.')
                  const result = await call('acceptSchedule', {
                    id: p.id,
                    source: source.ref,
                    version: rows.version,
                    op: uuid(),
                    sha: rows.proof.sha,
                    confirmed: true,
                    reason,
                  })
                  go(back, true)
                  notify(result.count + ' scheduled exams confirmed.')
                })
              }
            >
              Approve timetable
            </Next>
          </Footer>
        </>
      )}
      <Feedback error={error} pending={pending} />
    </Screen>
  )
}
