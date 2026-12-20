import {
  BookOpen,
  ChevronRight,
  History,
  Info,
  Landmark,
  Library,
  LockKeyhole,
  Pencil,
  UploadCloud,
} from 'lucide-react'
import { lazy, useState } from 'react'
import { academic, canPlan } from '../shared/access'
import { compare, editionDelta } from '../shared/changes'
import { reviewPath } from '../shared/review'
import { baseRef, labelAt, type RecordInfo } from '../shared/source'
import type { Edition, Rule } from '../shared/standards'
import { call, Feedback, Loading, type Output, useAction, useDesk, useLoad } from './client'
import { ImpactAlert, MonitorScreen } from './impact'
import {
  Back,
  Btn,
  Card,
  Chevron,
  Footer,
  NewReview,
  Next,
  Note,
  Pair,
  Screen,
  Section,
  Tick,
  Title,
} from './parts'
import { Docs, DocumentDetail, RuleSheet, ShellTitle } from './planning'
import { Inspect, Lookup, Upload, uuid } from './records'
import { StandardEditor } from './standardEditor'

const TemplateSource = lazy(() => import('./templateSource'))
export const standardPath = (id: string) => 'standards/' + id
const draftPath = (id: string) => standardPath(id) + '/draft'
type Index = Output<'standardList'>
type Entry = Index['editions'][number]

export function Standards() {
  const { path, auth } = useDesk()
  const id = path[1],
    mode = path[2]
  const manage = auth.roles.some((r) => ['lead', 'reviewer'].includes(r))
  if (id && mode === 'template' && academic(auth.roles)) return <TemplateSource id={id} />
  if (id === 'changes') return <MonitorScreen />
  if (id === 'add' && manage) return <ImportStandard prior={mode} />
  if (id && mode === 'draft' && manage) return <StandardEditor id={id} />
  if (id)
    return (
      <EditionPage
        id={id}
        history={mode === 'history'}
        version={mode === 'v' ? Number(path[3]) : undefined}
        manage={manage}
      />
    )
  return <StandardsHome manage={manage} />
}
function StandardsHome({ manage }: { manage: boolean }) {
  const { auth } = useDesk()
  const state = useLoad(() => call('standardList', {}), 'standards')
  if (!state.data) return <Loading state={state} />
  const { drafts, editions } = state.data
  const row = (e: Entry) => (
    <Btn to={standardPath(e.id)} key={e.id} className="qa-workrow qa-stdrow">
      <span className="qa-std-symbol">
        {e.subject === 'Institution' ? <Landmark /> : <BookOpen />}
      </span>
      <Pair
        row
        title={e.code + (e.commission ? ' · ' + e.commission : '')}
        sub={[e.subject, e.level !== 'All' && e.level, e.stale && 'Source changed']
          .filter(Boolean)
          .join(' · ')}
      />
      <span className="qa-index-meta">{e.edition}</span>
      <span className="qa-index-meta qa-num">{e.count}</span>
      <Chevron />
    </Btn>
  )
  return (
    <main className="qa-overview qa-standards qa-arrive qa-stdhome">
      <ShellTitle title="Standards">
        {manage && <Btn to="standards/add">Add standard</Btn>}
        {canPlan(auth.roles) && <NewReview />}
      </ShellTitle>
      <ImpactAlert />
      {!!drafts.length && (
        <section className="qa-stdgroup">
          <Section>Drafts</Section>
          {drafts.map((e) => (
            <Btn key={e.id} className="qa-workrow qa-stdrow" to={draftPath(e.id)}>
              <span className="qa-std-symbol">
                <BookOpen />
              </span>
              <Pair row title={e.code || e.name} sub="Private standard" />
              <span className="qa-draftnote">Draft v{e.rev}</span>
              <span className="qa-index-meta qa-num">{e.count}</span>
              <Chevron />
            </Btn>
          ))}
        </section>
      )}
      <section className="qa-stdgroup">
        <div className="qa-stdhead">
          <span>Standard</span>
          <span>Edition</span>
          <span className="qa-num">Checks</span>
        </div>
        {editions.filter((e) => !e.private).map(row)}
      </section>
      {editions.some((e) => e.private) && (
        <section className="qa-stdgroup">
          <Section>University standards</Section>
          {editions.filter((e) => e.private).map(row)}
        </section>
      )}
      <div className="qa-basenote">
        <Info />
        <span className="qa-micro">
          Kyoo maintains the shared catalogue. Standards you add stay private to your university.
        </span>
      </div>
    </main>
  )
}
function ImportStandard({ prior }: { prior?: string }) {
  const { auth, go, notify } = useDesk()
  const [upload, mode] = useState(false),
    [record, select] = useState<RecordInfo>()
  const [ai, enable] = useState(false)
  const state = useLoad(() => call('standardList', {}), 'standards')
  const { run, error, pending } = useAction()
  const back = prior ? standardPath(prior) : 'standards'
  const pick = (r?: RecordInfo) => {
    enable(false)
    select(r)
  }
  return (
    <Screen>
      <Back to={back}>Standards</Back>
      <Title sub={'Private to ' + auth.site?.name}>
        {prior ? 'Update source document' : 'Add a university standard'}
      </Title>
      <fieldset className="qa-modes" aria-label="Document source">
        <Btn
          className="qa-mode"
          aria-pressed={!upload}
          onClick={() => {
            mode(false)
            pick()
          }}
        >
          <Library /> Confluence
        </Btn>
        <Btn
          className="qa-mode"
          aria-pressed={upload}
          onClick={() => {
            mode(true)
            pick()
          }}
        >
          <UploadCloud /> Upload files
        </Btn>
      </fieldset>
      <section className="qa-stdgroup">
        <Section
          action={
            record && (
              <Btn className="qa-lean" onClick={() => pick()}>
                Change
              </Btn>
            )
          }
        >
          {record ? 'Selected document' : upload ? 'Choose a file' : 'Accreditation resources'}
        </Section>
        {record ? (
          <Inspect source={record.ref} />
        ) : upload ? (
          <Upload accept=".pdf,.docx,.xlsx,.txt,.csv" onSelect={pick} />
        ) : (
          <Lookup upload={false} confluenceOnly onSelect={pick} />
        )}
      </section>
      {upload && (
        <Note icon={LockKeyhole}>
          Saved in the university’s restricted accreditation space in Confluence.
        </Note>
      )}
      {record && state.data?.ai && (
        <Tick checked={ai} set={enable}>
          Use paid Forge AI to propose checks from the first part of this document. I have checked
          this version for personal data and confirm it contains none.
        </Tick>
      )}
      {record && (
        <Note>
          Review each proposed check against the original. Add any missing sections or tables before
          approval.
        </Note>
      )}
      <Feedback pending={pending} error={error || state.error} />
      {record && (
        <Footer>
          <span className="qa-micro">{labelAt(record.ref)}</span>
          <Next
            disabled={pending}
            onClick={() =>
              void run(async () => {
                const d = await call('importStandard', {
                  op: uuid(),
                  ai: Boolean(ai && state.data?.ai),
                  prior,
                  source: baseRef(record.ref),
                })
                if (d.resumed)
                  notify(
                    'An existing draft was reopened. Complete or discard it before changing the source.',
                  )
                go(draftPath(d.id), true)
              })
            }
          >
            Review checks
          </Next>
        </Footer>
      )}
    </Screen>
  )
}
export function CompareChecks({
  old,
  next,
  open,
}: {
  old: Rule[]
  next: Rule[]
  open?: (r: Rule) => void
}) {
  const changes = compare(old, next)
  if (!changes.length)
    return (
      <Note>
        No change to the interpreted requirements. Document numbering and page order do not create
        requests.
      </Note>
    )
  return (
    <section className="qa-stdgroup">
      <Section>{old.length ? 'Changes' : 'Included'}</Section>
      {changes.map(({ id, before, after, kinds }) => {
        const r = after || before
        return (
          r && (
            <details className="ky-detail ky-batchrow" key={id}>
              <summary>
                {r.title} · {kinds.join(' · ')}
              </summary>
              <div className="ky-stack">
                {before && <Pair title={'Before · ' + before.clause} sub={before.definition} />}
                {after && <Pair title={'After · ' + after.clause} sub={after.definition} />}
                {(
                  [
                    ['Exception', 'exception'],
                    ['Scope', 'applies'],
                    ['Check', 'method'],
                    ['Evidence', 'proof'],
                    ['Mapping', 'mapping'],
                    ['Tests', 'checks'],
                    ['Courses', 'course'],
                    ['Discipline', 'disciplines'],
                    ['Citation', 'quote'],
                  ] as const
                ).map(
                  ([label, field]) =>
                    String(before?.[field] || '') !== String(after?.[field] || '') && (
                      <Pair
                        key={field}
                        title={label}
                        sub={
                          (before ? String(before[field] || '—') + ' → ' : '') +
                          String(after?.[field] || '—')
                        }
                      />
                    ),
                )}
                {open && after && (
                  <Btn className="qa-lean" onClick={() => open(after)}>
                    Open requirement
                  </Btn>
                )}
              </div>
            </details>
          )
        )
      })}
    </section>
  )
}
function EditionPage({
  id,
  version,
  history,
  manage,
}: {
  id: string
  version?: number
  history: boolean
  manage: boolean
}) {
  const state = useLoad(() => call('standardById', { id, rev: version }), 'edition:' + id + version)
  if (!state.data)
    return (
      <Screen>
        <Back to="standards">Standards</Back>
        <Loading state={state} />
      </Screen>
    )
  return <EditionDetail data={state.data} history={history} manage={manage} />
}
function EditionDetail({
  data,
  history,
  manage,
}: {
  data: Output<'standardById'>
  history: boolean
  manage: boolean
}) {
  const { go, auth } = useDesk()
  const { ed, latest, activeReviews, prior } = data
  const base = standardPath(ed.id)
  const [source, view] = useState<string>(),
    [rule, pick] = useState<Rule>()
  const { run, error, pending } = useAction()
  if (rule)
    return (
      <Screen>
        <RuleSheet ed={ed} rule={rule} done={() => pick(undefined)} back={ed.code} />
      </Screen>
    )
  if (source)
    return (
      <Screen>
        <DocumentDetail
          templatePath={data.templateSource === source ? base + '/template' : undefined}
          ed={ed}
          id={source}
          done={() => view(undefined)}
          back={ed.code}
        />
      </Screen>
    )
  const current = ed.rev === latest
  const title = [ed.code, ed.commission].filter(Boolean).join(' · ')
  if (history)
    return (
      <Screen>
        <Back to={base}>{ed.code}</Back>
        <Title sub={title}>Version history</Title>
        {ed.private
          ? data.history.map((h) => (
              <Card
                key={h.version}
                title={'Version ' + h.version}
                sub={h.action + ' · ' + new Date(h.at).toLocaleString()}
                to={base + '/v/' + h.version}
              />
            ))
          : [ed, prior]
              .filter((e): e is Edition => !!e)
              .map((e) => (
                <Card
                  key={e.id}
                  title={e.edition}
                  sub={'v' + e.rev + ' · ' + e.issuer}
                  to={standardPath(e.id)}
                />
              ))}
        {!!prior && (
          <>
            <Note>
              {editionDelta(prior, ed).join(' · ') || 'Compare the checks with the prior version.'}
            </Note>
            <CompareChecks old={prior.rules} next={ed.rules} open={pick} />
          </>
        )}
      </Screen>
    )
  return (
    <Screen>
      <div className="qa-path">
        <Back to="standards">Standards</Back>
        <Btn className="qa-subtle" to={base + '/history'}>
          <History /> Version history
        </Btn>
      </div>
      <ShellTitle
        title={title}
        desc={
          ed.issuer +
          ' · ' +
          ed.edition +
          ' · ' +
          (current ? 'Current' : 'Previous') +
          ' v' +
          ed.rev
        }
      >
        {current ? (
          canPlan(auth.roles) && !data.stale && <NewReview to={'new/all/' + ed.id} />
        ) : (
          <Btn to={base}>View current version</Btn>
        )}
      </ShellTitle>
      {data.stale && (
        <Note>The source changed. Check the current document before starting another review.</Note>
      )}
      {ed.cohort && <Note>{ed.cohort}</Note>}
      <section className="qa-stdgroup">
        <Section
          action={
            ed.private && manage && current ? (
              <Btn className="qa-lean" to={'standards/add/' + ed.id}>
                Update source
              </Btn>
            ) : (
              <span className="qa-micro">
                {ed.private ? 'University library' : 'Managed by Kyoo'}
              </span>
            )
          }
        >
          Source documents
        </Section>
        <Docs ed={ed} open={view} />
      </section>
      <Feedback pending={pending} error={error} />
      <section className="qa-stdgroup">
        <Section
          action={
            ed.private && current && manage && !data.stale ? (
              <Btn
                disabled={pending}
                onClick={() =>
                  void run(async () => {
                    const draft = await call('editStandard', { id: ed.id, rev: ed.rev, op: uuid() })
                    go(draftPath(draft.id))
                  })
                }
              >
                <Pencil /> Edit checks
              </Btn>
            ) : prior ? (
              <Btn
                className="qa-lean"
                to={
                  ed.rules.some((q) => q.impact) && academic(auth.roles)
                    ? 'standards/changes'
                    : base + '/history'
                }
              >
                Review changes
              </Btn>
            ) : null
          }
        >
          {ed.private ? 'University checks' : 'Requirements'}
        </Section>
        {ed.rules.map((r) => (
          <Btn className="qa-workrow qa-docline" key={r.id} onClick={() => pick(r)}>
            <Pair title={r.title} sub={(r.internal ? 'University addition · ' : '') + r.proof} />
            <span className="qa-ref">{r.clause}</span>
            <ChevronRight />
          </Btn>
        ))}
      </section>
      {!!activeReviews.length && (
        <section className="qa-stdgroup">
          <Section>Using this version</Section>
          {activeReviews.map((r) => (
            <Btn className="qa-workrow qa-docline" key={r.id} to={reviewPath(r.id)}>
              <Pair title={r.name} sub={r.cycle} />
              <span className="qa-ref">
                {r.count} of {r.selected} approved
              </span>
              <Chevron />
            </Btn>
          ))}
        </section>
      )}
      {ed.notes && <Note>{ed.notes}</Note>}
      <Footer>
        <span className="qa-micro">{ed.channel}</span>
      </Footer>
    </Screen>
  )
}
