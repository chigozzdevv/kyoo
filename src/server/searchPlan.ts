import { randomUUID } from 'node:crypto'
import type { DirectoryRow } from '../shared/directory'
import type { Review, SearchState, SourcePage } from '../shared/review'
import type { Active } from './context'

export function startSearch(c: Active, r: Review, p?: DirectoryRow): SearchState {
  const pages: SourcePage[] = [
    { source: 'Confluence', term: r.name.slice(0, 145) },
    { source: 'Jira', term: r.name.slice(0, 145) },
    { source: 'Restricted uploads', term: c.cfg.home },
    { source: 'Previous review', term: '' },
  ]
  if (p?.anchor) pages.unshift({ source: 'Teamwork Graph', term: p.anchor })
  if (p?.code) pages.push({ source: 'Confluence', term: p.code.slice(0, 145) })
  if (r.selected.some((k) => r.edition.rules.find((rule) => rule.id === k)?.method === 'calendar'))
    pages.push({ source: 'Confluence', term: 'academic calendar' })
  return {
    id: randomUUID(),
    by: c.actor,
    start: Date.now(),
    pages,
    read: [],
    seen: [],
    failed: [],
    coverage: [],
    processed: 0,
    warnings: 0,
    attempt: 0,
  }
}
