import { expect, it } from 'vitest'
import {
  modelBalance,
  recordModelUsage,
  reserveModelCall,
  withinHold,
  withinTariff,
} from '../src/server/modelUsage'
import {
  assistedReadingModel,
  dailyModelLimit,
  modelHoldUSD,
  modelLimitUSD,
} from '../src/shared/access'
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

it('checks the current Sonnet price and bounds the encoded prompt before spending', () => {
  const active = {
    model: assistedReadingModel.id,
    status: 'active',
    class: 'sonnet',
    pricing: { inputCreditsPerMillionTokens: 20, outputCreditsPerMillionTokens: 20 },
  } as const
  expect(withinTariff(active)).toBe(true)
  expect(withinTariff()).toBe(false)
  expect(withinTariff({ ...active, status: 'deprecated' })).toBe(false)
  expect(withinTariff({ ...active, model: 'unknown' })).toBe(false)
  expect(
    withinTariff({ ...active, pricing: { ...active.pricing, outputCreditsPerMillionTokens: 21 } }),
  ).toBe(false)
  expect(
    withinTariff({ ...active, pricing: { ...active.pricing, inputCreditsPerMillionTokens: 21 } }),
  ).toBe(false)
  expect(withinHold({ content: '文'.repeat(17000) })).toBe(true)
  expect(withinHold({ content: '文'.repeat(28000) })).toBe(false)
})

it('holds earlier unmetered calls across upgrades and settles reported tokens only once', async () => {
  const db = database(),
    writer = db('first')
  const now = Date.UTC(2026, 0, 2)
  await writer.append('model-usage', '2026-01-01', 0, 'Reserved model call', 'prior', {})
  expect((await modelBalance(writer, now)).reserved).toBe(modelHoldUSD)
  expect(await reserveModelCall(writer, 'new', 'source', 'sonnet', now)).toBe(true)
  const tokens = { input_tokens: 300, output_tokens: 240, total_tokens: 540 }
  expect(await recordModelUsage(writer, 'new')).toBe(false)
  expect(await recordModelUsage(writer, 'new', { ...tokens, output_tokens: -2 })).toBe(false)
  expect(await recordModelUsage(writer, 'new', { ...tokens, total_tokens: 541 })).toBe(false)
  expect(await recordModelUsage(db('other'), 'new', tokens)).toBe(false)
  expect((await modelBalance(writer, now)).reserved).toBe(modelHoldUSD * 2)
  const duplicate = await Promise.all([
    recordModelUsage(writer, 'new', tokens),
    recordModelUsage(writer, 'new', tokens),
  ])
  expect(duplicate.filter(Boolean)).toHaveLength(1)
  expect(await recordModelUsage(writer, 'new', tokens)).toBe(false)
  expect(await modelBalance(writer, now)).toEqual({
    today: 1,
    available: 4.797,
    measured: 0.003,
    reserved: 0.2,
  })
  expect((await modelBalance(db('first', 'different'), now)).available).toBe(modelLimitUSD)
})

it('blocks competing users at the last reservation and does not refill funds at midnight', async () => {
  const db = database(),
    writer = db('one'),
    another = db('two')
  const day = 86400000
  const n = modelLimitUSD / modelHoldUSD
  const reserve = (i: number, s = writer) =>
    reserveModelCall(s, 'op' + i, 'draft', 'sonnet', i * day)
  for (let i = 0; i < n - 1; i++) expect(await reserve(i)).toBe(true)
  const race = await Promise.all([reserve(n), reserve(n + 1, another)])
  expect(race.filter(Boolean)).toHaveLength(1)
  expect((await modelBalance(another)).available).toBe(0)
  expect(await reserve(n + 3)).toBe(false)
  expect(await recordModelUsage(writer, 'op0', { input_tokens: 10, output_tokens: 15 })).toBe(true)
  expect(await reserve(n + 4)).toBe(false)
  expect(await recordModelUsage(writer, 'op1', { input_tokens: 12, output_tokens: 14 })).toBe(true)
  expect(await reserve(n + 5, another)).toBe(true)
  expect(await reserve(n + 6)).toBe(false)
})
