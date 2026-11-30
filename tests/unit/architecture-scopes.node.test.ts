// The scope each bound operation declares is the one ARCHITECTURE.md §6 lists
// for its group, for the whole 1.3.1 operation list. Together with the
// conformance test (the scope requested at login and carried by the token
// equals the declared one), this ties every authenticated operation to §6.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_OPERATIONS } from '../../src/api/operations.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const architecture = readFileSync(join(root, 'ARCHITECTURE.md'), 'utf8');

/** The rows of the §6 "Protocol bindings" table: group and scope column. */
const section = architecture.slice(architecture.indexOf('\n## 6. Protocol bindings\n'), architecture.indexOf('\n### 6.1 '));
const table = [...section.matchAll(/^\| (auth|system|keymgmt|crypto|logger|storage) \| [^|]+ \| ([^|]+) \| [^|]+ \|$/gm)].map((m) => ({
  group: m[1] as string,
  scopes: m[2] as string,
}));

/** A declared scope as §6 writes it: path parameters as `<name>`, the storage slot as `<N>`. */
function wording(scope: string | readonly string[] | null): string[] {
  if (scope === null) return ['none'];
  if (scope === 'any') return ['any valid token'];
  const values = typeof scope === 'string' ? [scope] : scope;
  return values.map((value) => `\`${value.replace('{slot}', '<N>').replace(/\{(\w+)\}/g, '<$1>')}\``);
}

describe('ARCHITECTURE.md §6 scope table', () => {
  // verifies: REQ-AUTH-005
  it('lists for every bound 1.3.1 operation the scope its description declares, in a row of its group', () => {
    expect(table.length).toBeGreaterThanOrEqual(20);
    // 73 bound operations; the login challenge and proof share one description each way.
    expect(ALL_OPERATIONS.length).toBeGreaterThanOrEqual(73);
    for (const spec of ALL_OPERATIONS) {
      const rows = table.filter((row) => row.group === spec.group);
      expect(rows.length, `${spec.name}: a §6 row for group ${spec.group}`).toBeGreaterThan(0);
      const expected = wording(spec.scope);
      const row = rows.find((r) => expected.every((value) => r.scopes.includes(value)));
      expect(row, `${spec.name} (${spec.method} ${spec.path}): ${expected.join(' and ')} in a §6 ${spec.group} row`).toBeDefined();
      // A two-value set is listed as one token holding both.
      if (expected.length > 1) expect(row?.scopes, spec.name).toMatch(/in one token|\+ `<ext_kid>`/);
    }
  });
});

describe('ARCHITECTURE.md §6 quirks table', () => {
  it('marks each 1.2.2 quirk as history with the step that retired it, or as still applying', () => {
    const quirks = [...section.matchAll(/^\| (\d+) \| .+ \| ([^|]+) \| ([^|]+) \|$/gm)].map((m) => ({ n: Number(m[1]), onFirmware: (m[2] as string).trim(), handling: (m[3] as string).trim() }));
    expect(quirks.map((q) => q.n)).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
    for (const quirk of quirks) {
      expect(quirk.handling, `quirk ${quirk.n}`).toMatch(/^(History\b|Still )/);
      if (quirk.handling.startsWith('History')) expect(quirk.handling, `quirk ${quirk.n}`).toMatch(/STEP-M\d[AB]-\d{3}/);
      // A quirk 1.3.1 no longer has is history.
      if (/^\*\*(Obsolete|Fixed|Inverted|Superseded)/.test(quirk.onFirmware)) expect(quirk.handling, `quirk ${quirk.n}`).toMatch(/^History/);
      expect(quirk.handling, `quirk ${quirk.n}`).not.toMatch(/, done\b|\(done\)/);
    }
  });
});
