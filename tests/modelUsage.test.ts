import { expect, it } from 'vitest'
import { reserveModelCall } from '../src/server/modelUsage'
import { dailyModelLimit } from '../src/shared/access'
import { database } from './db'

it('limits concurrent model calls and lost-response retries per installation and UTC day', async () => {
  const db = database()
  const now = Date.UTC(2026, 9, 31, 23, 59)
  const reserve = (id: number, actor = 'reviewer', tenant = 'campus', at = now) =>
    reserveModelCall(db(actor, tenant), String(id), 'rules', 'extraction', at)
  const concurrent = await Promise.all([reserve(0), reserve(0), reserve(0)])
  expect(concurrent.filter(Boolean)).toHaveLength(1)
  expect(await reserve(0)).toBe(false)
  for (let i = 1; i < dailyModelLimit; i++)
    expect(await reserve(i, i % 2 ? 'reviewer' : 'lead')).toBe(true)
  expect(await reserve(dailyModelLimit, 'another')).toBe(false)
  expect(await reserve(dailyModelLimit, 'another', 'separate')).toBe(true)
  expect(await reserve(0, 'reviewer', 'campus', now + 60000)).toBe(false)
  expect(await reserve(dailyModelLimit, 'reviewer', 'campus', now + 60000)).toBe(true)
})
