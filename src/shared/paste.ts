import { ensure } from './errors'
import { allowedTypes, extension, MAX_BYTES } from './source'

export function pastedSource(name: string, value: string) {
  const title = name.trim()
  const ext = extension(title)
  ensure(
    title.length <= 146 &&
      /^[\p{L}\p{N} _().-]+\.(?:txt|csv)$/iu.test(title) &&
      (ext === 'txt' || ext === 'csv'),
    'Name this copy with a .txt or .csv extension.',
  )
  ensure(value.trim() && !value.includes('\0'), 'Paste readable text or table rows.')
  const file = new File([value], title, { type: allowedTypes[ext] })
  ensure(file.size <= MAX_BYTES, 'Split this copy into files of up to 12 MB.')
  return file
}
export function checkSelection(files: readonly File[], multiple: boolean, accept: string) {
  ensure(files.length > 0, 'Choose a supported file.')
  ensure(multiple || files.length === 1, 'Choose one file for this record.')
  const choices = new Set(
    accept
      .toLowerCase()
      .split(',')
      .map((x) => x.trim()),
  )
  for (const file of files) {
    const suffix = '.' + extension(file.name)
    ensure(choices.has(suffix), file.name + ' — choose ' + Array.from(choices).join(', ') + '.')
    ensure(
      file.size > 0 && file.size <= MAX_BYTES,
      file.name + ' — choose a non-empty file of up to 12 MB.',
    )
  }
}
