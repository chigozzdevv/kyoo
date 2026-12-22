import { digest, type Query } from './journal'

export const checksDdl = `CREATE TABLE IF NOT EXISTS kyoo_checks (
  tenant VARCHAR(80) NOT NULL,
  bucket VARCHAR(16) NOT NULL,
  entry_id VARCHAR(64) NOT NULL,
  audience VARCHAR(64) NOT NULL,
  logged BIGINT NOT NULL,
  expires BIGINT NOT NULL,
  seen BIGINT NOT NULL,
  body TEXT NOT NULL,
  PRIMARY KEY (tenant,bucket,entry_id)
)`
export type Bucket = 'signal' | 'job' | 'notice' | 'page' | 'retry' | 'privacy'
export const dayMs = 86400000
type Row = { entry_id: string; logged: number; body: string }
export type Entry<T> = { id: string; at: number; data: T }
const decode = <T>(rows: Row[]): Entry<T>[] =>
  rows.map((r) => ({ id: r.entry_id, at: Number(r.logged), data: JSON.parse(r.body) as T }))

// Short-lived operational records stay separate from the immutable academic journal.
export class Checks {
  constructor(
    readonly tenant: string,
    private execute: Query,
  ) {}
  async exists(bucket: Bucket, operation: unknown, audience: string, now = Date.now()) {
    const id = digest([this.tenant, bucket, audience, operation])
    const [item] = await this.execute(
      'SELECT entry_id FROM kyoo_checks WHERE tenant=? AND bucket=? AND entry_id=? AND expires>?',
      [this.tenant, bucket, id, now],
    )
    return Boolean(item)
  }
  async save<T>(
    bucket: Bucket,
    operation: unknown,
    audience: string,
    data: T,
    at = Date.now(),
    ttl = 14 * dayMs,
  ) {
    const id = digest([this.tenant, bucket, audience, operation])
    const row = [this.tenant, bucket, id]
    try {
      await this.execute(
        'INSERT INTO kyoo_checks (tenant,bucket,entry_id,audience,logged,expires,seen,body) VALUES (?,?,?,?,?,?,?,?)',
        [...row, audience, at, at + ttl, 0, JSON.stringify(data)],
      )
      return true
    } catch (e) {
      // Duplicated events, retried queue pages and repeated deadlines are harmless.
      const [prior] = await this.execute(
        'SELECT entry_id FROM kyoo_checks WHERE tenant=? AND bucket=? AND entry_id=?',
        row,
      )
      if (!prior) throw e
      return false
    }
  }
  async list<T>(
    bucket: Bucket,
    options: { audience?: string; unseen?: boolean; limit?: number; now?: number } = {},
  ) {
    const { audience, unseen, limit = 40, now = Date.now() } = options
    const count = Number.isSafeInteger(limit) ? Math.max(1, Math.min(200, limit)) : 40
    const rows = await this.execute<Row>(
      'SELECT entry_id,logged,body FROM kyoo_checks WHERE tenant=? AND bucket=? AND expires>?' +
        (audience !== undefined ? ' AND audience=?' : '') +
        (unseen ? ' AND seen=0' : '') +
        ' ORDER BY logged DESC,entry_id DESC LIMIT ' +
        count,
      [this.tenant, bucket, now, ...(audience !== undefined ? [audience] : [])],
    )
    return decode<T>(rows)
  }
  async signals<T>(keys: string[], now = Date.now()) {
    const unique = [...new Set(keys)]
    const items: Entry<T>[] = []
    for (let i = 0; i < unique.length; i += 80) {
      const part = unique.slice(i, i + 80)
      const rows = await this.execute<Row>(
        'SELECT entry_id,logged,body FROM kyoo_checks WHERE tenant=? AND bucket=? AND expires>? AND audience IN (' +
          part.map(() => '?').join(',') +
          ') ORDER BY logged DESC LIMIT 400',
        [this.tenant, 'signal', now, ...part],
      )
      items.push(...decode<T>(rows))
    }
    return items
  }
  async dismiss(actor: string, ids: string[], now = Date.now()) {
    const unique = [...new Set(ids)]
    if (!unique.length) return
    await this.execute(
      'UPDATE kyoo_checks SET seen=? WHERE tenant=? AND bucket=? AND audience=? AND seen=0 AND entry_id IN (' +
        unique.map(() => '?').join(',') +
        ')',
      [now, this.tenant, 'notice', this.person(actor), ...unique],
    )
  }
  person(actor: string) {
    return digest([this.tenant, 'person', actor])
  }
  async expire(now = Date.now()) {
    await this.execute('DELETE FROM kyoo_checks WHERE tenant=? AND expires<=?', [this.tenant, now])
  }
}
