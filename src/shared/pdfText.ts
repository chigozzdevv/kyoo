// Keep search and the reader's text export on the same page boundaries.
export function pdfPageText(items: readonly object[]) {
  let text = ''
  for (const item of items) {
    if ('str' in item && typeof item.str === 'string')
      text += item.str + ('hasEOL' in item && item.hasEOL ? '\n' : ' ')
  }
  return text
    .replaceAll('\0', '')
    .replace(/[ \u00a0]+/g, ' ')
    .replace(/ *\t */g, '\t')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export const plainText = (pages: readonly string[]) => pages.join('\n\n\f\n\n')
