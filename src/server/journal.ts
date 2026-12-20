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
  async history(kind: string, id: string, before = 2147483647): Promise<Stamp[]> {
    return (
      await this.query<Row>(
        'SELECT resource_id, revision,author,recorded,action_name FROM kyoo_history WHERE tenant=? AND kind=? AND resource_id=? AND revision<? ORDER BY revision DESC LIMIT 100',
        [this.tenant, kind, id, before],
      )
    ).map(stamp)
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
