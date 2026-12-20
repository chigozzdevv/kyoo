import { readdir, readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { parse } from 'yaml'

const manifest = parse(await readFile('manifest.yml', 'utf8'))
const result = await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  packages: 'external',
  loader: { '.ttf': 'dataurl' },
  outfile: 'src/bundle.js',
  metafile: true,
})
const output = result.metafile.outputs['src/bundle.js']
for (const fn of manifest.modules.function)
  if (!output.exports.some((e) => 'bundle.' + e === fn.handler))
    throw Error('No handler for ' + fn.key)
const paths = Object.keys(result.metafile.inputs)
if (paths.some((p) => /^(mock|tests)\//.test(p)))
  throw Error('Unexpected development asset in server bundle')
for (const file of [
  'src/bundle.js',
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
