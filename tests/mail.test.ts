import { expect, it } from 'vitest'
import { confirmReceipt } from '../src/server/filing'
import { draftEmail, safeName } from '../src/shared/mail'
import type { Proof } from '../src/shared/source'

const file = { name: 'Faculté.pdf', data: Uint8Array.from({ length: 35000 }, (_, i) => i % 249) }
it('preserves exact bytes and marks composed MIME mail as unsent', () => {
  const eml = draftEmail('office@example.invalid', 'Études '.repeat(30), 'Approved document.', [
    file,
  ])
  expect(eml).toContain('X-Unsent: 1')
  expect(eml).toContain("filename*=UTF-8''Facult%C3%A9.pdf")
  const data = eml.split('base64\r\n\r\n')[2].split('\r\n--')[0]
  expect(Buffer.from(data, 'base64').equals(file.data)).toBe(true)
  expect(data.split('\r\n').every((s) => s.length <= 76)).toBe(true)
  expect(() =>
    confirmReceipt(
      { date: '2025-01-10', reference: 'RECORD', observed: 'Verified' },
      { kind: 'file' } as Proof,
      'copy.eml',
      eml + '\r\nSent 2025-01-10 RECORD',
      [],
      'UTC',
    ),
  ).toThrow(/draft/)
})
it('rejects control characters, hidden links and unsafe paths', () => {
  for (const s of ['../foo', 'sub\\doc', 'a"b', 'a\rbc', '__proto__'])
    expect(() => safeName(s)).toThrow()
  for (const value of ['x\r\nBcc: other', 'https://example.atlassian.net/wiki'])
    expect(() => draftEmail('office@example.invalid', value, 'Body', [file])).toThrow()
})
