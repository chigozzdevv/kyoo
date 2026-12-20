import { DatabaseSync } from 'node:sqlite'
import { ddl, Journal, type Query } from '../src/server/journal'
export function sqliteQuery(schema: string) {
  const db = new DatabaseSync(':memory:')
  db.exec(schema)
  const query: Query = async <T>(statement: string, values: (string | number)[]) => {
    const s = db.prepare(statement)
    if (statement.startsWith('SELECT')) return s.all(...values) as T[]
    s.run(...values)
    return []
  }
  return query
}
export function database() {
  const query = sqliteQuery(ddl)
  return (actor = 'a', site = 'one') => new Journal(site, actor, query)
}
