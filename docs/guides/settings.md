# Change the settings

The **Settings** tab is for people with the permission `design-review.settings.manage`. A change counts at once, for
everybody, and needs no restart.

## Where a value comes from

The configuration file of Backstage holds the defaults. A value that you change on the page wins over the file, and the page
then shows who changed it and what the default is. **Use the default** goes back to the file. A setting that the file locks
cannot be changed here. The history at the bottom lists the last changes.

## Repositories

Every repository in the catalog is on, unless your configuration says otherwise.

- **Turn one off** and its documents, and its open change requests, leave every list. Agendas and decisions of past sessions
  stay, and show its documents as "No longer in the list". A follow-up of such a document stays open until you turn the
  repository on again or take the line off the list.
- **Turn it on again** and it is read within a few minutes. Proposals that were announced before are not announced again.
  Proposals that people have not heard of are.
- **Read repositories that join the catalog later** is only about new ones. Those in the table stay as they are.

A repository that is not in the table is not in the catalog. One without any documents costs little: turn it off only if you
want a shorter list.

## Notifications

| Setting           | Sends a message when                |
| ----------------- | ----------------------------------- |
| New proposals     | A document becomes `Proposed`       |
| Planned sessions  | Somebody plans a review session     |
| Recorded outcomes | An outcome is recorded in a session |

Pick groups or people from the catalog, or `everyone`. An empty field sends nothing, and turning it on later does not send
what happened before. More than five new proposals at once are one message. A message shows a title, also to people who may
not read the document, so pick only people who may know it.

## Idle after days

An open change request without a push for this many days is marked idle in the list.
