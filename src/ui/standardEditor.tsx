import { Check, ChevronRight, FilePenLine, History, Plus } from 'lucide-react'
import { useState } from 'react'
import {
  courseLabels,
  type DraftMeta,
  draftMeta,
  newRule,
  type StandardChanges,
  selectedRules,
  verifyCourseScope,
} from '../shared/changes'
import { type Discipline, disciplines } from '../shared/directory'
import { ensure } from '../shared/errors'
import { labelAt, type Proof } from '../shared/source'
import { type Rule, rule, tests } from '../shared/standards'
import { call, Feedback, Loading, type Output, useAction, useDesk, useLoad } from './client'
import { paper } from './illustration'
import {
  Back,
  Badge,
  Btn,
  Footer,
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
} from './parts'
import { flip, unit } from './planning'
import { Inspect, Memo, uuid } from './records'
import { CompareChecks, standardPath } from './standards'

type Draft = Output<'draftStandard'>
export function StandardEditor({ id }: { id: string }) {
  const state = useLoad(() => call('draftStandard', { id }), id)
  if (!state.data)
    return (
      <Screen>
        <Back to="standards">Standards</Back>
        <Loading state={state} />
      </Screen>
    )
  return <DraftEditor data={state.data} />
}
function DraftEditor({ data }: { data: Draft }) {
  const { draft: d, id, prior, stale } = data
  const { auth, notify, go } = useDesk()
  const [version, bump] = useState(data.version)
  const [changes, set] = useState(d.contents)
  const [active, edit] = useState<Rule>()
  const [preview, confirm] = useState(false),
    [discard, ask] = useState(false),
    [show, inspect] = useState(false)
  const [verified, attest] = useState(false)
  const { error, pending, run, warn } = useAction()
  const back = prior ? standardPath(id) : 'standards'
  const meta = changes.meta,
    rules = selectedRules(changes)
  const mustCheck = rules.filter((r) => !changes.verified.includes(r.id))
  const canApprove = auth.roles.includes('reviewer')
  const save = async (contents: StandardChanges, publish = false) => {
    const result = await call('saveStandard', {
      op: uuid(),
      id,
      version,
      contents,
      publish,
      authority: verified,
    })
    if (publish) {
      notify('Version ' + result.version + ' approved. Existing reviews keep their edition.')
      go(standardPath(id), true)
    } else {
      bump(result.version)
      notify('Draft saved.')
      set(contents)
    }
  }
  if (active)
    return (
      <EditClause
        key={active.id}
        start={active}
        verified={changes.verified.includes(active.id)}
        origin={d.origin}
        subject={meta.subject}
        pending={pending}
        error={error}
        cancel={() => {
          warn('')
          edit(undefined)
        }}
        apply={(r, checked) =>
          void run(async () => {
            const exists = changes.rules.some((q) => q.id === r.id)
            const next = {
              ...changes,
              rules: exists
                ? changes.rules.map((q) => (q.id === r.id ? r : q))
                : [...changes.rules, r],
              verified: flip(changes.verified, r.id, checked),
              selected: flip(changes.selected, r.id, true),
            }
            await save(next)
            edit(undefined)
            attest(false)
          })
        }
      />
    )
  if (preview)
    return (
      <Screen>
        <Back
          onClick={() => {
            confirm(false)
            attest(false)
            warn('')
          }}
        >
          Edit checks
        </Back>
        <Title sub={meta.code + ' · ' + meta.edition + ' · ' + unit(rules.length, 'check')}>
          Approve version {d.base + 1}
        </Title>
        <CompareChecks
          old={prior?.rules || []}
          next={rules}
          open={(r) => {
            confirm(false)
            edit(r)
          }}
        />
        <Note icon={History}>
          {prior
            ? 'Existing reviews keep their version. These changes apply to new reviews.'
            : 'Approval makes these checks available in New review.'}
        </Note>
        <Tick checked={verified} set={attest}>
          I checked the original, effective dates, exceptions, tests and mappings. The selected
          checks cover the approved scope and identify university additions.
        </Tick>
        <Feedback pending={pending} error={error} />
        <Footer>
          <span className="qa-micro">Academic reviewer</span>
          <Next
            disabled={pending || !verified}
            icon={Check}
            onClick={() => void run(() => save(changes, true))}
          >
            Approve version
          </Next>
        </Footer>
      </Screen>
    )
  const open = (r: Rule) => {
    warn('')
    edit(r)
  }
  return (
    <Screen>
      <div className="qa-path">
        <Back to={back}>{prior?.code || 'Standards'}</Back>
        <Badge>
          <FilePenLine />
          Draft v{d.base + 1}
        </Badge>
      </div>
      <Title
        sub={
          [meta.issuer, meta.edition].filter(Boolean).join(' · ') || 'Private to ' + auth.site?.name
        }
      >
        {prior ? 'Edit checks' : meta.code || 'Review standard'}
      </Title>
      <Btn className="qa-sourcepick" onClick={() => inspect(!show)}>
        {paper}
        <Pair title={d.name} sub={'Confluence · ' + labelAt(d.origin)} />
        <ChevronRight />
      </Btn>
      {show && <Inspect source={d.origin} history close={() => inspect(false)} />}
      {stale && (
        <Note>
          The source changed. Inspect this version, then discard this draft and import the current
          document.
        </Note>
      )}
      {d.analysed === 'Fallback' && (
        <Note>
          Kyoo used the original excerpts. AI suggestions may be unavailable, contain private
          details or lack matching citations. Check the excerpts and add any missing requirements.
        </Note>
      )}
      <MetaForm meta={meta} set={(m) => set({ ...changes, meta: m })} />
      <section className="qa-stdgroup">
        <Section action={<span className="qa-micro">{rules.length} selected</span>}>
          {d.analysed === 'AI'
            ? 'AI-suggested checks'
            : prior
              ? 'Checks for new reviews'
              : 'Suggested checks'}
        </Section>
        {d.analysed !== 'Editor' && (
          <span className="qa-micro">
            Inspect each selected check. Suggestions may omit sections. Add any missing checks.
          </span>
        )}
        <div className="qa-checkedit">
          {changes.rules.length > 1 && (
            <div className="ky-options">
              <Btn
                className="qa-lean"
                onClick={() => set({ ...changes, selected: changes.rules.map((r) => r.id) })}
              >
                Select all
              </Btn>
              <Btn className="qa-lean" onClick={() => set({ ...changes, selected: [] })}>
                Clear selection
              </Btn>
            </div>
          )}
          {changes.rules.map((r) => (
            <div key={r.id} className="qa-reviewline">
              <label className="qa-choice qa-flex">
                <input
                  type="checkbox"
                  checked={changes.selected.includes(r.id)}
                  onChange={(e) =>
                    set({ ...changes, selected: flip(changes.selected, r.id, e.target.checked) })
                  }
                />
                <Pair
                  title={r.title}
                  sub={
                    (r.internal ? 'University addition · ' : '') +
                    (changes.verified.includes(r.id) ? 'Verified · ' : '') +
                    r.proof
                  }
                />
              </label>
              <Btn
                className="qa-refbtn"
                onClick={() => open(r)}
                aria-label={'Source for ' + r.title}
              >
                {r.clause}
                <ChevronRight />
              </Btn>
            </div>
          ))}
        </div>
        <Btn className="qa-lean" onClick={() => open(newRule(uuid()))}>
          <Plus /> Add check
        </Btn>
      </section>
      {!rules.length ? (
        <Note>Select at least one check.</Note>
      ) : (
        !!mustCheck.length && (
          <Note>
            {unit(mustCheck.length, 'check')} awaiting source verification.{' '}
            <Btn className="qa-lean" onClick={() => open(mustCheck[0])}>
              Inspect next
            </Btn>
          </Note>
        )
      )}
      {!canApprove && <Note>Save this draft for an academic reviewer to verify and approve.</Note>}
      {discard && (
        <Note>
          Discard the unpublished changes? Published versions and reviews stay available.{' '}
          <Btn
            className="qa-lean"
            disabled={pending}
            onClick={() =>
              void run(async () => {
                await call('discardStandard', { op: uuid(), id, version })
                go(back, true)
              })
            }
          >
            Confirm discard
          </Btn>{' '}
          <Btn className="qa-lean" onClick={() => ask(false)}>
            Keep draft
          </Btn>
        </Note>
      )}
      <Feedback pending={pending} error={error} />
      <Footer>
        <Btn className="qa-subtle" disabled={pending} onClick={() => ask(true)}>
          Discard draft
        </Btn>
        <div className="qa-line">
          <Btn disabled={pending || stale} onClick={() => void run(() => save(changes))}>
            Save draft
          </Btn>
          {canApprove && (
            <Next
              disabled={!rules.length || pending || stale}
              onClick={() =>
                void run(async () => {
                  ensure(
                    draftMeta.safeParse(meta).success,
                    'Complete the issuer, short name, jurisdiction, edition, publication date and delivery instructions.',
                  )
                  ensure(!mustCheck.length, 'Open each selected check and verify its source first.')
                  await save(changes)
                  confirm(true)
                })
              }
            >
              Review changes
            </Next>
          )}
        </div>
      </Footer>
    </Screen>
  )
}
function MetaForm({ meta: m, set }: { meta: DraftMeta; set: (m: DraftMeta) => void }) {
  const [expanded, expand] = useState(!m.code)
  const field = (k: keyof DraftMeta, label: string, maxLength = 200) => (
    <Input label={label} value={m[k]} maxLength={maxLength} set={(v) => set({ ...m, [k]: v })} />
  )
  return (
    <details
      className="ky-detail"
      open={expanded}
      onToggle={(event) => expand(event.currentTarget.open)}
    >
      <summary>Edition and applicability</summary>
      <div className="ky-stack">
        <div className="ky-grid">
          {field('code', 'Short name', 32)}
          {field('issuer', 'Issuing authority')}
          {field('jurisdiction', 'Jurisdiction')}
          {field('commission', 'Commission or discipline, if any', 150)}
          <Select
            label="Subject"
            choices={options(['Programme', 'Institution'])}
            value={m.subject}
            set={(v) =>
              set({
                ...m,
                subject: v as DraftMeta['subject'],
                level: v === 'Institution' ? 'All' : m.level,
              })
            }
          />
          {m.subject === 'Programme' && (
            <Select
              label="Level"
              value={m.level}
              choices={options(['All', 'Undergraduate', 'Master’s', 'Doctoral', 'Other'])}
              set={(v) => set({ ...m, level: v as DraftMeta['level'] })}
            />
          )}
          {field('edition', 'Edition')}
          {field('cycle', 'Applicable cycle, if fixed', 100)}
          {field('published', 'Publication date or source reference', 40)}
          <Input
            type="date"
            label="Effective from, if specified"
            value={m.effective}
            set={(effective) => set({ ...m, effective })}
          />
        </div>
        {field('channel', 'Delivery instructions')}
        <Memo
          label="Edition notes"
          value={m.notes}
          set={(notes) => set({ ...m, notes })}
          limit={2400}
        />
      </div>
    </details>
  )
}
function EditClause({
  start,
  origin,
  subject,
  verified,
  apply,
  error,
  pending,
  cancel,
}: {
  start: Rule
  origin: Proof
  subject: string
  verified: boolean
  apply: (r: Rule, verified: boolean) => void
  pending: boolean
  error: string
  cancel: () => void
}) {
  const [r, set] = useState(start),
    [checked, confirm] = useState(verified),
    [checks, write] = useState(start.checks.join('\n'))
  const [issue, warn] = useState('')
  const specialScope = r.method === 'calendar' || r.method === 'exam'
  const conflict = subject === 'Programme' ? verifyCourseScope(r) : undefined
  const [scopeOpen, expandScope] = useState(Boolean(conflict))
  const adjust = (patch: Partial<Rule>) => {
    const next = { ...r, ...patch }
    if (!conflict && subject === 'Programme' && verifyCourseScope(next)) expandScope(true)
    set(next)
    confirm(false)
    warn('')
  }
  const field = (k: 'title' | 'proof' | 'clause' | 'applies', label: string) => (
    <Input label={label} value={r[k]} set={(v) => adjust({ [k]: v })} />
  )
  return (
    <Screen>
      <Back onClick={cancel}>Edit checks</Back>
      <Title sub={r.clause}>{start.title || 'Add check'}</Title>
      <Inspect source={origin} initialPart={start.location} history />
      <div className="ky-stack">
        {field('title', 'Check name')}
        <div className="ky-grid">
          {field('clause', 'Clause, section or table')}
          <Input
            label="Page or part"
            type="number"
            value={r.location || ''}
            min={1}
            max={400}
            set={(s) => adjust({ location: Number(s) })}
          />
        </div>
        <Memo
          label="Exact source passage"
          value={r.quote || ''}
          set={(quote) => adjust({ quote })}
          limit={1500}
        />
        <Memo
          label="Interpretation"
          value={r.definition}
          set={(definition) => adjust({ definition })}
          limit={3500}
        />
        {field('applies', 'Applies to')}
        {specialScope && (
          <span className="qa-hint">
            {r.method === 'calendar'
              ? 'One calendar for each selected academic session.'
              : 'One paper per final-year exam across three academic sessions.'}
          </span>
        )}
        {conflict && <Note>{conflict}</Note>}
        {(subject === 'Programme' || r.course || !!r.disciplines?.length) && (
          <details
            className="ky-detail"
            open={scopeOpen}
            onToggle={(e) => expandScope(e.currentTarget.open)}
          >
            <summary>
              Discipline and course scope{r.course ? ' · ' + courseLabels[r.course] : ''}
            </summary>
            <div className="ky-options">
              {disciplines.map((d) => (
                <Tick
                  key={d}
                  checked={!!r.disciplines?.includes(d)}
                  set={(v) =>
                    adjust({ disciplines: flip(r.disciplines || [], d, v) as Discipline[] })
                  }
                >
                  {d}
                </Tick>
              ))}
            </div>
            {(!specialScope || r.course) && (
              <Select
                label="Check each offering"
                choices={[
                  { id: '', name: 'One check for the subject' },
                  ...Object.entries(courseLabels).map(([id, name]) => ({ id, name })),
                ]}
                value={r.course || ''}
                set={(v) => adjust({ course: (v || undefined) as Rule['course'] })}
              />
            )}
          </details>
        )}
        <Memo
          label="Exceptions or alternative evidence"
          value={r.exception}
          set={(exception) => adjust({ exception })}
          limit={1200}
        />
        {field('proof', 'Expected evidence')}
        <Select
          label="Test method"
          value={r.method}
          choices={tests
            .filter((t) => t !== 'credits')
            .map((t) => ({
              id: t,
              name:
                t === 'exam'
                  ? 'Final-year papers · three sessions'
                  : t[0].toUpperCase() + t.slice(1),
            }))}
          set={(v) =>
            adjust({
              method: v as Rule['method'],
              ...(['calendar', 'exam'].includes(v) ? { course: undefined } : {}),
            })
          }
        />
        <Memo
          label="Review checks, one per line"
          value={checks}
          set={(v) => {
            write(v)
            adjust({
              checks: v
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }}
          limit={5200}
        />
        <Input
          label="Form field or table, if applicable"
          value={r.mapping}
          maxLength={1000}
          set={(mapping) => adjust({ mapping })}
        />
        <Tick checked={!!r.internal} set={(internal) => adjust({ internal })}>
          University addition
        </Tick>
        <Tick checked={checked} set={confirm}>
          I verified the passage, scope, exceptions and test against this source.
        </Tick>
      </div>
      <Feedback error={issue || error} pending={pending} />
      <Footer>
        <Btn onClick={cancel}>Cancel</Btn>
        <Next
          icon={Check}
          disabled={pending}
          onClick={() => {
            const valid = rule.safeParse(r)
            if (!valid.success)
              return warn(
                'Check ' +
                  valid.error.issues[0].path.join(' · ') +
                  '. Each review check can contain up to 200 characters.',
              )
            if (
              checked &&
              (!r.checks.length ||
                r.applies === 'Confirm the applicable scope' ||
                (r.quote?.trim().length || 0) < 8)
            )
              return warn(
                'Confirm who this applies to, quote the source and give at least one review check.',
              )
            if (checked && conflict) return warn(conflict)
            apply(valid.data, checked)
          }}
        >
          Save check
        </Next>
      </Footer>
    </Screen>
  )
}
