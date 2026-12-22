# Kyoo

**Prepare for university accreditation in Confluence and Jira.**

Kyoo helps Academic Planning teams see which requirements a department meets, what evidence is missing and who needs to supply it. When a panel questions a figure, a reviewer can open the filed answer and follow its citation to the exact document that supported it.

[Install Kyoo](https://kyoo.web.app/install) · [Try a review](https://kyoo.web.app/#review) · [Watch the demo](https://youtu.be/6KRU12pKujM)

## How a review works

1. **Set the scope.** Choose the programme or institution, accreditation body and review cycle. Kyoo builds a checklist from the applicable edition of the standard.
2. **Check the evidence.** Kyoo uses **Atlassian Teamwork Graph** to find related Confluence records. Reviewers can compare what each requirement calls for with the original files.
3. **Request corrections.** Group missing records in a Jira request with an owner and a due date. Contributors upload replacements or link existing records. Reviewers accept each revision or return it with a reason.
4. **Prepare the submission.** Freeze the approved evidence, draft the self-study, verify citations against the source passages and inspect the export.
5. **File the package.** The authorised officer signs and delivers it through the accreditor’s required channel, then records the receipt alongside the exact form and attachments sent.
6. **Manage the visit.** Share selected exhibits with the panel, assign findings to departments and review their responses. Record the decision and next review date.

In the [Greenfield University demo](https://youtu.be/6KRU12pKujM?t=54), exam papers are one of 24 requirements. The department supplies 30 PDFs for 30 exams. A duplicate and a paper from the wrong session leave two exams uncovered. When one replacement is missing a page, the reviewer sends just that file back. The other approval stands.

## Supported standards

| Body | Review and output |
| :--- | :--- |
| [NUC](src/standards/nuc.ts) | August 2025 undergraduate Self-Study Form and attachments for Nigeria’s National Universities Commission |
| [ABET](src/standards/abet.ts) | 2027–28 undergraduate Self-Study Questionnaires for computing (CAC) and engineering (EAC) |
| [HLC](src/standards/institutional.ts) | Institutional readiness and evidence index for the Higher Learning Commission’s September 2025 criteria |
| [MSCHE](src/standards/institutional.ts) | Institutional readiness and evidence index for the 14th and 15th editions of the Middle States Commission on Higher Education standards |

[Explore the forms](https://kyoo.web.app/#standards) and confirm the edition for your cycle. Where Kyoo has no matching template, complete the official document separately and attach it to the approved evidence.

Universities can import their own standards. A private edition stays in draft until a reviewer approves its clauses in **Standards**. Academic Planning can compare editions and start a linked review under a newer one. Earlier decisions remain available.

## Get started

1. As a site administrator, open [Install Kyoo](https://kyoo.web.app/install), select **Get app** and choose the Confluence site. Connect Jira on the same site.
2. In Confluence, open **Apps → Kyoo**. Enter the university name, campus, time zone and academic sessions. Choose the spaces Kyoo can search, a restricted page for evidence, a department reply space and a private Jira project. Assign roles, then select **Test connections** and **Save settings**.
3. For a programme review, confirm the courses, teaching periods, approved timetable and owners in **Programmes**. Institutional reviews use the university directly.
4. Select **Overview → New review**. Confirm the requirements and choose **Find evidence**. Open **Checklists** to inspect matches and **Requests** to track corrections.

Once the full checklist is approved, continue in **Submissions**. A partial review can produce an internal evidence index but cannot be filed.

<details>
<summary>Roles and access checks</summary>

| Role | Responsibility |
| :--- | :--- |
| Academic Planning | Set the scope, coordinate requests and track deadlines across departments. |
| Contributor | Supply evidence and respond to assigned corrections or panel questions. |
| Academic reviewer | Check applicability, approve specific revisions and review cited answers. |
| Authorised officer | Inspect the package and record delivery for an assigned submission. |
| Visiting panel | Inspect exhibits shared for a particular visit while access is active. |
| Standards editor | Inspect shared standards independently of private university records. |

In **University settings**, select the Jira work type and specify the completion transition if several lead to Done. Set the retention period and limit access to the page used for approved copies.

Kyoo roles work alongside Jira and Confluence permissions. Before collecting evidence, check that a contributor can open the assigned Jira issue and create a restricted page with an attachment in the reply space. Verify that an unrelated account cannot open the file.

Independent review is on by default. Use separate accounts to supply and approve evidence, and to draft and approve form answers. Closing a Jira issue cannot approve evidence.

</details>

<details>
<summary>Evidence files and PDF review</summary>

Kyoo accepts [files up to 12 MB](src/shared/source.ts) in PDF, DOCX, CSV, XLSX, TXT, JSON, EML, PNG and JPEG formats. Open a PDF to inspect its pages alongside the requirement. **View text** extracts selectable text. For a scan without a text layer, supply a searchable PDF to use this feature.

</details>

## Architecture

Kyoo runs on [Atlassian Forge](forge.yml). Its [React Custom UI](src/ui) calls [TypeScript resolvers](src/index.ts). Confluence stores original documents and restricted uploads. Jira holds assignments and due dates. Forge SQL keeps each installation’s decisions, versions and source references.

Kyoo checks the user’s access before opening a record found through Teamwork Graph. If a source changes, [background checks](src/server/watch.ts) flag the affected work. The filed copy stays intact.

| Code | Responsibility |
| :--- | :--- |
| [`src/integrations`](src/integrations) | Confluence, Teamwork Graph, Jira and optional Assets lookups |
| [`src/standards`](src/standards) | Accreditation bodies, editions, source documents and requirements |
| [`src/forms`](src/forms) | Form mappings, calculations, citations and validation |
| [`src/server`](src/server) | Evidence matching, review decisions, background checks, exports and filing |
| [`src/shared`](src/shared) | Shared types, permissions and input validation |
| [`tests`](tests) | Review workflows, access boundaries, version changes and recovery |

<details>
<summary>Optional AI and usage limits</summary>

Forge AI is off by default. With approval, Claude Sonnet 5.5 can suggest checks from a standard or draft answers with citations. Reviewers can inspect the passages and complete the entire review manually.

Each confirmed request is billable at [Atlassian’s token rates](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/). Kyoo [limits model use](src/shared/access.ts) to US$5 per installation and 16 attempts per UTC day. Only the daily attempt count resets.

</details>

## Development

Use the Node.js version in [`.nvmrc`](.nvmrc). From the repository root, install dependencies and run the full check.

```sh
npm ci
npm run check
```

This runs Biome, Vitest, TypeScript and the UI and server builds without an Atlassian account. Use `npm test` for the test suite alone. To exercise the installed app, use a Forge development site.

<details>
<summary>Deploy to a development site</summary>

Use a dedicated site with Confluence and Jira. The build generates a local `manifest.yml` from [`forge.yml`](forge.yml). For an existing app, export `KYOO_APP_ID` with the full app ARI before configuring. An ID already in the local manifest takes precedence.

```sh
npm run tools
npm run configure
npm run forge -- login
npm run forge -- whoami
```

For a new app only, run `npm run forge -- register` and select the developer space. Verify the account and app ID before deploying.

```sh
npm run build
npm run forge -- deploy \
  -e development
```

For the first installation, set `SITE` to the development hostname without a scheme or path. Review the permissions, install in Confluence first and connect Jira to the same installation.

```sh
npm run forge -- install \
  -e development -s "$SITE" \
  -p Confluence
npm run forge -- install \
  -e development -s "$SITE" \
  -p Jira
npm run forge -- install list
```

Use `install --upgrade` for an existing installation that needs new permissions. Keep the generated manifest, credentials, exports and academic records out of Git.

For a paid Marketplace release, register a second Forge app and set `KYOO_MARKETPLACE_ID` to its UUID. Run `npm run build:marketplace` and deploy from the release directory it prints. The licensed build checks subscriptions on the server and reports stored account profiles to Atlassian. Cleanup and privacy reporting continue after a subscription ends. The original registration keeps its direct installation link.

</details>

<details>
<summary>Run the website</summary>

The [website](landing) runs independently of Forge. The interactive review uses the same comparison tables as the app. It runs in the browser without creating Jira issues or changing Confluence records.

| Command | Purpose |
| :--- | :--- |
| `npm run dev:landing` | Start the development server |
| `npm run build:landing` | Type-check and build the site in `landing/dist` |
| `npm run preview:landing` | Preview the production build |

Firebase Hosting redirects the public install link to Atlassian. To prepare a change, save the Forge distribution URL in `landing/installer.local` and run `node scripts/hosting.mjs` with the matching local manifest. The redirect takes effect when you deploy the generated Hosting configuration. Keep that file and the signed URL out of Git.

</details>

---

[Website](https://kyoo.web.app/) · [Privacy policy](https://kyoo.web.app/privacy/) · [Support](mailto:kyoo@muwa.io)
