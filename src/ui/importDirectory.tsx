import { Check } from 'lucide-react'
import { useState } from 'react'
import { directoryColumns, disciplines, type Programme } from '../shared/directory'
import { baseRef, type RecordInfo } from '../shared/source'
import { call, Feedback, type Output, useAction, useDesk } from './client'
import { Back, Btn, Footer, Input, Next, Note, Pair, Screen, Section, Tick, Title } from './parts'
import { flip, unit } from './planning'
import { download, Selected, uuid } from './records'

export function ImportDirectory() {
  const { go, notify } = useDesk()
  const { run, pending, error } = useAction()
  const [record, set] = useState<RecordInfo>()
  const [preview, show] = useState<Output<'previewDirectory'>>()
  const [selected, pick] = useState<string[]>([])
  const [confirmed, confirm] = useState(false)
  function label(value: unknown) {
    if (Array.isArray(value)) return value.join(' · ') || '—'
    if (!value) return '—'
    return preview?.people.find((m) => m.id === value)?.name || String(value)
  }
  const choose = (ids: string[]) => {
    pick(ids)
    confirm(false)
  }
  return (
    <Screen>
      <Back to="programmes">Programmes</Back>
      <Title sub="From an approved Confluence table, CSV or spreadsheet">Import directory</Title>
      <details className="ky-detail">
        <summary>Directory headings and accepted values</summary>
        <div className="ky-stack">
          <Pair title="Required headings" sub={directoryColumns.slice(0, 6).join(' · ')} />
          <Pair title="Levels" sub="Undergraduate · Master’s · Doctoral · Other" />
          <Pair title="Optional headings" sub={directoryColumns.slice(6).join(' · ')} />
          <Pair title="Disciplines" sub={disciplines.join(' · ')} />
          <span className="qa-hint">
            Use Yes, No or Unknown for graduates. Use a unique member name or Atlassian account ID
            for each role. Separate aliases and disciplines with |. Blank optional cells retain
            existing assignments.
          </span>
        </div>
      </details>
      <Btn
        className="qa-lean"
        onClick={() =>
          download('programme-directory.csv', directoryColumns.join(',') + '\r\n', 'text/csv')
        }
      >
        Download blank CSV
      </Btn>
      <Selected
        value={record}
        set={(v) => {
          set(v)
          show(undefined)
          choose([])
        }}
        label="Approved directory"
      />
      {preview && (
        <section className="qa-stdgroup">
          <Section
            action={<span className="qa-micro">{unit(selected.length, 'programme')} selected</span>}
          >
            Proposed changes
          </Section>
          <Note>
            Kyoo matches the programme code and campus. Inspect existing records before selecting
            updates. Confirm up to 20 at once.
          </Note>
          <div className="ky-options">
            <Btn
              className="qa-lean"
              onClick={() =>
                choose(
                  preview.rows
                    .filter((r) => !r.version)
                    .slice(0, 20)
                    .map((r) => r.id),
                )
              }
            >
              Select new
            </Btn>
            <Btn className="qa-lean" onClick={() => choose([])}>
              Clear selection
            </Btn>
          </div>
          {preview.rows.map((r) => (
            <div key={r.id} className="ky-batchrow">
              <Tick
                disabled={
                  pending || !r.delta.length || (selected.length >= 20 && !selected.includes(r.id))
                }
                checked={selected.includes(r.id)}
                set={(v) => choose(flip(selected, r.id, v))}
              >
                <Pair
                  title={r.data.name + ' · ' + r.data.code}
                  sub={[
                    r.data.campus,
                    r.location,
                    !r.version ? 'New' : !r.delta.length ? 'Unchanged' : 'Update',
                  ].join(' · ')}
                />
              </Tick>
              {!!r.delta.length && (
                <details className="ky-detail">
                  <summary>Check {unit(r.delta.length, 'field')}</summary>
                  <div className="ky-stack">
                    {r.delta
                      .filter((k) => k !== 'anchor')
                      .map((k) => (
                        <Pair
                          key={k}
                          title={k}
                          sub={(r.version ? label(r.before?.[k]) + ' → ' : '') + label(r.data[k])}
                        />
                      ))}
                  </div>
                </details>
              )}
            </div>
          ))}
          <Tick checked={confirmed} set={confirm}>
            I verified the selected records against the approved directory.
          </Tick>
        </section>
      )}
      <Feedback error={error} pending={pending} />
      <Footer>
        <Btn to="programmes">Cancel</Btn>
        {!preview ? (
          <Next
            disabled={!record || pending}
            onClick={() =>
              record &&
              void run(async () => {
                const result = await call('previewDirectory', { source: baseRef(record.ref) })
                show(result)
                choose(
                  result.rows
                    .filter((r) => !r.version)
                    .slice(0, 20)
                    .map((r) => r.id),
                )
              })
            }
          >
            Preview directory
          </Next>
        ) : (
          <Next
            disabled={!confirmed || !selected.length || pending}
            icon={Check}
            onClick={() =>
              record &&
              void run(async () => {
                const result = await call('applyDirectory', {
                  source: baseRef(record.ref),
                  sha: preview.sha,
                  selected: preview.rows
                    .filter((r) => selected.includes(r.id))
                    .map((r) => ({ id: r.id, version: r.version })),
                  confirmed: true,
                  op: uuid(),
                })
                if (preview.rows.some((r) => r.delta.length && !selected.includes(r.id))) {
                  choose([])
                  show(undefined)
                } else go('programmes', true)
                notify(unit(result.count, 'programme') + ' saved.')
              })
            }
          >
            Confirm import
          </Next>
        )}
      </Footer>
    </Screen>
  )
}
type Asset = Output<'assetInfo'>
export function AssetDetails({ record: a }: { record: Asset }) {
  const [selection, view] = useState<Asset>()
  const { run, pending, error } = useAction()
  const item = selection || a
  return (
    <div className="ky-stack">
      {selection && (
        <Btn className="qa-lean" onClick={() => view(undefined)}>
          Back to {a.label}
        </Btn>
      )}
      <Pair
        title={item.key + ' · ' + item.label}
        sub={[item.type, item.updated].filter(Boolean).join(' · ')}
      />
      {item.attributes.map((x) => (
        <div key={x.name} className="ky-space">
          <span className="qa-micro">{x.name}</span>
          {x.values.map((v) =>
            v.ref ? (
              <Btn
                className="qa-lean"
                key={v.ref}
                disabled={pending}
                onClick={() =>
                  void run(async () => view(await call('assetInfo', { id: v.ref as string })))
                }
              >
                {v.value}
              </Btn>
            ) : (
              <span key={v.value}>{v.value}</span>
            ),
          )}
        </div>
      ))}
      <Feedback error={error} pending={pending} />
    </div>
  )
}
export function AssetChoice({
  value,
  save,
  existing,
}: {
  value?: string
  save: (id: string | undefined, stamp: string | undefined, fields: Partial<Programme>) => void
  existing: boolean
}) {
  const [target, pick] = useState(value || '')
  const [asset, found] = useState<Asset>()
  const { run, error, pending } = useAction()
  return (
    <details className="ky-detail">
      <summary>Link a programme from Assets</summary>
      <div className="ky-stack">
        <Input
          label="Assets object ID"
          value={target}
          set={(v) => {
            pick(v)
            found(undefined)
          }}
        />
        <div className="ky-options">
          <Btn
            disabled={pending || !/^[1-9]\d*$/.test(target)}
            onClick={() => void run(async () => found(await call('assetInfo', { id: target })))}
          >
            Inspect object
          </Btn>
          {value && (
            <Btn
              className="qa-lean"
              onClick={() => {
                save(undefined, undefined, {})
                pick('')
                found(undefined)
              }}
            >
              Remove link
            </Btn>
          )}
        </div>
        <Feedback error={error} pending={pending} />
        {asset && (
          <>
            <AssetDetails record={asset} />
            <Btn
              onClick={() => {
                const fields: Partial<Programme> = {}
                for (const [key, aliases] of [
                  ['name', ['programme name', 'programme', 'name']],
                  ['code', ['programme code', 'code']],
                  ['campus', ['campus', 'site']],
                  ['department', ['department', 'unit']],
                  ['award', ['degree', 'award']],
                ] as const) {
                  const match = asset.attributes.find((a) =>
                    (aliases as readonly string[]).includes(a.name.toLowerCase()),
                  )
                  if (
                    match?.values.length === 1 &&
                    !(existing && (key === 'campus' || key === 'code'))
                  )
                    fields[key] = match.values[0].value
                }
                save(target, asset.stamp, fields)
              }}
            >
              Use these fields and link
            </Btn>
          </>
        )}
        {value && <Note>Linked object {value}. Confirm the programme details before saving.</Note>}
      </div>
    </details>
  )
}
