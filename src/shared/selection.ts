import { ensure } from './errors'
import { extension, MAX_BYTES, type Ref } from './source'

export const receiptFormats = ['pdf', 'txt', 'eml', 'png', 'jpg', 'jpeg']
export function isReceiptFile(kind: Ref['kind'], title: string) {
  return kind === 'file' && receiptFormats.includes(extension(title))
}

// Native choosers can hide valid files based on OS type associations.
// Apply the same rules to a chosen or dropped batch before starting any write.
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
    ensure(file.name.length <= 146, 'Shorten the file name to 146 characters or less.')
    ensure(
      file.name.length > suffix.length && choices.has(suffix),
      file.name + ' — choose ' + Array.from(choices).join(', ') + '.',
    )
    ensure(
      file.size > 0 && file.size <= MAX_BYTES,
      file.name + ' — choose a non-empty file of up to 12 MB.',
    )
  }
}
