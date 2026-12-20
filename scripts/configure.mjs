import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { parse, stringify } from 'yaml'

// Keep the Forge registration and the generated manifest local to this checkout.
const read = async (name) => parse(await readFile(name, 'utf8'))
const template = await read('forge.yml')
const target = 'manifest.yml'
const existing = existsSync(target) ? await read(target) : undefined
const id = existing?.app?.id ?? process.env.KYOO_APP_ID
if (id) {
  if (!/^ari:cloud:ecosystem::app\/[0-9a-f-]{36}$/i.test(id)) {
    throw Error('Check your Forge app registration in manifest.yml or KYOO_APP_ID')
  }
  template.app.id = id
}
const next = stringify(template, { lineWidth: 0 })
if (!existing || stringify(existing, { lineWidth: 0 }) !== next) {
  await writeFile(target, next, { mode: 0o600 })
}

