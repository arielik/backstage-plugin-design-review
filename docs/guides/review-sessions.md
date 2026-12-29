# Run a review session

A review session is a meeting with a date and an ordered list of documents to decide on. The page keeps the agenda and what
was decided. It never changes a file: the document still owns its status.

A document does not need a session. It can be accepted without one at any time.

## Before the meeting

You need the permission to manage sessions. Everybody who can read the documents can read the agenda.

1. Open **Design review**, then the tab **Review sessions**, then **Plan a session**.
2. Give it a title, a date and time, and a room or a meeting link.
3. Add documents. The list offers the proposed ones, the longest waiting first. Search, or tick the box to see the others.
4. Add a topic for something that has no document yet: a title and, if you have one, a link.
5. Put the agenda in order with the arrows, and save.

A document can wait in one planned session at a time. If two people edit a session at once, the second save is refused, so
that nobody's change is lost.

The page sends no invitations. Send the link of the session with your own.

Plan few documents. Each needs a decision, not only a presentation.

## In the meeting

Open the session and go through the list. For each entry, choose **Record outcome**:

| Outcome                   | Use it when                                       | What follows                                        |
| ------------------------- | ------------------------------------------------- | --------------------------------------------------- |
| Accepted                  | People may build from it                          | Follow-up until the file says `Accepted`            |
| Accepted with a condition | Something must be true first                      | It stays `Proposed`. Write the condition in `gate`  |
| Changes requested         | The text must change before a decision            | It stays `Proposed`. Plan it again when it is ready |
| Deferred                  | It is a good question for later                   | Follow-up until the file says `Deferred`            |
| Rejected                  | The answer is no                                  | Follow-up until the file says `Rejected`            |
| Withdrawn                 | Nobody wants it any more, and nothing replaces it | Follow-up until the file says `Withdrawn`           |
| No decision               | You ran out of time, or it was only discussed     | Nothing                                             |

**Decided by** names the person who decides, not the one who types. The page does not check whether that person may decide:
that is a rule of your organization.

You recorded the wrong outcome? Choose **Correct**. The new one counts and the old one stays visible, because it is a record.

At the end, choose **Mark as done**.

## After the meeting

**Follow-up**, on the list of sessions, shows each decision that the file does not show yet, with the command that changes the
file when your administrator configured one. Run it, open the change request and merge it. The line goes away by itself when
the page reads the new status from the default branch.

Use **Take off the list** when the decision needs no change any more, for example because the document was deleted.

If a file is renamed, the agenda keeps its old title and says that the document is no longer in the list. Add the document
again under its new name.
