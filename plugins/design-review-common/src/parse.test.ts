import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDocument } from './parse';

const approvalRecord = {
  pattern:
    'Gate: R1 \\| by: (?<by>[^|\\n]+)(?:.*\\| owner-validation: (?<validation>[\\w/-]+))?',
  ownerValues: ['owner'],
};
const doc = (front: string, body = '# Title\n') =>
  parseDocument(`---\n${front}\n---\n${body}`, 'fallback', { approvalRecord });

describe('parseDocument', () => {
  it('reads the front matter', () => {
    expect(
      doc('status: Proposed\ndate: 2026-01-02\ngate: "needs a test"'),
    ).toEqual({
      title: 'Title',
      status: 'Proposed',
      date: '2026-01-02',
      gate: 'needs a test',
      warnings: [],
    });
  });

  it('reads one or more successors', () => {
    expect(
      doc(
        'status: Superseded\ndate: 2026-01-02\nsuperseded-by: [ADR-0002, other:ADR-0003]',
      ).supersededBy,
    ).toEqual(['ADR-0002', 'other:ADR-0003']);
  });

  it('never guesses a status from free text, but keeps the words', () => {
    const d = parseDocument(
      '# A design\n\n**Status:** Accepted by the team. More text.\n',
      'x',
    );
    expect(d.status).toBeNull();
    expect(d.statusText).toBe('Accepted by the team');
    expect(d.warnings).toHaveLength(1);
  });

  it.each([
    ['| Status | In review |', 'In review'],
    ['**Date:** 2026-01-02 · **Status:** Draft', 'Draft'],
    ['## Status\n\nProposed, waiting', 'Proposed, waiting'],
    ['> Status: parked', 'parked'],
  ])('finds the words in %j', (line, words) => {
    expect(parseDocument(`# T\n\n${line}\n`, 'x').statusText).toBe(words);
  });

  it('does not take prose about a status for a status', () => {
    const d = parseDocument('# T\n\nStatus codes are read from it.\n', 'x');
    expect(d.statusText).toBeUndefined();
  });

  it('keeps an unknown value as text', () => {
    const d = doc('status: Implemented\ndate: 2026-01-02');
    expect(d.status).toBeNull();
    expect(d.statusText).toBe('Implemented');
    expect(d.warnings[0]).toContain('is not a status');
  });

  it('warns about a gate that was left behind', () => {
    expect(
      doc('status: Accepted\ndate: 2026-01-02\ngate: "x"').warnings,
    ).toEqual(['`gate` is left over: the document is Accepted.']);
  });

  it('reads the last approval record, and only on an accepted document', () => {
    const body =
      '# T\n\nGate: R1 | by: owner | date: 2026-01-01 | owner-validation: n/a\n\n' +
      'Gate: R1 | by: agent-rule | date: 2026-01-02 | owner-validation: unsampled\n';
    expect(doc('status: Accepted\ndate: 2026-01-02', body).approval).toEqual({
      by: 'agent-rule',
      byOwner: false,
      validation: 'unsampled',
    });
    expect(
      doc('status: Proposed\ndate: 2026-01-02', body).approval,
    ).toBeUndefined();
  });

  it('accepts Windows line ends and a byte order mark', () => {
    const mark = String.fromCharCode(0xfeff);
    const text = [
      mark,
      '---\r\nstatus: Draft\r\ndate: 2026-01-02\r\n---\r\n# T\r\n',
    ].join('');
    expect(parseDocument(text, 'x').status).toBe('Draft');
  });

  it('allows a reference document without a status', () => {
    const d = doc('class: reference\ndate: 2026-01-02');
    expect(d.documentClass).toBe('reference');
    expect(d.warnings).toEqual([]);
  });

  it('ignores headings inside code', () => {
    expect(parseDocument('```sh\n# comment\n```\n# Real\n', 'x').title).toBe(
      'Real',
    );
  });

  const changelog = (...rows: string[]) =>
    `# T\n\n## Changelog\n\n| Revision | Date | Change | Status |\n|---|---|---|---|\n${rows.join(
      '\n',
    )}\n`;

  it('reads the revision and the newest changelog row', () => {
    const d = doc(
      'status: Proposed\ndate: 2026-01-02\nrevision: 2',
      changelog(
        '| 2 | 2026-01-09 | One queue for `a \\| b` | Proposed |',
        '| 1 | 2026-01-02 | First version | Draft |',
      ),
    );
    expect(d).toMatchObject({
      revision: 2,
      lastChange: {
        revision: '2',
        date: '2026-01-09',
        text: 'One queue for a | b',
        status: 'Proposed',
      },
      warnings: [],
    });
  });

  it('warns when the changelog and the front matter disagree', () => {
    const front = 'status: Accepted\ndate: 2026-01-02\nrevision: 3';
    expect(
      doc(front, changelog('| 2 | 2026-01-02 | Text | Proposed |')).warnings,
    ).toEqual([
      'The newest changelog row is revision 2, but the front matter says 3.',
      'The newest changelog row says Proposed, but the front matter says Accepted.',
    ]);
    expect(doc(front).warnings).toHaveLength(1);
    expect(
      doc('status: Draft\ndate: 2026-01-02\nrevision: two').warnings,
    ).toEqual(['`revision` is "two", not a whole number from 1.']);
  });

  it('asks for no changelog without a revision, or for a reference document', () => {
    expect(doc('status: Draft\ndate: 2026-01-02').warnings).toEqual([]);
    expect(
      doc('date: 2026-01-02\nrevision: 1\nclass: reference').warnings,
    ).toEqual([]);
    expect(
      doc(
        'date: 2026-01-02\nrevision: 1\nclass: reference',
        changelog('| 1 | 2026-01-02 | Text | — |'),
      ).warnings,
    ).toEqual([]);
  });

  it('does not take a changelog inside a code block for the real one', () => {
    const body = `# T\n\n~~~\n${changelog('| 9 | d | x | Draft |')}~~~\n`;
    expect(doc('status: Draft\ndate: 2026-01-02', body).lastChange).toBe(
      undefined,
    );
  });

  it.each(['adr', 'design', 'reference'])(
    'finds nothing wrong with the template %s.md',
    name => {
      const text = readFileSync(
        join(__dirname, '../../../docs/templates', `${name}.md`),
        'utf8',
      ).replace(/YYYY-MM-DD/g, '2026-01-31');
      const d = parseDocument(text, 'x');
      expect(d.warnings).toEqual([]);
      expect(d.status ?? d.documentClass).toBe(
        name === 'reference' ? 'reference' : 'Draft',
      );
    },
  );
});
