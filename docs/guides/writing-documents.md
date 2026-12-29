# Write a document that people can review

This guide shows what a good ADR or design looks like, so that the page can answer three questions about it: what is
its status, what does it wait for, and what changed since I last read it.

The plugin reads files and never writes them. Where this guide says **the page warns**, the plugin checks it. The rest is
good practice that a reviewer has to look for.

## Choose the kind

| You want to                                         | Write                                               | Template                                  |
| --------------------------------------------------- | --------------------------------------------------- | ----------------------------------------- |
| Record one decision and the reasons for it          | An ADR, `adr/0042-one-queue-per-tenant.md`          | [adr.md](../templates/adr.md)             |
| Explain how something will work, before it is built | A design, `docs/designs/2026-01-31-tenant-queue.md` | [design.md](../templates/design.md)       |
| Describe what exists, without deciding anything     | A reference document, among the designs             | [reference.md](../templates/reference.md) |

The date in the name of a design is the day you start it. The name does not change later, because links and
`superseded-by` use it.

## A good design, at a glance

```markdown
---
status: Proposed
date: 2026-01-31
revision: 2
gate: 'the load test with 500 tenants'
---

# Each tenant has its own queue

## Status and ratification

Waits for the load test, then for the approval of the platform lead.

## Problem

One slow tenant blocks the others: 14 incidents since October.

...

## Changelog

| Revision | Date       | Change                                  | Status   |
| -------- | ---------- | --------------------------------------- | -------- |
| 2        | 2026-02-04 | A queue holds 1,000 messages, not 5,000 | Proposed |
| 1        | 2026-01-31 | First version                           | Proposed |
```

Why it is good:

- The **title** says what the design does.
- The **gate** names something that somebody can finish. "Needs review" would say nothing.
- The **problem** has a number.
- The **changelog** tells a reader of revision 1 what to read again.

## Front matter

It starts on the first line of the file. Write one `key: value` on each line, without comments.

| Key              | Write it                                                               | Value                                                                      |
| ---------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `status`         | Always, except in a reference document                                 | One of the seven values below, spelled exactly like that                   |
| `date`           | Always                                                                 | `YYYY-MM-DD`: the filing date while pending, then the date of the decision |
| `revision`       | In designs                                                             | A whole number from 1                                                      |
| `gate`           | When a `Draft` or `Proposed` document waits for something              | The condition, in quotes                                                   |
| `deferred-until` | With `Deferred`; also when the rollout of an `Accepted` document waits | What ends the wait, in quotes                                              |
| `superseded-by`  | With `Superseded`                                                      | The successor: see [Replace a document](#replace-a-document)               |
| `class`          | In reference documents                                                 | `reference`                                                                |

**The page warns** when `date` is missing or malformed, when `status` is not one of the seven values, when a key does not fit
the status (a `gate` on an accepted document, for example), and when a needed key is missing.

Do not write the status a second time in the text, such as `**Status:** Draft`. The two will disagree one day.

### The seven statuses

| Status       | Meaning                                               | What can come next                              |
| ------------ | ----------------------------------------------------- | ----------------------------------------------- |
| `Draft`      | Still being written. Do not review it yet             | `Proposed`, `Deferred`, `Rejected`, `Withdrawn` |
| `Proposed`   | Complete enough to judge. Comments are welcome        | `Accepted`, `Deferred`, `Rejected`, `Withdrawn` |
| `Accepted`   | Decided. People may build from it                     | `Superseded`, `Withdrawn`                       |
| `Deferred`   | A good question for later. `deferred-until` says when | `Proposed`, `Rejected`, `Withdrawn`             |
| `Superseded` | Replaced by another document                          | Nothing: it is final                            |
| `Withdrawn`  | No longer wanted, and nothing replaces it             | Nothing: it is final                            |
| `Rejected`   | Judged, and the answer was no                         | Nothing: it is final                            |

`Implemented`, `Current`, `Approved` and `WIP` are not statuses. That something was built does not say that anybody
approved it.

## Propose first

Push the document as `Proposed`, in an open change request, **before** anybody records an approval. The page lists it as
"Not landed", so people can object while objecting is cheap. A document that arrives as `Accepted` gave nobody that chance.

The page never shows an acceptance that has not landed: it shows `Proposed` with the mark "Acceptance ready to land".

## Revisions and the changelog

A revision counts versions of the text **on the default branch**, not your pushes.

| Your change request                          | `revision`   | New changelog row         |
| -------------------------------------------- | ------------ | ------------------------- |
| Changes the text                             | Plus 1, once | Yes                       |
| Changes only the status                      | Same         | Yes, with the same number |
| Changes the text and the status              | Plus 1       | One row for both          |
| Moves the file, or changes only link targets | Same         | No                        |

- `## Changelog` is the last section, with the columns Revision, Date, Change and Status, and the **newest row first**.
- "Change" says what is different for the reader: "A queue holds 1,000 messages, not 5,000", not "Addressed comments".
- Do not edit a row that has landed.

**The page warns** when a document has a `revision` but no changelog, and when the newest row has another revision or
status than the front matter. ADRs need no revision, and a document without one gets no warning.

## After acceptance

People build from accepted text, so it must stay what was accepted. Ask: _would somebody who built from the old text now
build something else?_

- **No:** it is a correction. Change the file, raise the revision by 1, and start the Change cell with `Correction: `.
  A typo, a clearer sentence or a path that moved are corrections.
- **Yes, or you are not sure:** the decision changed. Write a new document. One changed limit or default is enough.

While a document is `Draft` or `Proposed`, change the same file as often as you like.

## Replace a document

1. Write and propose the new document. Leave the old one as it is.
2. When the new one is accepted, set the old one to `Superseded` in the same change request and name the successor:

   | Successor                       | `superseded-by`                                   |
   | ------------------------------- | ------------------------------------------------- |
   | An ADR next to it               | `ADR-0042`                                        |
   | A design in the same repository | `docs/designs/2026-06-01-shared-queue.md`         |
   | One in another repository       | `billing:docs/designs/2026-06-01-shared-queue.md` |
   | More than one                   | `[ADR-0042, ADR-0043]`                            |

The page turns the name into a link when it knows the successor.

## Reference documents

A document that only describes what exists needs no approval, so it needs no status. With `class: reference` the page
counts it under "Reference" instead of "No status", and you may change it at any time. Set `date` to the day of the change.

Do not use it to avoid a review: when the text decides something, it is a design.

## Old documents without front matter

They are listed as "No status", with the words the author used. Do not guess a status from those words or from the code.
Ask the person who can answer, and quote the answer in the document. Until then "No status" is the truth.

## Before you ask for a review

- [ ] The title says what the document does.
- [ ] The front matter fits the table above, and the page shows no warning.
- [ ] The status is `Proposed`, and the change request is open.
- [ ] `gate` names what the decision waits for, or is left out.
- [ ] The alternatives have reasons against them.
- [ ] Each open question has an owner.
- [ ] In a design, the newest changelog row matches `revision` and `status`.
