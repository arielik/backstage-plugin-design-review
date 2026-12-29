import {
  Approval,
  LastChange,
  ParsedDocument,
  Status,
  STATUSES,
} from './types';

const KEYS = [
  'status',
  'date',
  'revision',
  'gate',
  'deferred-until',
  'superseded-by',
  'class',
];

/** How an approval record looks in the text of a document. @public */
export interface ApprovalRecordOptions {
  /** A regular expression with the named group `by` and, optionally, `validation`. */
  pattern: string;
  /** Values of `by` that mean a person who owns the decision. */
  ownerValues: string[];
}

/** @public */
export interface ParseOptions {
  approvalRecord?: ApprovalRecordOptions;
}

const isStatus = (value: string): value is Status =>
  (STATUSES as readonly string[]).includes(value);

const unquote = (raw: string) => raw.trim().replace(/^(["'])(.*)\1$/, '$2');

/** Reads the `key: value` lines between two `---` lines at the top of a file. */
function frontMatter(text: string) {
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  if (!match) return undefined;
  const fields: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const pair = /^([a-z][\w-]*):\s*(.*)$/.exec(line);
    if (pair && KEYS.includes(pair[1])) fields[pair[1]] = unquote(pair[2]);
  }
  return { fields, body: text.slice(match[0].length) };
}

function plain(markdown: string): string {
  return markdown
    .replace(/<!--.*?-->/g, '')
    .replace(/~~.*?~~/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*~`]+/g, '')
    .replace(/^[\s|]+|[\s|]+$/g, '');
}

function shorten(text: string, max = 120): string {
  const first = text.split(/ · |\. (?=[A-Z])/)[0].replace(/\.$/, '');
  return first.length <= max
    ? first
    : `${first.slice(0, max).replace(/\s+\S*$/, '')}…`;
}

/** The author's words, from a `**Status:** in review` line or the line under `## Status`. */
function statusWords(body: string): string | undefined {
  const lines = body.split('\n').slice(0, 60);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^#+\s*status\s*$/i.test(line)) {
      const next = lines.slice(i + 1).find(l => l.trim());
      if (next && !next.startsWith('#')) return shorten(plain(next));
      continue;
    }
    if (line.startsWith('#')) continue;
    const found =
      /^[>*|\s-]*status\b\**\s*[:|][*:|\s]*(.*)$/i.exec(line) ??
      /(?:\*\*status:?\*\*:?|· status:)\s*(.*)$/i.exec(line);
    const words = found && shorten(plain(found[1]));
    if (words) return words;
  }
  return undefined;
}

function lifecycleWarnings(f: Record<string, string>, status: Status) {
  const warnings: string[] = [];
  const pending = status === 'Proposed' || status === 'Draft';
  if (!f.date) warnings.push('The front matter has no `date`.');
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date))
    warnings.push(`\`date\` is "${f.date}", not YYYY-MM-DD.`);
  if (f.gate !== undefined && !pending)
    warnings.push(`\`gate\` is left over: the document is ${status}.`);
  if (status === 'Deferred' && !f['deferred-until'])
    warnings.push('A deferred document needs `deferred-until`.');
  if (
    f['deferred-until'] !== undefined &&
    status !== 'Deferred' &&
    status !== 'Accepted'
  )
    warnings.push(`\`deferred-until\` does not fit the status ${status}.`);
  if (status === 'Superseded' && !f['superseded-by'])
    warnings.push('A superseded document needs `superseded-by`.');
  if (f['superseded-by'] !== undefined && status !== 'Superseded')
    warnings.push(`\`superseded-by\` does not fit the status ${status}.`);
  return warnings;
}

const withoutCode = (body: string) =>
  body.replace(/^(```|~~~)[\s\S]*?^\1/gm, '');

const cells = (row: string) =>
  row
    .trim()
    .replace(/^\||(?<!\\)\|$/g, '')
    .split(/(?<!\\)\|/)
    .map(c => c.trim().replace(/\\\|/g, '|'));

/** The first row of the table under the last `## Changelog`: the newest change stands on top. */
function newestChange(body: string): LastChange | undefined {
  const sections = withoutCode(body).split(/^##[ \t]+Changelog[ \t]*$/m);
  if (sections.length < 2) return undefined;
  const rows = sections
    .pop()!
    .split(/^##?\s/m)[0]
    .split('\n')
    .filter(l => l.startsWith('|'));
  if (rows.length < 3) return undefined;
  const names = cells(rows[0]).map(n => n.toLowerCase());
  const row = cells(rows[2]);
  const cell = (name: string) => row[names.indexOf(name)] || undefined;
  const text = cell('change');
  if (!names.includes('revision') || !text) return undefined;
  return {
    revision: cell('revision'),
    date: cell('date'),
    text: plain(text),
    status: cell('status'),
  };
}

/** Only for a document that has a `revision`: nobody has to use revisions. */
function revisionWarnings(revision: string, doc: ParsedDocument): string[] {
  if (!doc.revision)
    return [`\`revision\` is "${revision}", not a whole number from 1.`];
  const last = doc.lastChange;
  if (!last)
    return doc.status
      ? ['The document has a `revision`, but no "## Changelog" table.']
      : [];
  const warnings: string[] = [];
  if (last.revision !== revision)
    warnings.push(
      `The newest changelog row is revision ${
        last.revision ?? 'unknown'
      }, but the front matter says ${revision}.`,
    );
  if (doc.status && last.status && last.status !== doc.status)
    warnings.push(
      `The newest changelog row says ${last.status}, but the front matter says ${doc.status}.`,
    );
  return warnings;
}

function findApproval(
  body: string,
  options?: ApprovalRecordOptions,
): Approval | undefined {
  if (!options) return undefined;
  // The last record counts: an amendment adds its own below the first.
  const groups = [...body.matchAll(new RegExp(options.pattern, 'gm'))].pop()
    ?.groups;
  const by = groups?.by?.trim();
  if (!by) return undefined;
  const validation = groups?.validation?.trim();
  return {
    by,
    byOwner: options.ownerValues.includes(by),
    ...(validation ? { validation } : {}),
  };
}

/** Reads the title, the status and the rest of the lifecycle data of one file. @public */
export function parseDocument(
  source: string,
  fallbackTitle: string,
  options: ParseOptions = {},
): ParsedDocument {
  const start = source.charCodeAt(0) === 0xfeff ? 1 : 0; // byte order mark
  const text = source.slice(start).replace(/\r\n/g, '\n');
  const fm = frontMatter(text);
  const body = fm?.body ?? text;
  const heading = /^#\s+(.+)$/m.exec(withoutCode(body));
  const f = fm?.fields ?? {};
  const doc: ParsedDocument = {
    title: heading ? plain(heading[1]) : fallbackTitle,
    status: null,
    warnings: [],
  };
  if (f.class) doc.documentClass = f.class;
  if (f.date) doc.date = f.date;

  if (f.status !== undefined && isStatus(f.status)) {
    doc.status = f.status;
    doc.warnings.push(...lifecycleWarnings(f, f.status));
    if (f.gate) doc.gate = f.gate;
    if (f['deferred-until']) doc.deferredUntil = f['deferred-until'];
    if (f['superseded-by'])
      doc.supersededBy = f['superseded-by']
        .replace(/^\[|\]$/g, '')
        .split(',')
        .map(unquote)
        .filter(Boolean);
  } else {
    const words = f.status || statusWords(body);
    if (words) doc.statusText = words;
    if (f.status)
      doc.warnings.push(
        `"${f.status}" is not a status. Use one of: ${STATUSES.join(', ')}.`,
      );
    else if (!doc.documentClass)
      doc.warnings.push('The file has no `status` in its front matter.');
  }
  const lastChange = newestChange(body);
  if (lastChange) doc.lastChange = lastChange;
  if (f.revision !== undefined) {
    if (/^[1-9]\d*$/.test(f.revision)) doc.revision = Number(f.revision);
    doc.warnings.push(...revisionWarnings(f.revision, doc));
  }
  if (doc.status === 'Accepted') {
    const approval = findApproval(body, options.approvalRecord);
    if (approval) doc.approval = approval;
  }
  return doc;
}
