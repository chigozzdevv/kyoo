import { expect, it } from 'vitest'
import { pageIdentity } from '../src/shared/page'

it('accepts local Confluence page links and IDs for traversal', () => {
  const origin = 'https://tenant.example'
  for (const path of [
    '/wiki/spaces/REG/pages/42/Planning+Office?x=1',
    '/wiki/pages/viewpage.action?pageId=42&pageVersion=17',
    '/wiki/spaces/REG/attachments/42#notes',
  ]) {
    expect(pageIdentity(origin + path, origin)).toBe('42')
  }
  expect(pageIdentity(' 42 ', origin)).toBe('42')
  for (const raw of [
    origin + '/wiki/spaces/REG/pages/42oops',
    'https://other.example/wiki/pages/42',
    origin + '/unrelated?pageId=42',
    'https://invalid:abc',
    '0',
    '232.5',
    '',
  ])
    expect(() => pageIdentity(raw, origin)).toThrow()
})
