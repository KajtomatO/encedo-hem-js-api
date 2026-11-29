// The coverage document accounts for every operation of the 1.3.1 contract.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_OPERATIONS } from '../../src/api/operations.js';
import { parseSurface } from '../support/surface.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const referenceFile = join(root, 'ref/api/hem-api-1.3.1.yaml');
const reference = readFileSync(referenceFile, 'utf8');
const document = readFileSync(join(root, 'docs/COVERAGE.md'), 'utf8');
const snapshot = readFileSync(join(root, 'tests/surface/public-api.txt'), 'utf8');

/** Every `operationId` of the contract, in file order. */
const operationIds = [...reference.matchAll(/^\s+operationId:\s*(\w+)\s*$/gm)].map((m) => m[1] as string);

/** The table rows of the document: operation id, method and path, public calls, milestone, note. */
const rows = [...document.matchAll(/^\| `(\w+)` \| `([A-Z]+ [^`]+)` \| ([^|]+) \| ([^|]+) \|([^|]*)\|$/gm)].map((m) => ({
  id: m[1] as string,
  endpoint: m[2] as string,
  callText: (m[3] as string).trim(),
  calls: [...(m[3] as string).matchAll(/`([a-z]+\.[a-zA-Z]+)`/g)].map((c) => c[1] as string),
  milestone: (m[4] as string).trim(),
  note: (m[5] as string).trim(),
}));

/** The 21 operations only DIAG builds serve (OAS 34): `/api/diag/*` and four upgrade sub-routes. */
const isDiagOnly = (endpoint: string): boolean =>
  / \/api\/diag\//.test(endpoint) || / \/api\/system\/upgrade\/(install_bl|upload_bootldr|erase_cut\/\{us\}|res_stat)$/.test(endpoint);

describe('docs/COVERAGE.md', () => {
  // verifies: REQ-API-017
  it('reads the vendored contract whose SHA-256 ref/api/README.md records', () => {
    const recorded = /\| `hem-api-1\.3\.1\.yaml` \| `([0-9a-f]{64})` \|/.exec(readFileSync(join(root, 'ref/api/README.md'), 'utf8'))?.[1];
    expect(recorded, 'SHA-256 row of hem-api-1.3.1.yaml in ref/api/README.md').toBeDefined();
    expect(createHash('sha256').update(readFileSync(referenceFile)).digest('hex')).toBe(recorded);
    expect(reference).toMatch(/^info:\n {2}title: Encedo HEM REST API\n {2}version: "1\.3\.1"$/m);
  });

  // verifies: REQ-API-017
  it('lists every operation id of the contract (94), once, and no other', () => {
    expect(operationIds).toHaveLength(94);
    expect(new Set(operationIds).size).toBe(94);
    expect(rows.map((r) => r.id).sort()).toEqual([...operationIds].sort());
  });

  // verifies: REQ-API-017
  it('names the method and path of each operation as the contract does', () => {
    for (const row of rows) {
      const [method, path] = row.endpoint.split(' ') as [string, string];
      const block = reference.indexOf(`operationId: ${row.id}\n`);
      const pathIndex = reference.lastIndexOf(`\n  ${path}:\n`, block);
      expect(pathIndex, `${row.id}: path ${path}`).toBeGreaterThanOrEqual(0);
      const methodIndex = reference.lastIndexOf(`\n    ${method.toLowerCase()}:\n`, block);
      expect(methodIndex, `${row.id}: method ${method}`).toBeGreaterThan(pathIndex);
    }
  });

  // verifies: REQ-API-017
  it('marks exactly the 21 DIAG-only operations out of scope, each with its reason', () => {
    const outOfScope = rows.filter((r) => r.callText === 'out of scope');
    expect(outOfScope.map((r) => r.id).sort()).toEqual(rows.filter((r) => isDiagOnly(r.endpoint)).map((r) => r.id).sort());
    expect(outOfScope).toHaveLength(21);
    expect(outOfScope.filter((r) => r.endpoint.includes(' /api/diag/'))).toHaveLength(17);
    for (const row of outOfScope) expect(row.note, row.id).toMatch(/DIAG builds only.*OAS 34/);
    const section = document.slice(document.indexOf('\n## Out of scope'));
    expect(section).toContain('/api/diag/');
    for (const route of ['install_bl', 'upload_bootldr', 'erase_cut', 'res_stat']) expect(section).toContain(route);
  });

  // verifies: REQ-API-017
  it('maps every other operation to a public call of the surface, or marks it pending with the step that binds it', () => {
    const surface = parseSurface(snapshot);
    // `<Class>Api.<method>` entries become `<namespace>.<method>`; KeysApi is `client.keys`.
    const namespaces: Record<string, string> = { KeysApi: 'keys' };
    const named = new Set(
      [...surface.keys()].flatMap((entry) => {
        const [owner, method] = entry.split('.');
        if (!owner?.endsWith('Api') || !method) return [];
        const namespace = namespaces[owner] ?? owner.slice(0, -3).toLowerCase();
        return [`${namespace}.${method}`];
      }),
    );
    for (const row of rows.filter((r) => r.callText !== 'out of scope')) {
      expect(row.milestone, `${row.id}: milestone`).toMatch(/^M[1-4]$/);
      const pending = /^pending \((STEP-M4A-\d{3})\)$/.exec(row.callText);
      if (pending) {
        // Tolerated only until STEP-M4A-270, and only with a step that exists in the workplan.
        const step = pending[1] as string;
        const exists = ['todo', 'doing', 'done'].some((dir) => existsSync(join(root, 'workplan', dir)) && readdirSync(join(root, 'workplan', dir)).some((f) => f.startsWith(`${step}-`)));
        expect(exists, `${row.id}: ${step} in workplan/`).toBe(true);
        continue;
      }
      expect(row.calls.length, `${row.id}: a public call`).toBeGreaterThan(0);
      for (const call of row.calls) expect(named.has(call), `${row.id}: ${call} in the public surface`).toBe(true);
    }
    for (const spec of ALL_OPERATIONS) {
      const row = rows.find((r) => r.endpoint === `${spec.method} ${spec.path}`);
      expect(row, `${spec.name}: ${spec.method} ${spec.path} listed`).toBeDefined();
      expect(row?.callText.startsWith('pending'), `${spec.name}: bound, so not pending`).toBe(false);
    }
  });

  // verifies: REQ-API-017
  it('has no row saying that an operation is not sent', () => {
    for (const row of rows) expect(row.note, row.id).not.toMatch(/\bnot (called|sent)\b/i);
  });
});
