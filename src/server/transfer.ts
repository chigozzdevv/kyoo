import { ensure, Problem } from '../shared/errors'
import { CHUNK, MAX_BYTES } from '../shared/source'
import { digest, type Journal, type Query } from './journal'
export const temporary = `CREATE TABLE IF NOT EXISTS kyoo_transfer (
 tenant VARCHAR(80) NOT NULL, packet VARCHAR(80) NOT NULL, seq INT NOT NULL,
 author VARCHAR(80) NOT NULL, expires BIGINT NOT NULL, payload MEDIUMTEXT NOT NULL,
 PRIMARY KEY (tenant,packet,seq)
)`
export class Transfer {
  constructor(
    private query: Query,
    private store: Journal,
  ) {}
  private prefix(id: string) {
    return [this.store.tenant, digest([id, this.store.actor])]
  }
  async save(id: string, seq: number, bytes: string, now = Date.now()) {
    const size = Buffer.byteLength(bytes, 'base64')
    ensure(
      size > 0 &&
        size <= CHUNK &&
        seq >= 0 &&
        seq * CHUNK + size <= MAX_BYTES &&
        Number.isInteger(seq),
      'Invalid upload part.',
    )
    const author = digest(this.store.actor)
    const [usage] = await this.query<{ n: number; latest: number }>(
      'SELECT COUNT(*) AS n,MAX(expires) AS latest FROM kyoo_transfer WHERE tenant=? AND author=? AND expires>? AND NOT (packet=? AND seq=?)',
      [this.store.tenant, author, now, this.prefix(id)[1], seq],
    )
    if (Number(usage.n) >= 180) {
      const minutes = Math.max(1, Math.ceil((Number(usage.latest) - now) / 60000))
      throw new Problem(
        'Too many unfinished uploads. Finish the other uploads or retry in ' +
          minutes +
          (minutes === 1 ? ' minute.' : ' minutes.'),
        'retry',
      )
    }
    try {
      await this.query(
        'INSERT INTO kyoo_transfer (tenant,packet,seq,author,expires,payload) VALUES (?,?,?,?,?,?)',
        [...this.prefix(id), seq, author, now + 60 * 60 * 1000, bytes],
      )
    } catch {
      const [row] = await this.query<{ payload: string; expires: number }>(
        'SELECT payload,expires FROM kyoo_transfer WHERE tenant=? AND packet=? AND seq=?',
        [...this.prefix(id), seq],
      )
      if (row && Number(row.expires) <= now)
        throw new Problem('This upload expired. Choose the original file again.', 'retry')
      if (!row || row.payload !== bytes)
        throw new Problem('Could not save an upload part. Select the file again.', 'retry')
    }
    return { seq }
  }
  async join(id: string, size: number, now = Date.now()) {
    ensure(size > 0 && size <= MAX_BYTES, 'Select a file up to 12 MB.')
    const n = Math.ceil(size / CHUNK),
      parts: Buffer[] = []
    for (let i = 0; i < n; i += 8) {
      const rows = await this.query<{ seq: number; payload: string }>(
        'SELECT seq,payload FROM kyoo_transfer WHERE tenant=? AND packet=? AND expires>? AND seq>=? AND seq<? ORDER BY seq',
        [...this.prefix(id), now, i, Math.min(n, i + 8)],
      )
      for (const r of rows) {
        const next = Buffer.from(r.payload, 'base64')
        ensure(
          Number(r.seq) === parts.length &&
            next.length === Math.min(CHUNK, size - parts.length * CHUNK),
          'Incomplete upload. Choose the file again.',
        )
        parts.push(next)
      }
    }
    ensure(parts.length === n, 'An upload part expired. Choose the file again.')
    return Buffer.concat(parts)
  }
  // A temporary cleanup failure cannot undo a verified Confluence write.
  // The hourly sweep will reclaim any expired parts left behind.
  async finish(id: string) {
    await this.discard(id).catch(() => {})
  }
  discard(id: string) {
    return this.query('DELETE FROM kyoo_transfer WHERE tenant=? AND packet=?', this.prefix(id))
  }
}
export const expire = (query: Query, tenant: string, now = Date.now()) =>
  query('DELETE FROM kyoo_transfer WHERE tenant=? AND expires<=?', [tenant, now])
