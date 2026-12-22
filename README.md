# Kyoo

Prepare for university accreditation in Confluence and Jira. Find evidence for each requirement, request corrections from departments and keep the filed submission alongside the panel’s questions.

[Install Kyoo](https://kyoo.web.app/install) · [Try a review](https://kyoo.web.app/#review) · [Watch the demo](https://youtu.be/6KRU12pKujM)

## Use Kyoo in Atlassian

### Set up your university

1. As a site admin, select **Get app** on the installation page and choose your Confluence site. Connect Jira on the same site for department requests.
2. In Confluence, open **Apps → Kyoo**. Enter your university details and academic sessions. Choose the spaces to search, a restricted page for approved copies and a space for department replies.
3. Select a private Jira project and work type. Assign roles, then select **Test connections** and **Save settings**.

Independent review is on by default. Assign different people to supply and approve evidence. Contributors need access to their Jira requests and permission to create pages in the reply space.

### Run a review

1. **Start a checklist.** For a programme review, add the courses, timetable and owners in **Programmes**. Go to **Overview → New review**, choose the [accreditation standard](https://kyoo.web.app/#standards) and review cycle, then select **Review requirements**.
2. **Check the evidence.** Select **Find evidence**. Kyoo uses Atlassian Teamwork Graph to find related Confluence records. Open a match in **Checklists** to compare the original file with the requirement.
3. **Resolve gaps.** Assign missing or incorrect files to a colleague in Jira. Track replies in **Requests**. Accept each file or return it with a note. Other approvals stay in place.
4. **Prepare and file.** Once the checklist is approved, open **Submissions**. Check each cited answer against its source before approving the self-study. The authorised officer signs and delivers the package, then records the receipt in Kyoo.
5. **Follow up.** Assign the panel’s questions, review the responses and record the decision and next review date.

## Run locally

Use the Node.js version in [`.nvmrc`](.nvmrc). Run these commands from the repository root.

```sh
npm ci
npm run dev:landing
```

Open the [interactive review](http://localhost:5173/#review) to check exam papers against a timetable. Searching Confluence, creating Jira requests and recording a submission require the installed app.

Run `npm run check` to test and build the app locally.
