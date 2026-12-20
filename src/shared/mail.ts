import { cleanDelivery } from './delivery'
import { ensure } from './errors'
import { allowedTypes, extension } from './source'

export type FileBytes = { name: string; data: Uint8Array }
const utf8 = (text: string) => new TextEncoder().encode(text)
function encode(data: Uint8Array) {
  let value = ''
  for (let i = 0; i < data.length; i += 8190)
    value += btoa(String.fromCharCode(...data.subarray(i, i + 8190)))
  return value
}
const lines = (data: Uint8Array) => encode(data).replace(/(.{76})(?=.)/g, '$1\r\n')
const encoded = (v: string) => '=?UTF-8?B?' + encode(utf8(v)) + '?='
function subject(value: string) {
  const words: string[] = []
  let part = ''
  for (const char of value) {
    if (utf8(part + char).length > 42) {
      words.push(encoded(part))
      part = ''
    }
    part += char
  }
  return [...words, encoded(part)].join('\r\n ')
}
export function safeName(name: string) {
  ensure(
    name.length > 0 &&
      name.length <= 240 &&
      !/[\\/\p{C}"]/u.test(name) &&
      !['.', '..', '__proto__', 'constructor'].includes(name) &&
      cleanDelivery(name),
    'Choose a clean filename for the approved file.',
  )
  return name
}
export function draftEmail(to: string, title: string, body: string, files: FileBytes[]) {
  ensure(
    /^[^\s<>@,;:]+@[^\s<>@,;:]+\.[^\s<>@,;:]+$/.test(to) &&
      cleanDelivery(title) &&
      cleanDelivery(body) &&
      !/[\r\n]/.test(title),
    'Check the recipient and remove any internal links.',
  )
  ensure(
    files.length > 0 && new Set(files.map((f) => f.name)).size === files.length,
    'Confirm the full attachment list.',
  )
  const boundary = 'kyoo_' + crypto.randomUUID()
  const out = [
    'X-Unsent: 1',
    'To: ' + to,
    'Subject: ' + subject(title),
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="' + boundary + '"',
    '',
    '--' + boundary,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    lines(utf8(body.replace(/\r?\n/g, '\r\n'))),
  ]
  for (const { name, data } of files) {
    const type =
      allowedTypes[extension(name) as keyof typeof allowedTypes] ?? 'application/octet-stream'
    const filename = encodeURIComponent(safeName(name)).replace(
      /[!'()*]/g,
      (c) => '%' + c.charCodeAt(0).toString(16),
    )
    const basic = name.replace(/[^\x20-\x7e]/g, '_')
    out.push(
      '--' + boundary,
      'Content-Type: ' + type,
      'Content-Disposition: attachment; filename="' + basic + '";',
      " filename*=UTF-8''" + filename,
      'Content-Transfer-Encoding: base64',
      '',
      lines(data),
    )
  }
  return [...out, '--' + boundary + '--', ''].join('\r\n')
}
