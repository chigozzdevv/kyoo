# Kyoo

**University accreditation, from the first evidence check to the panel’s decision.**

Kyoo uses **Atlassian Teamwork Graph** to find related records in Confluence. Academic Planning teams can see which requirements still need evidence, request corrections in Jira and trace each answer back to the document a reviewer approved.

[Install Kyoo](https://kyoo.web.app/install) · [Watch the demo](https://youtu.be/6KRU12pKujM) · [Try a review](https://kyoo.web.app/#review)

## A review in three minutes

In this case study, David from Academic Planning works with Grace, the Banking and Finance administrator, to prepare for a review by Nigeria’s National Universities Commission (NUC).

| Watch | Greenfield University’s internal review |
| :--- | :--- |
| [0:42](https://youtu.be/6KRU12pKujM?t=42) | David follows a link from the programme’s Confluence page to the **approved exam timetable**. |
| [0:54](https://youtu.be/6KRU12pKujM?t=54) | **30 papers cover only 28 exams.** Kyoo flags a duplicate and a paper from the wrong academic session. |
| [1:05](https://youtu.be/6KRU12pKujM?t=65) | Grace gets **one Jira request** for both papers. David accepts one replacement. Grace resubmits only the paper with a missing page. |
| [1:56](https://youtu.be/6KRU12pKujM?t=116) | Exam papers satisfy **one of 24 requirements**. David reviews the remaining records, finishing with staff development. |
| [2:09](https://youtu.be/6KRU12pKujM?t=129) | Grace drafts the **Self-Study Form**. David checks a citation, files the signed form and 38 attachments in Greenfield’s archive, and records the receipt. |
| [2:31](https://youtu.be/6KRU12pKujM?t=151) | Grace and her department head answer **two panel questions**. David records the decision and the next review date. |

## Start your own review

1. Ask a site administrator to install Kyoo in Confluence and connect Jira on the same site.
2. Open **Apps → Kyoo** in Confluence. Set up the university, choose the spaces and Jira project, and assign roles.
3. For a programme review, register courses and teaching periods in **Programmes**. Select **Overview → New review**, confirm the requirements and choose **Find evidence**.

Kyoo includes [undergraduate forms](https://kyoo.web.app/#standards) for **NUC** (August 2025) and **ABET** computing and engineering (2027–28). For **HLC** and **MSCHE**, teams can check institutional readiness and prepare an index of approved evidence.

<details>
<summary>Configure access and approvals</summary>

In **University settings**, choose a restricted page for uploads and approved copies. Set a separate space for department replies. Contributors need access to the Jira project and permission to create pages, restrict them and attach files in the reply space.

Select the Jira work type and, if several transitions lead to Done, the completion transition. Use **Test connections** before saving. Check that a contributor can upload a file and that an unrelated account cannot open it.

With independent review enabled, a different person must approve each contributor’s work. Only a reviewer can approve evidence, even if the Jira task is closed. An authorised officer signs and delivers the package outside Kyoo, then records the receipt in **Submissions**.

</details>

## Development

Kyoo runs on [Atlassian Forge](forge.yml). Its [React interface](src/ui) calls [TypeScript functions](src/server) that check access, match evidence and record decisions in Forge SQL. Original files stay in Confluence.

With the Node.js version in [`.nvmrc`](.nvmrc), you can test and build locally without an Atlassian account.

```sh
npm ci
npm run check
```

<details>
<summary>Deploy to a Forge development site</summary>

Use a dedicated site with Confluence and Jira. The build generates a local `manifest.yml` from [`forge.yml`](forge.yml). For an existing app, export `KYOO_APP_ID` with its full app ARI before configuring. An ID already in the local manifest takes precedence.

```sh
npm run tools
npm run configure
npm run forge -- login
npm run forge -- whoami
```

Only for a new app, run `npm run forge -- register` and select the developer space. Verify the account and app ID before deploying.

```sh
npm run build
npm run forge -- deploy \
  -e development
```

For the first installation, set `SITE` to the development hostname without a scheme or path. Review the permissions when prompted.

```sh
npm run forge -- install \
  -e development -s "$SITE" \
  -p Confluence
npm run forge -- install \
  -e development -s "$SITE" \
  -p Jira
npm run forge -- install list
```

For an existing installation, use `install --upgrade` if the permissions change. Keep the generated manifest, credentials and university records out of Git.

</details>

<details>
<summary>Optional AI and usage limits</summary>

Forge AI is off by default. When enabled, Claude Sonnet 5.5 can suggest checks or draft answers with citations after confirmation. Reviewers can always work manually.

Calls are billable at [Atlassian’s token rates](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/). Kyoo [limits model usage](src/shared/access.ts) to US$5 per installation and 16 attempts per UTC day. Only the daily attempt count resets.

</details>

---

[Website](https://kyoo.web.app/) · [Privacy](https://kyoo.web.app/privacy/) · [Support](mailto:kyoo@muwa.io)
