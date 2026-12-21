# Kyoo

[Install Kyoo](https://kyoo-accreditation.web.app/install) · [Privacy policy](https://kyoo-accreditation.web.app/privacy/) · [Support](mailto:kyoo@muwa.io)

Kyoo helps Academic Planning teams run accreditation reviews in Confluence and Jira. It follows each requirement from the edition that introduced it to the evidence a reviewer accepted, the copy an officer filed and the next review date.

Suppose a department supplies thirty exam papers. The approved timetable calls for thirty, but one file is a duplicate and another belongs to last year. Kyoo identifies the two missing papers, puts them in one Jira request and lets the department fix either one first. Reviewers can inspect the original, return a replacement with a reason and approve the exact revision that resolves each gap.

## Install on an Atlassian site

Ask a site administrator to open [Install Kyoo](https://kyoo-accreditation.web.app/install), select **Get app** and choose the Confluence site. Connect Jira on the same site for evidence requests and follow-up work. Open **Kyoo → University settings** in Confluence to configure the institution, spaces, project and participants. Each installation starts with its own records.

## Run a review

1. In **Programmes**, confirm the programme, courses, teaching periods, approved timetable and responsible people. For a university-wide review, use the institution as the subject.
2. In **Standards**, check the issuer, edition and effective dates. A private import stays in draft until a reviewer checks its clauses. Open reviews keep their original edition unless a reviewer explicitly adopts a change.
3. From **Overview**, select **New review**. Check the scope and run discovery. Open **Checklists** to see what was expected, which records qualify and what remains unverified. An internal subset is marked partial and cannot be filed.
4. Use **Requests** to send related gaps to the same owner, inspect replacements and record decisions. Closing Jira work does not approve evidence.
5. In **Submissions**, freeze the approved sources, complete the applicable fields and inspect the export. The designated officer handles external signing and delivery, then records the confirmation. Track inspections, findings, responses, the official decision and the next review on that same record.

The [verification guide](docs/verification.md) covers what was exercised in development, what to retest on another site and how to recover interrupted work.

## Build locally

Use Node.js from [`.nvmrc`](.nvmrc) and npm. A clean checkout can run the checks and produce both bundles without a connected site.

```sh
npm ci
npm run check
```

This runs Biome, Vitest, TypeScript, Vite and the server build. Use `npm test` for the smaller feedback loop. The app runs inside Forge with the current user's product permissions. There is no local demo account or preloaded university.

## Connect a development site

Start with a dedicated development site and verify the active Atlassian account and developer space. The build generates `manifest.yml` from [`forge.yml`](forge.yml), preserving an existing local registration. To work on an existing app from a fresh checkout, set `KYOO_APP_ID` to the complete app ARI before building. Keep the generated manifest, credentials, exports and university files outside version control.

```sh
npm run tools
npm run forge -- login
npm run forge -- whoami
```

Only for a **new** app, run `npm run forge -- register` and select its developer space. Check the generated app ID before deploying. Set `SITE` to the development site hostname, without a scheme or path. Review the requested scopes when prompted.

```sh
npm run build
npm run forge -- deploy -e development
npm run forge -- install -e development -s "$SITE" -p Confluence
npm run forge -- install -e development -s "$SITE" -p Jira
npm run forge -- install list
```

Connect Jira to the same Confluence installation. For an existing installation that needs new scopes, review the changes and use the CLI's upgrade option. Never register an existing project again to fix a missing connection.

Open **Kyoo → University settings** as an administrator. Confirm the university name, time zone, academic sessions, allowed spaces, restricted evidence home, department response space, Jira project, work type and closing transition. Assign the minimum roles required and test access with an ordinary contributor. Check the connections before saving. A fresh installation has no academic records.

Before assigning a request, check that its owner can open the Jira project and the configured department response space in Confluence. A contributor needs to create a page, restrict it and attach a file in that space. The development site uses **Collaborator** in the response space for each contributor. Keep Academic Planning records separate. Test the [upload and access checks](docs/verification.md#access-before-evidence) with each account.

## What is supported

- The version-specific form mappings are the NUC undergraduate Self-Study Form for August 2025 and the ABET undergraduate CAC and EAC questionnaires for 2027–28. Verify the original template, applicability and handoff instructions for the intended cycle. Other standards can support readiness checks or an approved evidence index. A missing official mapping blocks official form output.
- Confluence holds governed originals, revisions and restricted uploads. Jira holds assignments, dates and task links. Teamwork Graph supplies leads that Kyoo checks against source access. Forge SQL stores installation-scoped decisions, dependencies, versions and operation history.
- Optional [Forge AI](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/) is disabled by default. Claude Sonnet 5.5 can propose checks or draft cited text after explicit confirmation. Calls are billable. Kyoo enforces a cumulative US$5 model budget per installation at the listed token rates, with at most 16 attempts per UTC day. Manual review remains available.
- External signing, delivery and accreditor decisions stay with the responsible people. A draft email, downloaded archive or portal preview cannot close a submission.

## Code map

| Location | Responsibility |
| --- | --- |
| [`src/ui`](src/ui) | React Custom UI, navigation and document reader |
| [`src/shared`](src/shared) | Typed inputs, permissions and view models |
| [`src/standards`](src/standards) | Reviewed issuer editions and requirements |
| [`src/forms`](src/forms) | Field mappings, citations, calculations and validation |
| [`src/server`](src/server) | Resolvers, evidence matching, revisions, approvals, jobs and exports |
| [`src/integrations`](src/integrations) | Confluence, Teamwork Graph, Jira and optional Assets access |
| [`tests`](tests) | Regression tests for the review lifecycle and failure cases |
