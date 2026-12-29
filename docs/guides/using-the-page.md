# Use the Design review page

The page lists every ADR and design in the catalog. It is read-only: to change something, change the file.

## Find what needs you

| Question                                | Do this                                                  |
| --------------------------------------- | -------------------------------------------------------- |
| What can I comment on now?              | Click **Proposed**. The one that waits longest is on top |
| What is about to be decided?            | Look for the mark "Acceptance ready to land"             |
| What is new and not merged yet?         | Set **Landed** to "Not landed"                           |
| What concerns my component?             | Set **Component**                                        |
| Which decisions did the owner not take? | Set **Accepted by** to "Someone else"                    |
| What has nobody decided?                | Click **No status**                                      |

The filters are in the address of the page, so you can bookmark a view or send it to someone. For example,
`/design-review?kind=design&status=Proposed` lists the designs to review.

## Read a row

- **Status** is the status on the default branch. A document that exists only in a change request takes the status there,
  but never `Accepted`.
- **"Author wrote: ..."** means that the file has no valid status. These are the words that the plugin found.
- **revision 3**, under the title, is the revision of the text, for documents that count them.
- **Waits for, accepted by, or replaced by** shows the `gate` or `deferred-until`, the person or rule in the approval
  record, or the successor.
- **Open changes** links to the change requests that touch the file. "Idle" means no push for 30 days, unless your
  administrator set another number.
- **The warning sign** says what is wrong in the front matter. Point at it to read the message.

## Review a document

1. Click the title. The panel on the right shows the facts, with **Last change**, the newest row of the changelog. If you read
   an earlier revision, start there; the whole changelog is at the end of the text.
2. Open the link under **Open changes** and comment there. The page itself has no comments.
3. If you approve, name the revision and the commit that you read, because the text can still change.

## Get told about new proposals

When your administrator has turned it on, **Notifications** gets one message for each document that becomes `Proposed`.
A new revision of a document that was already announced sends nothing.

## When something looks wrong

| What you see                                | Reason                                                                                                                                  |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| My document is missing                      | Its folder is not one that the plugin reads, or its folder or file name is left out. See [Configuration](../../README.md#configuration) |
| My change does not show                     | By default the plugin reads default branches every 10 minutes and change requests every 5                                               |
| "Part of this list may be out of date"      | A repository could not be read. The page keeps its last good list and names the repository                                              |
| "2 files share the number 0042"             | Two ADRs took the same number. Rename the one that has not landed                                                                       |
| `Accepted`, but no name under "accepted by" | The text has no approval record in the form that your administrator configured                                                          |

To write a document that shows up well here, read [Write a document that people can review](writing-documents.md).
