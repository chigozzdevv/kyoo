import { expect, it } from 'vitest'
import { verifiedSuggestions } from '../src/server/interpret'
import { readModelObject } from '../src/server/modelOutput'

const quote = 'Every school must supply an approved timetable for the current session.'
const rules = [
  {
    quote,
    location: 1,
    clause: 'Teaching records',
    title: 'Timetable',
    applies: 'Each school',
    proof: 'Approved timetable',
    definition: quote,
    exception: '',
    checks: ['Confirm the session and approval.'],
  },
]
const json = JSON.stringify({ rules })
const block = (text: string) => ({ type: 'text', text })
const reply = (content: unknown, finish_reason = 'end_turn') => ({
  finish_reason,
  message: { role: 'assistant', content },
})

it('reads Forge string or multi-block JSON before validating the exact source', () => {
  for (const content of [
    json,
    [block(json)],
    [block(json.slice(0, 17)), block(json.slice(17))],
    [block('```json\n'), block(json), block('\n```')],
  ]) {
    const result = readModelObject(reply(content))
    expect(result).toEqual({ rules })
    expect(verifiedSuggestions({ parts: [quote] }, result)?.[0].quote).toBe(quote)
    expect(verifiedSuggestions({ parts: ['A different record'] }, result)).toBeUndefined()
  }
  expect(readModelObject(reply(json, 'stop'))).toEqual({ rules })
})

it('rejects tool actions, truncated, mixed, unstructured and oversized model replies', () => {
  for (const invalid of [
    undefined,
    reply(json, 'max_tokens'),
    reply(json, 'length'),
    reply(json, 'refusal'),
    { finish_reason: 'stop', message: { role: 'assistant', content: json, tool_calls: [{}] } },
    reply([block(json), { type: 'tool_use', text: '' }]),
    reply([{ text: json }]),
    reply([block(' '.repeat(17000)), block(' '.repeat(17000) + json)]),
    reply('[]'),
    reply('```json\n' + json),
    reply('Here it is ' + json),
    reply(json + json),
    reply('null'),
  ])
    expect(readModelObject(invalid)).toBeUndefined()
})
