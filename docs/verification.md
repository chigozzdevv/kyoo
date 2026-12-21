# Verifying a Kyoo installation

Use a dedicated site, non-personal records and a private Jira project. This guide describes the engineering review on the development installation. Its receipts and decisions were controlled exercises. No regulator, university or visiting panel endorsed the package.

## Access before evidence

Start with one administrator who can configure both products. Use two distinct contributor accounts to test both sides of the access boundary. A Kyoo role alone cannot grant product access. Retest with the affected account after each permission change.

1. As each contributor, open the assigned Jira issue and the Confluence space configured under **Space for restricted department replies**. Check the email in the Confluence account menu, especially after switching accounts in Atlassian Home.
2. Upload a non-personal PDF through the assigned request. Wait for the saved file version, send it and verify it appears in the reviewer's queue.
3. Open the accepted file in Confluence as its contributor. As the other contributor, try both the Kyoo link and the direct attachment link. Check that neither reveals the file. Repeat with accounts reversed.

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

The initial two live accounts exercised separate roles. A third account joined the full NUC exercise below. Concurrent independent reviewer writes were checked in the SQL regression suite and stale drafts in the browser. A connected Assets workspace and an actual accreditor portal are outside this site's exercise.

## Full NUC checklist exercise

On the private development site, the Banking and Finance exercise covered all 24 applicable undergraduate requirements. The files represent a fictional university. Both accounts used the installed app, Confluence and Jira. Nothing was sent to an accreditor.

| Step | Observed result |
| --- | --- |
| Check the final-year schedule | The reviewer opened the 30 papers for six semesters. The search had identified a misfiled duplicate and a wrong session. The correct insurance original remained available. |
| Request corrections | The contributor uploaded two PDFs with the system file picker. The reviewer accepted the treasury paper and returned the public finance paper for a missing appendix. The contributor supplied the complete three-page PDF under the same name. Only that file advanced to version two. Both decisions persisted and Jira showed Done. |
| Check certification | The contributor submitted four unsigned PDFs. The reviewer opened each file and returned it for signature and stamp. The contributor saw Changes requested for both staff lists, the student register and the staff development record. |
| Add files from the checklist | The reviewer chose 23 PDFs in one selection. Confluence saved 23, matching completed and 19 requirements became ready to review. No decisions were made by matching. |
| Compare records | The reviewer checked five calendar years, 40 courses against the teaching timetable, 54 core papers against 54 marking schemes, and the remaining student, assessment, staff, research, quality and budget evidence. The last payroll total agreed with the budget. |
| Check the filing gate | At 20 of 24, the four requests were still open for certification. The original search recorded one Teamwork Graph page without readable text. The inspected PDFs were readable. |
| Resubmit the four files | The contributor selected the participant-certified exercise PDFs with the system picker. Each request showed a second version and retained its original response. |
| Verify each replacement | The reviewer opened all seven pages and checked the dated exercise marks. The two lists covered eight academic and three support staff. The register contained 48 distinct matriculation numbers across four levels. The development record covered both groups for three sessions. |
| Reload both accounts | The reviewer saw all 24 requirements approved, including 30 of 30 exam papers. The contributor saw all four requests closed and zero requests open. |

Opening Prepare submission created the first evidence version with 59 source records. The August 2025 Self-Study Form initially showed 126 answers to review. Checklist approval alone did not authorise filing.

### Preparing the full Self-Study Form

The two accounts continued the same private exercise. The contributor supplied a CSV, the full prospectus with regulations and the filing instructions through three Jira requests. The reviewer inspected and approved the records. Version four contained 62 sources.

| Check | Observed result |
| --- | --- |
| Draft and review separately | With temporary academic reviewer access, the contributor saved 121 sourced answers and linked seven attachment questions to the relevant pages of the prospectus. Two conditional fields brought the active total to 128. |
| Restore access | Removing the temporary role restored all 31 original settings. The contributor could still open closed requests. The form link now led to Access unavailable. Independent review remained enabled. |
| Verify the answers | The second account checked the 121 distinct CSV answers against their line ranges, including all pages of the tables, then reviewed the seven attachments. The form became ready to prepare. |
| Recover from an interruption | Forge recorded a 25-second timeout and Confluence returned rate-limit responses. After separating rendering, storage and final verification, the same submission resumed with one version-four PDF on its restricted page. |
| Check the review PDF | The file downloaded from Kyoo had 107 pages. Text, page sizes and drawing operations matched the separately rendered form on every page. Page 60 retained the original edition’s page number. The last continuation sheet accounted for graduates without employer reports. |
| Review the delivery list | All 39 files passed the live checks. The single prospectus covered seven questions. The other attachments were 30 papers, five calendars, the curriculum and the teaching timetable. The working CSV, personnel files and inspection-only evidence were excluded. |
| Test the signature gate | The reviewer approved the package for sign-off. With no signed copy, confirmation was blocked and the approval remained intact. |
| Recheck after deployment | In development release 5.28.0, the officer’s direct download matched the preview download byte for byte. Confirmation stayed hidden until upload. The contributor opened the exact sign-off URL and saw only the access message and a route to Requests. All eight related requests showed Approved and none remained open. Switching back to the officer restored access. |

### Filing the complete form and inspecting records

The same version-four package continued through the private development installation. These are the results observed through release 5.31.0.

| Check | Observed result |
| --- | --- |
| Identify each participant | The administrator set local names and job titles for three accounts. After reopening settings, all 41 existing controls outside the new profile fields and directory search retained their values. The two departmental accounts had contributor access only. |
| Confirm the signed form | The participant supplied the officer mark. It was applied externally on PDF page 59. The original and signed downloads each matched their respective files byte for byte. |
| Recover from the Forge runtime limit | The first live comparison exceeded 25 seconds. After switching to server-verified batches of at most 20 pages, all 107 pages passed. A separate session confirmed that officer sign-off was locked. |
| Verify the delivered archive | The officer downloaded a ZIP containing the signed form and 38 supporting PDFs. All 39 digests matched the approved set. The local archive received 200 pages, read back the ZIP and produced a dated receipt. The officer uploaded that receipt and the second session confirmed the saved reference. |
| Inspect the filed evidence | The internal review opened the graduate survey and the four certified departmental records. The checklist required completion of the agenda as well as all five evidence requests. The visit was closed with two requests for clarification. |
| Enforce independent assignments | The private Jira project rejected assignment to a site user without project access. Adding the user as a project member enabled a separate corrective request. The first contributor opened their assigned request but could not see the second contributor’s instructions or upload control through a direct Kyoo link. |

### Closing the two findings with three accounts

The departmental administrator, head of department and Academic Planning officer used separate Atlassian accounts on the same development installation. The head of department participated directly in follow-up. The original four certified returns had been supplied earlier by the departmental administrator.

| Check | Observed result |
| --- | --- |
| Recover a blocked upload | The head of department could open the Jira assignment but Confluence showed a locked response space. Granting Collaborator in that space allowed the same eight-page PDF to save as version one. The account retained its contributor role in Kyoo. |
| Check graduate coverage | The administrator uploaded a one-page reconciliation. The saved file survived leaving and reopening the request. The officer checked 34 graduates, 28 replies and 23 employer reports. Eleven graduates remained unrated. Six workbook comments were part of the 23 reports. |
| Check certification | The officer opened the eight-page PDF and checked seven certified pages. Six staff references matched 40 academic and 22 support hours. The four levels each contained 12 distinct student entries. |
| Check closure and access | Both issues showed Done in Jira with different assignees. Each contributor saw Approved and could reopen their own accepted PDF. The other contributor's direct request and Confluence attachment links denied access in both directions. Both accounts were denied the outcome, including the letter, receipts and officer controls. |
| Prevent a stale approval | Approving one response invalidated a second open approval screen for the same submission. The officer reopened the affected finding, rechecked the current evidence and approved the response. |
| Verify both deliveries | Each downloaded ZIP held the exact approved response and the corresponding original PDF. The local archive compared the text and file bytes and read back each deposit before issuing separate receipts. The officer attached each receipt to its own finding. The second confirmation unlocked Outcome. |
| Reopen the decision | The officer uploaded the internal decision PDF. Two browser sessions showed the initial filing reference, two responses and the same review coordinator. The 21 June 2027 reminder in Overview opened the correct review. The future check remains scheduled. |

The exercise ended in the private archive. No material went to an accreditor and the recorded outcome confers no accreditation.

## Earlier exam-only PDF exercise

The private two-account review used a training timetable and 30 exam papers across six semesters.

1. In **Programmes**, choose files from the computer. Check the saved count and open the originals under **Search in → Uploaded files**. The new batch contained ten PDFs. For the two older matches that still used text copies, the reviewer linked and approved the issued PDFs for this review.
2. Check the content of the papers. The search matched 28 and identified a duplicate and an incorrect session. A code, semester and session printed on one line must be read separately. Open each source in Confluence.
3. Request both files together. Check the resulting Jira issue directly. Sign in independently as the contributor. Upload the good paper, then a correctly named PDF with the wrong academic year inside. The year must be rejected without losing the first draft.
4. Choose the same filename with the correct year and only one page of a two-page exam. Reopen the drafts, send both PDFs and review them from the other account. Accept the complete paper. Return the incomplete one with a reason.
5. Verify only the returned paper can be edited. Resubmit the original two-page PDF under the same filename. Open the returned version and compare it with the current one. Check the page count, previous feedback and current Confluence version. Use **View text** and **Download text** to check both questions and the page break. Scans need a searchable text layer for conversion.
6. Accept the second revision. The live Jira issue showed **Done**, both files were accepted and the contributor had zero open requests. Open the other papers before approving the requirement. Save the internal evidence index and verify each version and SHA-256 against the original files.

The saved index contained 30 distinct PDFs. All 30 file digests and versions matched, including the corrected paper at version two. The 23 excluded requirements remained outside this exercise. No external submission was made.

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
| Jira opens but Confluence denies the upload | Check access to the configured department response space as the assignee. If locked, an authorised space administrator can check **Space settings → Users** against a working contributor. Keep existing page restrictions. Reopen the request and check for a saved version before retrying. |
| A response approval says the record changed | Reopen the finding from Follow-up. Compare the current file revision and any saved response before approving. Another finding on the same submission may have changed. |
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
