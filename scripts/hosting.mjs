import { readFile, writeFile } from 'node:fs/promises'
import { parse } from 'yaml'

// Keep the signed distribution URL out of the repository and the static build.
const installer = (await readFile('landing/installer.local', 'utf8')).trim()
const { app } = parse(await readFile('manifest.yml', 'utf8'))
const link = new URL(installer)
const id = app.id?.split('/').at(-1)
if (
  !id ||
  link.origin !== 'https://developer.atlassian.com' ||
  link.username ||
  link.password ||
  link.hash ||
  link.pathname !== `/console/install/${id}` ||
  !link.searchParams.get('signature') ||
  link.searchParams.getAll('product').sort().join(',') !== 'confluence,jira'
) {
  throw Error('Expected the Kyoo distribution link for Confluence and Jira')
}

const home = 'https://kyoo.web.app'
const redirect = (source, destination) => ({ source, destination, type: 302 })
const primary = {
  site: 'kyoo',
  public: 'landing/dist',
  ignore: ['**/.*', '**/node_modules/**', '**/*.map'],
  redirects: [redirect('/install', installer), redirect('/install/', installer)],
  headers: [
    {
      source: '**',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        {
          key: 'Content-Security-Policy',
          value:
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        },
      ],
    },
  ],
}
const legacy = {
  site: 'kyoo-accreditation',
  redirects: [
    redirect('/', `${home}/`),
    redirect('/index.html', `${home}/`),
    ...['/privacy', '/privacy/', '/privacy/index.html'].map((path) =>
      redirect(path, `${home}/privacy/`),
    ),
    ...['/install', '/install/'].map((path) => redirect(path, `${home}/install`)),
  ],
}

await writeFile(
  'firebase.generated.json',
  JSON.stringify({ hosting: [primary, legacy] }, null, 2),
  {
    mode: 0o600,
  },
)
