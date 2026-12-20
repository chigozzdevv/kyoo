import { FilePlus2, Paperclip, Plus } from 'lucide-react'
import { useState } from 'react'
import { templateFor } from '../forms/templates'
import { requiredFiles } from '../shared/delivery'
import { Problem } from '../shared/errors'
import { revKey } from '../shared/source'
import { type Handoff, method, processKinds, submissionPath } from '../shared/submission'
import { Count, emptyCitation, Locate } from './cite'
import { call, Feedback, useAction, useDesk, useProtect } from './client'
import { editable, editPacket, type Flow, Group, sourceName, sources, Trail } from './packet'
import { Btn, Card, Footer, Input, Next, Note, options, Select, Tick } from './parts'
import { Inspect } from './records'

const heading: Record<Handoff['channel'], string> = {
  Email: 'Recipient email',
  Portal: 'Secure portal address',
  Print: 'Delivery address',
  Other: 'Confirmed destination',
}
export function Instructions({ p, reload }: Flow) {
  const t = templateFor(p.template)
  const { go, notify, auth } = useDesk()
  const here = submissionPath(p.id)
  const abet = p.review.code === 'ABET'
  const [g, set] = useState<Handoff>(
    p.guide ?? {
      instructions: emptyCitation(),
      officer: p.officers.length === 1 ? p.officers[0].id : '',
      role: abet ? 'Dean' : 'Officer',
      channel:
        abet || p.review.code === 'HLC' ? 'Portal' : p.review.code === 'NUC' ? 'Email' : 'Other',
      process: 'Visit',
      destination: '',
      deadline: '',
      copies: 0,
      printed: false,
      transcripts: false,
      confirmed: false,
      extras: [],
      primary: p.indexOnly ? 'index' : '',
    },
  )
  const [confirmed, agree] = useState(false)
  const [view, show] = useState<string>()
  const { error, pending, run } = useAction()
  const [changed, mark] = useState(false)
  const release = useProtect(changed || confirmed)
  const change = (v: Partial<Handoff>) => {
    mark(true)
    set({ ...g, ...v })
    agree(false)
  }
  const needed = requiredFiles(t, { entries: p.fields }, p.available)
  const all = sources(p).filter(
    (d) => d.proof.kind === 'file' && ['extra', 'rule'].includes(d.scope) && !d.changed,
  )
  const files = all.map((d) => ({ id: revKey(d.proof), name: sourceName(d) }))
  const major = files.filter((x) =>
    all.some((d) => revKey(d.proof) === x.id && d.scope === 'extra'),
  )
  const permitted = editable(p) && auth.roles.some((r) => r === 'lead' || r === 'reviewer')
  const select = (i: number, changeItem: Partial<Handoff['extras'][number]>) =>
    change({ extras: g.extras.map((f, j) => (i === j ? { ...f, ...changeItem } : f)) })
  const complete =
    g.instructions.source &&
    g.instructions.location.trim() &&
    g.instructions.excerpt.trim().length >= 3 &&
    g.destination.trim().length >= 3 &&
    g.officer &&
    g.deadline &&
    (t || g.primary) &&
    g.extras.every((e) => e.source && e.purpose.trim()) &&
    confirmed
  return (
    <>
      <Trail
        p={p}
        title="Filing instructions"
        action={
          permitted ? (
            <Btn className="qa-subtle" to={here + '/support'}>
              <FilePlus2 />
              Add record
            </Btn>
          ) : null
        }
      />
      <Note>{p.channel}</Note>
      {!permitted && (
        <Note>
          Instructions are locked. Ask an academic reviewer to reopen an unfiled package before
          making changes.
        </Note>
      )}
      <fieldset className="ky-stack ky-plain" disabled={!permitted || pending}>
        <Group title="Source of instructions">
          <div className="ky-stack">
            <Locate p={p} value={g.instructions} set={(instructions) => change({ instructions })} />
            <Select
              label="Review process"
              value={g.process}
              choices={options([...processKinds])}
              set={(process) => change({ process: process as Handoff['process'] })}
            />
          </div>
        </Group>
        <Group title="Delivery">
          <div className="ky-stack">
            <Select
              label="Channel"
              value={g.channel}
              choices={options(method.options)}
              set={(channel) => change({ channel: channel as Handoff['channel'], destination: '' })}
            />
            <Input
              label={heading[g.channel]}
              type={g.channel === 'Email' ? 'email' : g.channel === 'Portal' ? 'url' : 'text'}
              maxLength={500}
              value={g.destination}
              set={(destination) => change({ destination })}
            />
            <div className="qa-even">
              <Input
                label="Submission deadline"
                type="date"
                value={g.deadline}
                set={(deadline) => change({ deadline })}
              />
              <Count
                label="Printed copies"
                value={g.copies}
                min={0}
                max={999}
                set={(copies) => change({ copies })}
              />
            </div>
            <Select
              label="Authorised officer"
              placeholder="Select an officer"
              value={g.officer}
              choices={p.officers}
              set={(officer) => change({ officer })}
            />
            {!p.officers.length && (
              <Note>Assign the officer role in University settings before continuing.</Note>
            )}
            <Select
              label="Signing capacity"
              value={g.role}
              choices={options(
                abet ? ['Dean', 'Dean’s delegate'] : ['Officer', 'Dean', 'Dean’s delegate'],
              )}
              set={(role) => change({ role: role as Handoff['role'] })}
            />
            {abet && (
              <Tick checked={g.transcripts} set={(transcripts) => change({ transcripts })}>
                The transcript process was agreed separately with the team chair.
              </Tick>
            )}
          </div>
        </Group>
        {!t && (
          <Group title="Document to file">
            <Select
              label="Primary document"
              placeholder="Choose the independently completed document"
              choices={[
                ...(p.indexOnly ? [{ id: 'index', name: 'Approved evidence index' }] : []),
                ...major,
              ]}
              value={g.primary}
              set={(primary) => change({ primary })}
            />
            {!p.indexOnly && (
              <Note>
                Complete the official document separately. Have an academic reviewer approve it
                under Supporting evidence before selecting it here. The index stays internal.
              </Note>
            )}
          </Group>
        )}
        <Group
          title={abet ? 'Supplemental materials' : 'Form attachments'}
          action={
            <Btn
              className="qa-lean"
              disabled={g.extras.length >= files.length}
              onClick={() => change({ extras: [...g.extras, { source: '', purpose: '' }] })}
            >
              <Plus />
              Add file
            </Btn>
          }
        >
          {[...needed].map(([k, reasons]) => {
            const d = p.available.find((s) => revKey(s.proof) === k)
            return d ? (
              <div key={k}>
                <Card
                  icon={<Paperclip />}
                  title={d.record.title}
                  sub={reasons.join(' · ')}
                  onClick={() => show(view === k ? undefined : k)}
                />
                {view === k && <Inspect history source={d.proof} />}
              </div>
            ) : (
              <Note key={k}>Restore access to {reasons.join(' · ')} before handoff.</Note>
            )
          })}
          {g.extras.map((e, i) => (
            <div key={e.source || 'new' + i} className="ky-stack">
              <Select
                label={'Attachment ' + (i + 1)}
                value={e.source}
                placeholder="Choose required file"
                choices={files.filter(
                  (f) =>
                    f.id === e.source ||
                    (!needed.has(f.id) &&
                      f.id !== g.primary &&
                      !g.extras.some((x) => x.source === f.id)),
                )}
                set={(source) => select(i, { source })}
              />
              <Input
                label="Why is this file required?"
                value={e.purpose}
                set={(purpose) => select(i, { purpose })}
              />
              <Btn
                className="qa-lean"
                onClick={() => change({ extras: g.extras.filter((_, j) => j !== i) })}
              >
                Remove attachment
              </Btn>
            </div>
          ))}
          <Note>
            Include only the files required for this channel. Keep inspection records and
            transcripts separate.
          </Note>
        </Group>
        <Tick checked={confirmed} set={agree}>
          I checked the current instructions, process, destination, deadline, attachments and copy
          count.
        </Tick>
      </fieldset>
      <Feedback error={error} pending={pending} />
      <Footer>
        <Btn to={here + '/submission'} className="qa-subtle">
          {permitted ? 'Cancel' : 'Done'}
        </Btn>
        {permitted && (
          <Next
            disabled={pending}
            onClick={() =>
              void run(async () => {
                if (!complete) {
                  throw new Problem(
                    'Complete the source, destination, officer, deadline and file choices, then confirm the instructions.',
                  )
                }
                await call('saveInstructions', { ...editPacket(p), guide: { ...g, confirmed } })
                release()
                go(here + '/submission')
                reload()
                notify('Filing instructions confirmed.')
              })
            }
          >
            Confirm instructions
          </Next>
        )}
      </Footer>
    </>
  )
}
