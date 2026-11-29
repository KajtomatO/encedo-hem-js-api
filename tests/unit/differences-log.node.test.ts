// docs/FW-1.3.1-DIFFERENCES.md against the live tests: every simulator-only skip
// names a row of the log, and every row whose effect is a skipped, adapted or
// recorded test names a test that names the row back.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const LOG = 'docs/FW-1.3.1-DIFFERENCES.md';

interface Row {
  readonly id: string;
  readonly oas: string;
  readonly effect: string;
  readonly state: string;
}

/** The rows of the log's table: `| D-nn | operation | OAS | reference | simulator | effect | state |`. */
export function parseRows(text: string): Row[] {
  return text
    .split('\n')
    .filter((line) => /^\| D-\d{2} \|/.test(line))
    .map((line) => {
      const cells = line.split(' | ').map((cell) => cell.replace(/^\| ?| ?\|$/g, '').trim());
      return { id: cells[0] as string, oas: cells[2] as string, effect: cells[5] as string, state: cells[6] as string };
    });
}

/** The test files an effect names. */
const namedFiles = (effect: string): string[] => [...effect.matchAll(/`(tests\/[\w/.-]+\.test\.ts)`/g)].map((m) => m[1] as string);

/** The simulator skips of a source: the row each `skipOnSimulator(…, 'D-nn', …)` names. */
const skipsIn = (source: string): string[] => [...source.matchAll(/skipOnSimulator\(\s*\w+\s*,\s*'(D-\d{2})'/g)].map((m) => m[1] as string);

/** Problems of the log against a set of live test sources (path → text). */
export function crossCheck(rows: readonly Row[], sources: ReadonlyMap<string, string>): string[] {
  const problems: string[] = [];
  const byId = new Map(rows.map((row) => [row.id, row]));
  if (byId.size !== rows.length) problems.push('duplicate row ids');
  rows.forEach((row, i) => {
    if (row.id !== `D-${String(i + 1).padStart(2, '0')}`) problems.push(`${row.id}: rows are numbered D-01, D-02, … in order`);
    if (!/^\d+(-\d+)?(, \d+(-\d+)?)*$/.test(row.oas)) problems.push(`${row.id}: the OAS column must list line numbers, not ${JSON.stringify(row.oas)}`);
    if (!/^(open|simulator only|settled \(.+\))$/.test(row.state)) problems.push(`${row.id}: state ${JSON.stringify(row.state)} is not open, simulator only or settled (…)`);
    const kind = /^(skipped|adapted|recorded):|^none\b/.exec(row.effect)?.[0];
    if (kind === undefined) problems.push(`${row.id}: the effect must start with skipped:, adapted:, recorded: or none`);
    if (kind !== undefined && kind !== 'none') {
      const files = namedFiles(row.effect);
      if (files.length === 0) problems.push(`${row.id}: a ${kind} row names its test file`);
      for (const file of files) {
        const source = sources.get(file);
        if (source === undefined) problems.push(`${row.id}: ${file} does not exist`);
        else if (!source.includes(row.id)) problems.push(`${row.id}: ${file} does not name the row`);
        else if (kind === 'skipped:' && !skipsIn(source).includes(row.id)) problems.push(`${row.id}: ${file} has no skipOnSimulator for the row`);
      }
    }
  });
  for (const [file, source] of sources) {
    for (const id of skipsIn(source)) {
      const row = byId.get(id);
      if (row === undefined) problems.push(`${file}: skipOnSimulator names ${id}, which is not a row of the log`);
      else if (!row.effect.startsWith('skipped:') || !namedFiles(row.effect).includes(file)) problems.push(`${file}: skips for ${id}, whose row is not a skipped: row naming this file`);
    }
    for (const id of new Set([...source.matchAll(/\bD-\d{2}\b/g)].map((m) => m[0]))) {
      if (!byId.has(id)) problems.push(`${file}: names ${id}, which is not a row of the log`);
    }
  }
  return problems;
}

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)]));
}

const liveSources = (): Map<string, string> =>
  new Map(
    ['tests/integration', 'tests/disposable', 'tests/attended']
      .flatMap((dir) => listFiles(join(root, dir)))
      .filter((file) => file.endsWith('.ts'))
      .map((file) => [relative(root, file).split('\\').join('/'), readFileSync(file, 'utf8')]),
  );

describe('the virtual-HEM difference log', () => {
  const text = readFileSync(join(root, LOG), 'utf8');
  const rows = parseRows(text);

  // verifies: REQ-TEST-016
  it('exists with the row format and the expected baseline rows', () => {
    expect(rows.length).toBeGreaterThanOrEqual(10);
    expect(text).toMatch(/\| ID \| Operation \| OAS \| Reference says \| Virtual HEM \(f475f49\) \| Effect on the tests \| State \|/);
    expect(text).toContain('f475f49f0d85c915977a7e0544720f994b75ea17');
    expect(text).toMatch(/### Baseline run of STEP-M4A-060/);
    const topics = rows.map((row) => text.split('\n').find((line) => line.startsWith(`| ${row.id} |`)) ?? '').join('\n');
    for (const topic of [/TLS on the HTTPS port/, /clock/i, /check order/i, /shutdown/, /newcrt/, /fwc/, /repo_stats/, /storage_mode/, /Request rate/, /asymmetric KID/]) expect(topics).toMatch(topic);
  });

  // verifies: REQ-TEST-016
  it('every simulator skip names a row, and every row of a skipped, adapted or recorded test names a test that names it back', () => {
    expect(crossCheck(rows, liveSources())).toEqual([]);
  });

  // verifies: REQ-TEST-016
  it('the cross-check finds each kind of mismatch (negative cases)', () => {
    const row = (id: string, effect: string, state = 'open'): Row => ({ id, oas: '1-2', effect, state });
    const sources = new Map([
      ['tests/integration/a.test.ts', "await skipOnSimulator(context, 'D-01', 'why');"],
      ['tests/integration/b.test.ts', '// D-02 accepts both'],
      ['tests/integration/c.test.ts', "await skipOnSimulator(ctx, 'D-09', 'no such row');"],
    ]);
    const problems = crossCheck([row('D-01', 'skipped: `tests/integration/a.test.ts`'), row('D-02', 'adapted: `tests/integration/missing.test.ts`'), row('D-04', 'recorded: nothing named', 'maybe')], sources);
    expect(problems).toEqual(
      expect.arrayContaining([
        'D-02: tests/integration/missing.test.ts does not exist',
        'D-04: rows are numbered D-01, D-02, … in order',
        'D-04: state "maybe" is not open, simulator only or settled (…)',
        'D-04: a recorded: row names its test file',
        'tests/integration/c.test.ts: skipOnSimulator names D-09, which is not a row of the log',
        'tests/integration/c.test.ts: names D-09, which is not a row of the log',
      ]),
    );
    expect(crossCheck([row('D-01', 'adapted: `tests/integration/a.test.ts`')], new Map([['tests/integration/a.test.ts', "skipOnSimulator(c, 'D-01', 'x')"]]))).toEqual([
      'tests/integration/a.test.ts: skips for D-01, whose row is not a skipped: row naming this file',
    ]);
  });

  // verifies: REQ-TEST-016
  it('the README test section and KNOWN-ISSUES.md point to the log', () => {
    expect(readFileSync(join(root, 'README.md'), 'utf8')).toContain(LOG);
    expect(readFileSync(join(root, 'KNOWN-ISSUES.md'), 'utf8')).toContain(LOG);
    expect(readFileSync(join(root, 'tests/README.md'), 'utf8')).toContain(LOG);
  });
});
