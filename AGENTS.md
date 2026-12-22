# Kyoo

Kyoo helps universities prepare for accreditation in Confluence and Jira. A reviewer
must be able to trace a filed answer back to the exact evidence they approved.

## Where to work

- Start with `src/ui/` for the React workspace. Follow calls through `src/index.ts`
  to the resolvers in `src/server/` and Atlassian clients in `src/integrations/`.
- Check `src/standards/` and `src/forms/` together when changing requirements or
  exports. Verify the accreditor, edition and applicable programme before editing.
- `landing/` is the public website. Keep its interactive example separate from
  the installed app. Never substitute sample records for missing evidence.

## Review rules

- Check roles and source permissions on the server. A Teamwork Graph match
  identifies a candidate. Verify access in Confluence before reading it.
- Track approval per file revision. Returning one file must preserve the other
  approvals. Closing a Jira issue alone cannot approve evidence.
- Preserve independent review and version checks. Flag affected decisions when
  a source changes and keep the filed package and receipt intact.
- Keep drafting, approval, signature and filing distinct. A generated form is
  still a draft until reviewed. Never invent evidence, signatures or receipts.

## Verification

Use the Node version in `.nvmrc` and run `npm ci` from the root on a fresh checkout.

- For app changes, run `npm run check` for lint, tests, type checking and builds.
  For a focused regression, use `npm test -- tests/returns.test.ts` or the relevant suite.
- For website changes, use `npm run dev:landing` and `npm run build:landing` separately.
- For live upload checks, use a development site and separate contributor and
  reviewer accounts. Upload two PDFs, accept one, return the other, resubmit it
  and verify both revisions and the Jira status. Report which steps ran live.

## Forge and Git

- Edit `forge.yml`. The build generates local `manifest.yml` and prefers its
  existing app ID over `KYOO_APP_ID`. Verify the target before deployment.
- Keep the shared installation unlicensed. For a licensed release, configure
  the shared manifest first, set `KYOO_MARKETPLACE_ID` to the separate UUID
  and run `npm run build:marketplace`. Deploy only from the printed release
  directory. Keep cleanup and privacy reporting available after expiry.
- Keep `kyoo.md`, `mock/`, `.kyoo/`, academic records, exports, credentials and
  signed installer URLs out of Git. Change source files instead of generated bundles.
