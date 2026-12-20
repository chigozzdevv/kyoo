# Verifying a Kyoo installation

Use a dedicated site, non-personal records and a private Jira project. This guide describes the engineering review on the development installation. Its receipts and decisions were controlled exercises. No regulator, university or visiting panel endorsed the package.

## Access before evidence

Start with one administrator who can configure both products. Use a second Atlassian account to test the unassigned and assigned views. A role alone cannot grant product access. Retest from the second browser after each permission change.

| Who | What to check |
| --- | --- |
| Administrator | Set allowed spaces, a private record home, a department response space, the Jira project, work type and workflow. Confirm the page restrictions with an ordinary user before uploading. |
| Academic Planning | Register programmes and periods, select a scope and assign one request per owner. |
| Academic reviewer | Approve or return an exact revision. With separation enabled, a supplier cannot make the same evidence decision. |
| Contributor | Open assigned requests and supply replacements. Follow a copied link to unrelated material and confirm that its title and content stay hidden. |
| Authorised officer | Inspect the exact deliverables, record the handoff and attach the receipt. An officer must also be assigned to that handoff. |
| Visiting panel | Before sharing, the view must be empty. Authorise a single exhibit for a defined visit, then revoke it. Reopen the link before removing the temporary role. |
| Standards editor | Inspect shared definitions without access to private university material. Public catalogue changes are reviewed code changes. University editions follow a separate approval workflow. |

## Six release checks

| Step | Exercise | Development result |
| --- | --- | --- |
| 1. Setup | Open the empty site, save settings and sign in independently as a limited user. | The admin and contributor used the same installation. An unassigned and restricted account could not inspect the private review. |
| 2. Corrections | Build the expected set from approved timetables. Include a duplicate and a paper from another session. Follow a Teamwork Graph link outside the initial results. | Thirty PDFs produced two gaps. One Jira request accepted a partial response, a return and a corrected revision. The accessible link was hidden from the other account. |
| 3. Editions | Apply the same changed checks to three programmes. Update a private standard, then replace a shared calendar. | Two programmes needed distinct corrections. Existing evidence covered the third. The three programmes reached 18 of 18 for that comparison. A migrated review could use the revised calendar while an earlier filing retained its old copy. |
| 4. Submission | Try the wrong commission template, incomplete scope, unsupported dates and an unsigned form. Reopen a frozen source and inspect the archive. | The live site rejected the mismatched questionnaire. An internal partial review stayed blocked. A private full-scope exercise produced a seven-file evidence package and a recorded test receipt. Separate local output checks covered the three official mappings. |
| 5. Inspection and follow-up | Reschedule a visit, share one exhibit, revoke it, close a visit without findings and complete another with two findings. | The spare account lost access to the exhibit and its panel role was removed. A returned response was corrected, confirmed and linked to the decision. The resulting obligations and next review were tracked separately. |
| 6. Recovery | Interrupt an institution-wide search, revisit a changed record, submit competing edits and inspect background checks. | A live search resumed with 71 distinct sources and no qualifying matches. A superseded calendar was viewable but could not be approved. Event, scheduled and manual checks ran. SQL tests covered competing reviewers, retries and isolation across installations. |

The two live accounts exercised separate roles. Concurrent independent reviewer writes were checked in the SQL regression suite and stale drafts in the browser. A connected Assets workspace and an actual accreditor portal are outside this site's exercise.

## Two-file review

The live retest used a private partial review of final-year papers. Use separate reviewer and contributor logins.

1. Check the 30 expected papers against six semesters. Open the duplicate and the wrong-session finding. Request the two replacements together.
2. As the contributor, try a correctly named file with the wrong session inside. The form must identify the expected year, clear that warning on edit and preserve the first saved file. Send both papers. In this exercise, the second paper asked for two answers but included only one question.
3. As the reviewer, open the first file and choose **Accept file**. Check that the request shows one acceptance. Open the second file and choose **Return for changes**. Ask for the missing question.
4. Only the returned paper should be editable by the contributor. Resubmit it, check the previous feedback against version two, then accept. Jira should now show **Done**, while the checklist still has 28 matches to review.
5. Expand a semester, deselect a paper and preview another. Return to the same row and check that 27 remain selected. Restore the selection, verify the versions and accept the 28 matches. Approve the requirement.

The saved internal index contained all 30 distinct entries, including the two replacement text copies at versions one and two. The 23 excluded requirements stayed outside the review. This exercise did not submit anything to an accreditor.

## Verifying documents

| Original | Mapping scope |
| --- | --- |
| NUC undergraduate Self-Study Form, August 2025 | 55 sections, 131 fields |
| ABET CAC C002B, 2027–28 | 21 sections, 87 fields |
| ABET EAC E002, 2027–28 | 22 sections, 89 fields |

Use the source link in **Standards** to obtain the applicable original. Kyoo checks the expected edition, level, commission and source digest. If a publisher replaces an original, verify the new source and update the mapping before using it. Do not rename another form to satisfy a file picker.

1. Trace a date to the governing decision and distinguish it from first intake. Recalculate a total from the cited rows. Resolve any ambiguity and have a reviewer approve each applicable field.
2. Inspect the approved files and the external copy. Check for omitted attachments, internal notes and unintended personal data. Replace a dependency and confirm the affected open work requires review again.
3. Where the form needs a signature, obtain it outside Kyoo. Compare the returned PDF with the approved copy, inspect the permitted signing area and have the authorised person verify the signature. The document comparison checks changes in content and appearance. It cannot authenticate a signer's identity.
4. Only an actual handoff with a date, reference and supporting record counts. For a test, use a clearly labelled internal exercise. Do not contact an issuer. Confirm that the submitted revision still opens after a new source version arrives.

## When work stops

| Symptom | Recovery |
| --- | --- |
| Source unavailable or permission changed | Check the original as the same user. Restore the approved connection or supply an accessible copy. An incomplete scan leaves outstanding checks open. |
| A search stopped midway | Reopen the same review, check progress and resume from its saved position. Recheck failed sources before deciding coverage. |
| A response or upload timed out | Refresh the request and inspect its saved Jira link or Confluence revision before retrying. Reconcile an uncertain external delivery with the officer and record the existing receipt. |
| An answer changed while it was open | Compare the new version and its citations. Reapply only the outstanding edit and request a fresh approval. |
| A role was removed | Reopen the original link as the affected user. If access is still possible, check both product permissions and any independent grants. Revoking a share cannot retrieve a file already downloaded. |
| A new edition or source appears | Inspect the proposed differences. Recheck the affected open requirements. Filed snapshots retain their earlier version references. |
| A notification appears stale | Check the assignment, due date and latest record. Review the background check history in settings. Reminders appear in Kyoo. Jira notification delivery depends on the project's own configuration. |

## AI and retained data

Sonnet 5.5 is optional and starts disabled on new sites. An authorised user must also choose the paid action for the selected source. Check for personal data before consent. Automatic screening is a safeguard and cannot recognise every identifier. Model input is limited to selected text. Kyoo checks the returned structure and source quotations. Human review is still required.

The [Forge token rates](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/) determine model costs. Kyoo checks the model and credit rates before a request and reserves US$0.20 against a cumulative US$5 installation allowance. A consistent token report releases the unused amount. Earlier unmetered attempts, timeouts and missing reports keep their reservation. Failed validation can still incur token costs. The daily 16-attempt limit resets at midnight UTC. The cumulative allowance does not reset at midnight or when AI is toggled. The budget covers Kyoo model usage at the documented rates. It is separate from other Forge charges or taxes.

On the development site, the first live extraction fell back to original passages. After support for Forge text blocks was added, the same file produced two verified AI suggestions. The department's course obligation and the university's calendar obligation each cited the correct passage. Neither suggestion was published. The regression suite checks how those words become course and session scopes.

Use the original excerpts when assisted reading is unavailable. Withhold approval when a passage fails to establish a fact. Keep the original file accessible and recheck the source, citation, scope and exclusions before publishing a standard.

Confluence retains governed originals. Kyoo stores revision history, source references, validated extractions and decisions in installation-scoped Forge SQL. Temporary upload parts expire after an hour. Background entries expire after 2–90 days depending on purpose. Hourly jobs clear expired entries. Academic records remain available for the institution's retention review. Open obligations prevent closure and shortening the current policy cannot reduce an already recorded minimum. An authorised records officer must apply institutional disposition rules separately.

Run `npm run check` from a clean checkout before release. Run `npm audit` and review the results for that exact lockfile. Recheck the live flows whenever scopes, workflow transitions, handling of private content or official templates change.
