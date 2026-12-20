import { randomUUID } from 'node:crypto'
import type { ModelDetails, Usage } from '@forge/llm'
import {
  assistedReadingModel,
  dailyModelLimit,
  modelHoldUSD,
  modelLimitUSD,
} from '../shared/access'
import { Problem } from '../shared/errors'
import { digest, type Journal } from './journal'

// All internal amounts are integer millionths of a US dollar. Forge lists
// credits per million tokens. Each input credit costs $0.10 and output $0.50.
// Refuse an unknown or higher tariff before reserving or sending any text.
const unit = 1_000_000
const ceiling = modelLimitUSD * unit
const hold = modelHoldUSD * unit
const rates = { input: 2, output: 10 }
export const maxOutputTokens = 3000
export function withinTariff(details?: ModelDetails) {
  const p = details?.pricing
  return (
    !!p &&
    details?.model === assistedReadingModel.id &&
    details.status === 'active' &&
    Number.isFinite(p.inputCreditsPerMillionTokens) &&
    p.inputCreditsPerMillionTokens > 0 &&
    Number.isFinite(p.outputCreditsPerMillionTokens) &&
    p.outputCreditsPerMillionTokens > 0 &&
    p.inputCreditsPerMillionTokens <= rates.input * 10 &&
    p.outputCreditsPerMillionTokens <= rates.output * 2
  )
}

export function withinHold(prompt: unknown) {
  // Reserve a token per encoded byte plus additional message framing.
  const input = Buffer.byteLength(JSON.stringify(prompt)) + 8192
  return input * rates.input + maxOutputTokens * rates.output <= hold
}

type Account = { measured: number; reserved: number; stopped?: boolean }
type Attempt = { day: string; attempt: string; held?: number; cost?: number }
const claim = (store: Journal, operation: string) => digest([store.actor, operation])
const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10)
const available = (a: Account) => (a.stopped ? 0 : Math.max(0, ceiling - a.measured - a.reserved))

async function account(store: Journal) {
  const row = await store.get<Account>('model-budget', 'installation')
  if (row) return row
  // An upgrade must not give an existing installation a fresh allowance.
  // Unmetered attempts from earlier versions retain the full reservation.
  const prior = await store.heads('model-usage', '', Math.ceil(ceiling / hold))
  return {
    version: 0,
    data: {
      measured: 0,
      reserved: prior.reduce((n, d) => n + Number(d.version) * hold, 0),
    } as Account,
  }
}

export async function modelBalance(store: Journal, now = Date.now()) {
  const [ledger, daily] = await Promise.all([account(store), store.get('model-usage', utcDay(now))])
  return {
    available: available(ledger.data) / unit,
    reserved: ledger.data.reserved / unit,
    measured: ledger.data.measured / unit,
    today: daily?.version ?? 0,
  }
}

// A unique actor/request pair, daily limit and cumulative reservation commit in
// one INSERT. A concurrent update to any of them cancels this attempt.
export async function reserveModelCall(
  store: Journal,
  operation: string,
  kind: string,
  model: string,
  now = Date.now(),
) {
  const day = utcDay(now)
  const [daily, ledger] = await Promise.all([store.get('model-usage', day), account(store)])
  if ((daily?.version ?? 0) >= dailyModelLimit || available(ledger.data) < hold) return false
  try {
    const attempt = randomUUID()
    await store.together([
      {
        kind: 'model-call',
        id: claim(store, operation),
        expected: 0,
        action: 'Claimed model request',
        op: operation,
        data: { day, attempt, held: hold },
      },
      {
        kind: 'model-usage',
        id: day,
        expected: daily?.version ?? 0,
        action: 'Reserved model call',
        op: operation,
        data: { kind, model, attempt },
      },
      {
        kind: 'model-budget',
        id: 'installation',
        expected: ledger.version,
        action: 'Reserved model spend',
        op: operation,
        data: { ...ledger.data, reserved: ledger.data.reserved + hold },
      },
    ])
    return true
  } catch (e) {
    if (e instanceof Problem && e.code === 'changed') return false
    throw e
  }
}

// Only an actual usage report can release funds. A timeout, bad report or
// failed settlement leaves the hold in place without retrying paid work.
export async function recordModelUsage(store: Journal, operation: string, usage?: Usage) {
  const input = usage?.input_tokens ?? -1,
    output = usage?.output_tokens ?? -1
  if (
    !Number.isSafeInteger(input) ||
    !Number.isSafeInteger(output) ||
    input <= 0 ||
    output < 0 ||
    (usage?.total_tokens !== undefined && usage.total_tokens !== input + output)
  )
    return false
  const cost = input * rates.input + output * rates.output
  const id = claim(store, operation)
  for (let n = 0; n < 3; n++) {
    const [call, ledger] = await Promise.all([
      store.get<Attempt>('model-call', id),
      store.get<Account>('model-budget', 'installation'),
    ])
    if (!call?.data.held || call.version !== 1 || !ledger || ledger.data.reserved < call.data.held)
      return false
    const current = ledger.data
    try {
      await store.together([
        {
          kind: 'model-call',
          id,
          expected: call.version,
          action: 'Recorded model tokens',
          op: operation,
          data: { ...call.data, held: 0, input, output, cost },
        },
        {
          kind: 'model-budget',
          id: 'installation',
          expected: ledger.version,
          action: 'Counted model spend',
          op: operation,
          data: {
            measured: current.measured + cost,
            reserved: current.reserved - call.data.held,
            stopped: !!current.stopped || cost > call.data.held,
          },
        },
      ])
      return true
    } catch (e) {
      if (!(e instanceof Problem && e.code === 'changed')) throw e
    }
  }
  return false
}
