# Design Review for Backstage

One page that lists every architecture decision record (ADR) and design in your catalog, with its real status: what is
proposed, what is accepted, and what has no status yet.

- **The file owns its status.** The plugin reads `status` from the front matter and never writes to a repository.
- **Proposals show up before they land.** With a module for your git host, documents in open change requests are listed
  and marked "Not landed". An acceptance never counts before it lands.
- **Nothing disappears silently.** A file without a valid status stays in the list as "No status", with the author's own
  words. A repository that cannot be read keeps its last good list, and the page says so.
- **No git host module is required.** Files on default branches are read through Backstage's own URL reader.

Status: early. The list and the review sessions work. Votes and comments do not exist yet.

## Packages

| Package                                                | Purpose                                                                          |
| ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `backstage-plugin-design-review`                       | The page. The root export is for the current frontend, `./alpha` for the new one |
| `backstage-plugin-design-review-backend`               | Reads the documents on a schedule and serves the list                            |
| `backstage-plugin-design-review-backend-module-gitlab` | Reads open GitLab merge requests                                                 |
| `backstage-plugin-design-review-node`                  | Extension point for a module for another git host                                |
| `backstage-plugin-design-review-common`                | Types, status rules, parser, permissions                                         |

## Guides

- [Write a document that people can review](docs/guides/writing-documents.md): front matter, statuses, revisions, and what
  good looks like
- [Use the Design review page](docs/guides/using-the-page.md): find, read and review documents
- [Run a review session](docs/guides/review-sessions.md): plan it, record what was decided, follow up
- [Change the settings](docs/guides/settings.md): which repositories are read, who gets a notification
- Templates to copy: [design](docs/templates/design.md), [ADR](docs/templates/adr.md),
  [reference document](docs/templates/reference.md)

## A document

```markdown
---
status: Proposed
date: 2026-01-31
gate: 'needs the load test'
---

# ADR-0042: Use one queue for each tenant
```

| Key                               | Meaning                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------ |
| `status`                          | `Draft`, `Proposed`, `Accepted`, `Deferred`, `Superseded`, `Withdrawn` or `Rejected` |
| `date`                            | Filing date while pending, then the decision date                                    |
| `revision`                        | Optional: counts the versions of the text. The page then expects a `## Changelog`    |
| `gate`                            | Optional: what a pending document waits for                                          |
| `deferred-until`, `superseded-by` | Required for `Deferred` and `Superseded`                                             |
| `class`                           | Optional: `reference` for a document that describes what exists                      |

## Configuration

Everything is optional except the `gitlab` entry, which only the GitLab module needs. These are the defaults:

```yaml
designReview:
  kinds:
    - id: adr
      title: ADRs
      paths: [adr, decisions]
      fileName: '^\d{4}-.+\.md$' # other files are listed with a warning
      pathAnnotation: backstage.io/adr-location
    - id: design
      title: Designs
      paths: [docs/designs]
  skipFolders: [archive, wip, reviews]
  skipFiles: [README.md, index.md, TEMPLATE.md]
  repositories:
    include: [] # group/project, host/group/project, or group/* for a whole group
    exclude: [] # wins over include
    new: true # read the repositories that neither list names
  idleAfterDays: 30
  schedule:
    landed: { minutes: 10 }
    changeRequests: { minutes: 5 }
  # Default: nobody. "everyone", or references of users and groups. Needs the notifications plugin.
  notifyProposals: [group:default/reviewers]
  notifySessions: [] # a session was planned
  notifyOutcomes: [] # an outcome was recorded
  # Settings that people may not change on the page: repositories, newRepositories, notifyProposals,
  # notifySessions, notifyOutcomes, idleAfterDays
  lockedSettings: []
  # No default. Shown on the follow-up list of the review sessions. Also for deferred, rejected and withdrawn.
  followUpCommands:
    accepted: './set-status "{path}" Accepted --by "{by}" --see "{link}"'
  # No default. Finds out who accepted a document, from a line in its text.
  approvalRecord:
    pattern: 'Approved by: (?<by>\w+)'
    ownerValues: [owner]
  gitlab:
    - host: gitlab.example.com # also needs an entry in integrations.gitlab
      group: my-group
      token: ${DESIGN_REVIEW_GITLAB_TOKEN} # scope read_api, role Reporter
```

A repository that differs says so in its catalog entity:

```yaml
metadata:
  annotations:
    design-review/paths-design: docs/designs,docs/rfcs # paths-<kind id>
    design-review/skip-paths: docs/designs/old
```

The repositories, the three lists of recipients and `idleAfterDays` can also be changed on the **Settings** tab, without a
restart. This file is then the default, and what the page changed wins, except for `lockedSettings`. Everything else is
only in this file: a wrong pattern or command there can break the list.

| Permission                      | Lets a person                                         | Give it to          |
| ------------------------------- | ----------------------------------------------------- | ------------------- |
| `design-review.read`            | See the list, the documents, the sessions             | Everybody           |
| `design-review.session.manage`  | Plan sessions, record outcomes, export                | Your organizers     |
| `design-review.settings.manage` | Change the settings; see the name of every repository | Your administrators |

People also see only the documents of catalog entities that they may read; on an agenda, the others show as "A document that
you may not read". **When the permission framework is off, everybody who is signed in can manage sessions and
change settings.**

Commands in `followUpCommands` can use `{path}`, `{by}`, `{date}`, `{note}`, `{until}`, `{revision}`, `{session}` and
`{link}`. Put each one in quotes. Characters that could end a quoted string are removed from the values.

### Back up the sessions and settings

Everything else in the database is a copy of your repositories, but agendas, outcomes and changed settings exist only there. Back up the
database, or save the answer of `GET /api/design-review/export` on a schedule. A service token can call it.

With `notifyProposals`, each document that becomes `Proposed` sends one notification with its title and a link. The
proposals of the first complete list send nothing, and more than five at once send one message. A notification does not
check the permissions above, so name only people who may know the titles.

## Development

```sh
corepack yarn install
corepack yarn tsc && corepack yarn lint && corepack yarn test
```

`scripts/fake-gitlab.mjs` serves a folder of git clones through the parts of the GitLab API that this plugin reads, so you
can try it on real documents without a token.

To load the plugin in Red Hat Developer Hub 1.10, export each package with
`npx @red-hat-developer-hub/cli@1.10.8 plugin export`. The two backend packages need
`--embed-package backstage-plugin-design-review-common --embed-package backstage-plugin-design-review-node`. The backend also
needs `--embed-package @backstage/plugin-notifications-node --embed-package @backstage/plugin-notifications-common`, because
RHDH does not provide these to plugins.

## Maintainer

Ghost ([arielik](https://github.com/arielik))

## License

[Apache-2.0](LICENSE)
