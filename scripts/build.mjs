import { cp, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'esbuild'
import { parse, stringify } from 'yaml'

const manifest = parse(await readFile('manifest.yml', 'utf8'))
if (manifest.app.licensing) throw Error('Keep the shared Kyoo registration unlicensed.')
const marketplace = process.argv.includes('--marketplace')
let directory = '.'
if (marketplace) {
  const id = process.env.KYOO_MARKETPLACE_ID ?? ''
  const ari = 'ari:cloud:ecosystem::app/' + id
  if (!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id))
    throw Error('Set KYOO_MARKETPLACE_ID to the licensed registration UUID.')
  if (!manifest.app.id || manifest.app.id.toLowerCase() === ari.toLowerCase())
    throw Error('Marketplace requires a separate app ID from the shared installation.')
  manifest.app.id = ari
  manifest.app.licensing = { enabled: true }
  manifest.permissions.scopes.push('report:personal-data')
  manifest.modules.function.push({
    key: 'privacy',
    handler: 'bundle.reportProfiles',
    timeoutSeconds: 180,
  })
  manifest.modules.scheduledTrigger.push({
    key: 'profile-privacy',
    function: 'privacy',
    interval: 'hour',
  })
  await mkdir('.kyoo/marketplace', { recursive: true })
  directory = await mkdtemp('.kyoo/marketplace/release-')
}
const outfile = join(directory, 'src/bundle.js')
const result = await build({
  entryPoints: [marketplace ? 'src/marketplace.ts' : 'src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  packages: 'external',
  loader: { '.ttf': 'dataurl' },
  outfile,
  metafile: true,
})
const output = result.metafile.outputs[outfile]
for (const fn of manifest.modules.function)
  if (!output.exports.some((e) => 'bundle.' + e === fn.handler))
    throw Error('No handler for ' + fn.key)
const paths = Object.keys(result.metafile.inputs)
if (paths.some((p) => /^(mock|tests)\//.test(p)))
  throw Error('Unexpected development asset in server bundle')
for (const file of [
  outfile,
  ...(await readdir('static/workspace', { recursive: true }))
    .filter((f) => /\.(js|html|css)$/.test(f))
    .map((f) => 'static/workspace/' + f),
]) {
  if (
    /Cedarfield University|kyoo\.mock|Simulate sending|View as recipient|sampleStandard|Simulate submission/.test(
      await readFile(file, 'utf8'),
    )
  )
    throw Error('Development data in ' + file)
}
if (marketplace) {
  await cp('static/workspace', join(directory, 'static/workspace'), { recursive: true })
  const { name, version, dependencies, engines } = JSON.parse(
    await readFile('package.json', 'utf8'),
  )
  await writeFile(
    join(directory, 'package.json'),
    JSON.stringify({ name, version, private: true, dependencies, engines }, null, 2),
  )
  await writeFile(join(directory, 'manifest.yml'), stringify(manifest), { mode: 0o600 })
  console.log(directory)
}
