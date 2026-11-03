// The coverage document accounts for every operation of the 1.2.2 reference.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_OPERATIONS } from '../../src/api/operations.js';
import { parseSurface } from '../support/surface.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const reference = readFileSync(join(root, 'ref/api/hem-api-1.2.2.yaml'), 'utf8');
const document = readFileSync(join(root, 'docs/COVERAGE.md'), 'utf8');
const snapshot = readFileSync(join(root, 'tests/surface/public-api.txt'), 'utf8');

/** Every `operationId` of the reference, in file order. */
const operationIds = [...reference.matchAll(/^\s+operationId:\s*(\w+)\s*$/gm)].map((m) => m[1] as string);

/** The table rows of the document: operation id, method and path, public calls. */
const rows = [...document.matchAll(/^\| `(\w+)` \| `([A-Z]+ [^`]+)` \| ([^|]+) \|/gm)].map((m) => ({
  id: m[1] as string,
  endpoint: m[2] as string,
  calls: [...(m[3] as string).matchAll(/`([a-z]+\.[a-zA-Z]+)`/g)].map((c) => c[1] as string),
}));

describe('docs/COVERAGE.md', () => {
  // verifies: REQ-API-014
  it('lists every operation id of the reference, once, and no other', () => {
    expect(operationIds).toHaveLength(58);
    expect(rows.map((r) => r.id).sort()).toEqual([...operationIds].sort());
  });

  // verifies: REQ-API-014
  it('names the method and path of each operation as the reference does', () => {
    for (const row of rows) {
      const [method, path] = row.endpoint.split(' ') as [string, string];
      const block = reference.indexOf(`operationId: ${row.id}`);
      const pathIndex = reference.lastIndexOf(`\n  ${path}:\n`, block);
      expect(pathIndex, `${row.id}: path ${path}`).toBeGreaterThanOrEqual(0);
      const methodIndex = reference.lastIndexOf(`\n    ${method.toLowerCase()}:\n`, block);
      expect(methodIndex, `${row.id}: method ${method}`).toBeGreaterThan(pathIndex);
    }
  });

  // verifies: REQ-API-014
  it('maps every bound operation path to a public call, and every named call exists in the public surface', () => {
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
    for (const row of rows) {
      expect(row.calls.length, `${row.id}: a public call`).toBeGreaterThan(0);
      for (const call of row.calls) expect(named.has(call), `${row.id}: ${call} in the public surface`).toBe(true);
    }
    for (const spec of ALL_OPERATIONS) {
      const path = spec.path;
      expect(rows.some((r) => r.endpoint === `${spec.method} ${path}`), `${spec.name}: ${spec.method} ${path} listed`).toBe(true);
    }
  });

  // verifies: REQ-API-014
  it('states the exclusions: /api/diag/ and endpoints outside the reference', () => {
    const excluded = document.slice(document.indexOf('\n## Excluded'));
    expect(excluded).toContain('/api/diag/');
    expect(excluded).toMatch(/outside the 1\.2\.2 reference/);
  });
});
