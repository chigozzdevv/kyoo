# Kyoo landing page

Use the Node version in `.nvmrc` and the repository's npm dependencies. Run these commands from the repository root. The page needs no Forge installation or credentials.

| Command | Purpose |
| --- | --- |
| `npm run dev:landing` | Start the local site |
| `npm run build:landing` | Type-check and build a standalone site in `landing/dist/` |
| `npm run preview:landing` | Serve the latest production build locally |

The hero uses `public/campus.jpg` and a narrower crop, `public/campus-portrait.jpg`, for portrait phones. The three white wordmarks are local SVG exports from @atlaskit/logo 23.4.1, using its inverse appearance. See `public/wordmarks/license.txt`.

## Structure

- `src/landing-page.tsx` orders the sections. Edit their copy and markup in `src/sections/`.
- `src/components/` holds the navigation and wordmark. The hero links to installation and the standards preview. The main navigation links to the interactive review.
- `src/review/` uses the app’s exam summary and comparison tables from `../src/ui/evidenceTables.tsx`. Only header fields from the training exercise appear here. Visitors can inspect the two discrepancies and choose papers for a request. The preview sends nothing to Jira or Confluence.
- `src/sections/standards.tsx` uses the same field guidance as the app’s template reader. Each edition shows two fields and a blank extract drawn from their definitions. The original document link opens the mapped PDF or DOCX.
- `src/styles/product.css` imports the app’s styles. The landing Vite config scopes the desk rules to each preview, leaving the rest of the page independent.
- `public/` contains local fonts and licences, frontend skill assets, the link preview and an AI-generated illustration of a fictional campus.

Vite renders the page to HTML. Only the server loads the full form definitions. The browser hydrates the review and form preview separately using the selected fields. The questions use native disclosure controls. Visitors who prefer reduced motion get instant navigation and static section layouts.

## Firebase Hosting

The live site is [kyoo.web.app](https://kyoo.web.app/). The Forge app has a separate deployment. The website uses a stable [install link](https://kyoo.web.app/install) so a change to sharing requires only a Hosting update.

1. Check that the local `manifest.yml` contains Kyoo’s Forge registration. Save the current installation link from Forge Distribution in `landing/installer.local`. Keep that file and the generated Hosting config out of Git.
2. Run `npm run build:landing` and `node scripts/hosting.mjs` from the repository root.
3. With the Firebase CLI signed in, run `firebase deploy --config firebase.generated.json --project kyoo-accreditation --only hosting:kyoo`. Verify both install links reach Kyoo on Atlassian and the logo on [Privacy](https://kyoo.web.app/privacy/) returns home.

The original `kyoo-accreditation.web.app` site forwards existing links. Deploy its redirects separately with `--only hosting:kyoo-accreditation` only when they change.
