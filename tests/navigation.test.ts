import { expect, it } from 'vitest'
import { subjectsFor } from '../src/shared/applicable'
import { programmeLocations } from '../src/shared/directory'
import { inHistory } from '../src/shared/review'
import { nuc } from '../src/standards/nuc'

it('keeps unfinished or actionable checklists out of history', () => {
  const complete = { partial: true, count: 1, selected: 1, open: 0, changed: 0, submitted: false }
  expect(inHistory(complete)).toBe(true)
  for (const change of [
    { changed: 1 },
    { open: 1 },
    { count: 0 },
    { needsAttention: true },
    { target: '2027-05-01' },
    { partial: false },
  ])
    expect(inHistory({ ...complete, ...change })).toBe(false)
  expect(inHistory({ ...complete, partial: false, submitted: true })).toBe(true)
  expect(inHistory({ ...complete, count: 0, newer: 'newer' })).toBe(true)
})
it('distinguishes programme names by campus and uses codes only for same-campus collisions', () => {
  const name = 'Banking and Finance'
  const central = { name, campus: 'Central', code: 'BFN' }
  const east = { ...central, campus: 'East' }
  expect(programmeLocations([central, east])).toEqual(['Central', 'East'])
  expect(programmeLocations([central, east, { name, campus: 'central', code: 'BF2' }])).toEqual([
    'Central · BFN',
    'East',
    'central · BF2',
  ])
})

it('counts programme requirements after applying discipline restrictions', () => {
  expect(
    subjectsFor(nuc, { level: 'Undergraduate', name: 'Banking and Finance' }).rules,
  ).toHaveLength(24)
  expect(subjectsFor(nuc, { level: 'Undergraduate', name: 'Computing' }).rules).toHaveLength(25)
})
