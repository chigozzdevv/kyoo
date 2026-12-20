# Kyoo

Kyoo helps university teams prepare for accreditation in Confluence and Jira. Academic Planning defines a review and its scope. Reviewers check the expected records against the original documents. Departments supply corrections in response to specific requests.

## Development

Use Node.js from `.nvmrc` and npm. A clean checkout can run the tests and build without access to a university site.

```sh
npm ci
npm run check
```

The build reads `forge.yml` and creates a local `manifest.yml`. It preserves an existing Forge registration. For an existing app on another computer, set `KYOO_APP_ID` to its complete Forge app ARI before the first build. The registration, personal settings and development records stay outside Git.

## Connect an isolated development site

1. Use a dedicated Atlassian development site with Confluence and Jira. Check the CLI account and developer space before registering or deploying.
2. Install the Atlassian CLI locally with `npm run tools`. Sign in with `npm run forge -- login`. Use `npm run forge -- register` only for a new app, then check the resulting registration in the generated manifest.
3. Run `npm run build`, then `npm run forge -- deploy -e development`. Install the same app on both products on that site. Start with Confluence, then connect Jira.
4. In Kyoo, open **University settings**. Select the approved sources, restricted evidence home, department response space, Jira project and work type. Confirm permissions and assign named roles.
5. Register a programme and its approved timetable, or start a university-wide review using an applicable edition. Each review keeps the edition it started with.

## Code map

| Location | Responsibility |
| --- | --- |
| `src/ui` | React Custom UI, navigation and document inspection |
| `src/shared` | Typed inputs and view models shared by the resolver and UI |
| `src/server` | Role checks, evidence rules, decisions and revision history |
| `src/integrations` | Permission-aware access to Confluence, Teamwork Graph and Jira |
| `src/standards` | Published criteria and evidence mappings |
| `tests` | Regression checks for permissions, persistence, discovery and decisions |

Forge SQL stores a revision history scoped to the installation. Originals stay in their source systems. New department files go to restricted Confluence pages. Jira holds task metadata and a link to Kyoo. A completed Jira task cannot grant academic approval.

Development verification uses an isolated site. Verify each university’s applicable editions, permissions, evidence, submission instructions and officers before using a package for an actual filing.
