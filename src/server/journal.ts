import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { changed, ensure, Problem } from '../shared/errors'
export type Query = <T>(statement: string, params: (string | number)[]) => Promise<T[]>
export type Revision<T> = {
  id: string
  version: number
  by: string
  at: number
  action: string
  data: T
}
export type Stamp = Omit<Revision<never>, 'data'>
type Row = {
  resource_id: string
  revision: number
  author: string
  recorded: number
  action_name: string
  body: string
  operation: string
}
export const digest = (data: unknown) =>
  createHash('sha256').update(JSON.stringify(data)).digest('hex')
// Each action appends a single atomic revision. A unique parent revision prevents lost updates.
// The prior row remains readable for evidence history. Forge limits a request to 1 MiB.
export const ddl = `CREATE TABLE IF NOT EXISTS kyoo_history (
 tenant VARCHAR(80) NOT NULL,
 kind VARCHAR(32) NOT NULL,
 resource_id VARCHAR(128) NOT NULL,
 revision INT NOT NULL,
 author VARCHAR(128) NOT NULL,
 recorded BIGINT NOT NULL,
 action_name VARCHAR(100) NOT NULL,
 operation VARCHAR(64) NOT NULL,
 body MEDIUMTEXT NOT NULL,
 PRIMARY KEY (tenant,kind,resource_id,revision),
 UNIQUE (tenant,kind,resource_id,operation)
)`
function stamp(r: Row): Stamp {
  return {
    id: r.resource_id,
    version: Number(r.revision),
    by: r.author,
    at: Number(r.recorded),
    action: r.action_name,
  }
}
function parse<T>(r: Row): Revision<T> {
  return {
    ...stamp(r),
    data: JSON.parse(
      gunzipSync(Buffer.from(r.body, 'base64'), { maxOutputLength: 12 * 1024 * 1024 }).toString(
        'utf8',
      ),
    ),
  }
}
export class Journal {
  constructor(
    readonly tenant: string,
    readonly actor: string,
    private query: Query,
  ) {}
  async get<T>(kind: string, id: string, version?: number) {
    const rows = await this.query<Row>(
      'SELECT * FROM kyoo_history WHERE tenant=? AND kind=? AND resource_id=? ' +
        (version === undefined ? 'ORDER BY revision DESC' : 'AND revision=?') +
        ' LIMIT 1',
      [this.tenant, kind, id, ...(version === undefined ? [] : [version])],
    )
    return rows.length ? parse<T>(rows[0]) : undefined
  }
  async require<T>(kind: string, id: string, version?: number) {
    const r = await this.get<T>(kind, id, version)
    ensure(r, 'That record is unavailable. Refresh the workspace or check access.', 'access')
    return r
  }
  async heads(kind: string, after = '', limit = 100) {
    ensure(Number.isInteger(limit) && limit > 0 && limit <= 500, 'Invalid page size.')
    return this.query<{ id: string; version: number }>(
      `SELECT resource_id AS id, MAX(revision) AS version FROM kyoo_history WHERE tenant=? AND kind=? AND resource_id>? GROUP BY resource_id ORDER BY resource_id LIMIT ${limit}`,
      [this.tenant, kind, after],
    )
  }
  async list<T>(kind: string, after = '', limit = 100) {
    const ids = await this.heads(kind, after, limit)
    const values: Revision<T>[] = []
    // Keep the SQL response bounded even for large reports.
    for (let i = 0; i < ids.length; i += 4)
      values.push(
        ...(await Promise.all(
          ids.slice(i, i + 4).map((row) => this.require<T>(kind, row.id, Number(row.version))),
        )),
      )
    return values
  }
  // Load only the immutable rows referenced by this version of a report.
  // Bound each response by the stored compressed lengths of its entries.
  async revisions<T>(kind: string, items: { id: string; version: number; bytes: number }[]) {
    const found = new Map<string, Revision<T>>()
    for (let start = 0; start < items.length; ) {
      const batch: typeof items = []
      let budget = 0
      while (start < items.length && batch.length < 80) {
        const item = items[start]
        ensure(item.bytes > 0 && item.version > 0, 'The report references an invalid entry.')
        if (batch.length && budget + item.bytes > 2000000) break
        budget += item.bytes
        batch.push(item)
        start++
      }
      const rows = await this.query<Row>(
        'SELECT * FROM kyoo_history WHERE tenant=? AND kind=? AND (' +
          batch.map(() => '(resource_id=? AND revision=?)').join(' OR ') +
          ')',
        [this.tenant, kind, ...batch.flatMap((v) => [v.id, v.version])],
      )
      for (const row of rows) found.set(row.resource_id, parse<T>(row))
      for (const item of batch)
        ensure(
          found.get(item.id)?.version === item.version,
          'An answer revision is missing. Restore the source version before continuing.',
        )
    }
    return found
  }
  async history(kind: string, id: string, before = 2147483647): Promise<Stamp[]> {
    return (
      await this.query<Row>(
        'SELECT resource_id, revision,author,recorded,action_name FROM kyoo_history WHERE tenant=? AND kind=? AND resource_id=? AND revision<? ORDER BY revision DESC LIMIT 100',
        [this.tenant, kind, id, before],
      )
    ).map(stamp)
  }
  // Cross-record invariants must commit in the same SQL statement. A competing
  // writer will collide with the next revision on at least one record.
  async together(
    writes: {
      kind: string
      id: string
      expected: number
      action: string
      op: string
      data: unknown
    }[],
  ) {
    ensure(writes.length >= 2 && writes.length <= 24, 'Choose between two and 24 changes.')
    const values: (number | string)[] = []
    const rows: string[] = []
    const at = Date.now()
    let total = 0
    const replay: boolean[] = []
    for (const w of writes) {
      ensure(
        w.id.length > 0 && w.id.length <= 128 && Number.isInteger(w.expected) && w.expected >= 0,
        'Invalid record version.',
      )
      const json = JSON.stringify(w.data)
      const body = gzipSync(json).toString('base64')
      total += body.length
      ensure(
        total < 900000 && Buffer.byteLength(json) <= 12 * 1024 * 1024,
        'These records are too large for a single save. Split them into smaller sections.',
      )
      const op = digest([this.actor, w.action, w.op])
      const [head] = await this.query<Row>(
        'SELECT * FROM kyoo_history WHERE tenant=? AND kind=? AND resource_id=? ORDER BY revision DESC LIMIT 1',
        [this.tenant, w.kind, w.id],
      )
      const previous = Number(head?.revision || 0)
      const done = previous === w.expected + 1 && head.operation === op && head.body === body
      ensure(previous === w.expected || done, changed, 'changed')
      replay.push(done)
      rows.push('(?,?,?,?,?,?,?,?,?)')
      values.push(this.tenant, w.kind, w.id, w.expected + 1, this.actor, at, w.action, op, body)
    }
    if (replay.every(Boolean)) return
    ensure(!replay.some(Boolean), changed, 'changed')
    try {
      await this.query(
        'INSERT INTO kyoo_history (tenant,kind,resource_id,revision,author,recorded,action_name,operation,body) VALUES ' +
          rows.join(','),
        values,
      )
    } catch {
      throw new Problem(
        'Refresh both records to check whether the save completed. A newer version may already exist.',
        'changed',
      )
    }
  }
  async append<T>(
    kind: string,
    id: string,
    expected: number,
    action: string,
    op: string,
    data: T,
  ): Promise<Revision<T>> {
    ensure(
      id.length > 0 && id.length <= 128 && Number.isInteger(expected) && expected >= 0,
      'Invalid record version.',
    )
    const version = expected + 1,
      at = Date.now()
    const json = JSON.stringify(data)
    const body = gzipSync(json).toString('base64')
    ensure(
      body.length < 900000 && Buffer.byteLength(json) <= 12 * 1024 * 1024,
      'This record is too large. Split it into smaller sections and link to the original files.',
    )
    const operation = digest([this.actor, action, op])
    const replay = async () => {
      const [r] = await this.query<Row>(
        'SELECT * FROM kyoo_history WHERE tenant=? AND kind=? AND resource_id=? AND operation=? LIMIT 1',
        [this.tenant, kind, id, operation],
      )
      if (r && Number(r.revision) === version && r.body === body) return parse<T>(r)
      throw new Problem(changed, 'changed')
    }
    const head = await this.get<T>(kind, id)
    if ((head?.version ?? 0) !== expected) return replay()
    try {
      await this.query(
        'INSERT INTO kyoo_history (tenant,kind,resource_id,revision,author,recorded,action_name,operation,body) VALUES (?,?,?,?,?,?,?,?,?)',
        [this.tenant, kind, id, version, this.actor, at, action, operation, body],
      )
    } catch {
      if (await this.get(kind, id, version)) return replay()
      throw new Problem(
        'We could not confirm the save. Refresh this record before retrying.',
        'retry',
      )
    }
    return { id, version, by: this.actor, at, action, data }
  }
}
