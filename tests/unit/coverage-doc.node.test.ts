// The coverage document accounts for every operation of the 1.3.1 contract.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_OPERATIONS } from '../../src/api/operations.js';
import { documentedMethods } from '../support/doc-check.js';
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

/** The `.d.ts` files of the build. */
function declarationFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? declarationFiles(path) : path.endsWith('.d.ts') ? [path] : [];
  });
}

/** `<namespace>.<method>` → the milestone its emitted TSDoc states ("Introduced in M<n>."). */
const classNamespace: Record<string, string> = { SystemApi: 'system', KeysApi: 'keys', CryptoApi: 'crypto', AuthApi: 'auth', LoggerApi: 'logger', StorageApi: 'storage' };
const documentedMilestone = new Map<string, string | undefined>(
  (existsSync(join(root, 'dist')) ? declarationFiles(join(root, 'dist')) : [])
    .flatMap((file) => documentedMethods(readFileSync(file, 'utf8')))
    .map((m) => [`${classNamespace[m.className] ?? m.className}.${m.method}`, /Introduced in (M\d+)\./.exec(m.doc)?.[1]] as const),
);

/** The milestone column: the first call's milestone, then `; \`<call>\` M<n>` for each call introduced in another one. */
function milestones(row: { milestone: string; calls: string[] }): Map<string, string> {
  const match = /^(M[1-4])((?:; `[a-z]+\.[a-zA-Z]+` M[1-4])*)$/.exec(row.milestone);
  expect(match, `milestone column "${row.milestone}"`).not.toBeNull();
  const exceptions = new Map([...(match?.[2] ?? '').matchAll(/`([a-z]+\.[a-zA-Z]+)` (M[1-4])/g)].map((m) => [m[1] as string, m[2] as string]));
  for (const call of exceptions.keys()) expect(row.calls, `${row.milestone}: ${call} is a call of the row`).toContain(call);
  return new Map(row.calls.map((call) => [call, exceptions.get(call) ?? (match?.[1] as string)]));
}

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
  it('maps every other operation to a public call of the surface, with no pending row', () => {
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
    const bound = rows.filter((r) => r.callText !== 'out of scope');
    expect(bound).toHaveLength(73);
    for (const row of bound) {
      expect(row.callText, `${row.id}: no pending row`).not.toMatch(/pending|STEP-/);
      expect(row.calls.length, `${row.id}: a public call`).toBeGreaterThan(0);
      for (const call of row.calls) expect(named.has(call), `${row.id}: ${call} in the public surface`).toBe(true);
    }
    expect(document).not.toMatch(/pending \(STEP-/);
    for (const spec of ALL_OPERATIONS) {
      const row = rows.find((r) => r.endpoint === `${spec.method} ${spec.path}`);
      expect(row, `${spec.name}: ${spec.method} ${spec.path} listed`).toBeDefined();
      // The login challenge (`auth.challenge`) is internal to `auth.login` and has no public method.
      if (documentedMilestone.has(spec.name)) expect(row?.calls, `${spec.method} ${spec.path}: names ${spec.name}`).toContain(spec.name);
      else expect(spec.name, `${spec.name} has no public method`).toBe('auth.challenge');
    }
  });

  // verifies: REQ-API-017, REQ-API-007
  it('names for each call the milestone its documentation states (M1 to M4)', () => {
    expect(existsSync(join(root, 'dist')), 'run `npm run build` first').toBe(true);
    for (const row of rows.filter((r) => r.callText !== 'out of scope')) {
      for (const [call, milestone] of milestones(row)) {
        expect(documentedMilestone.get(call), `${row.id}: ${call} is documented as introduced in ${milestone}`).toBe(milestone);
      }
    }
    for (const row of rows.filter((r) => r.callText === 'out of scope')) expect(row.milestone, row.id).toBe('—');
  });

  // verifies: REQ-API-017
  it('lists each call that covers several operations under that call, with all of them', () => {
    const section = document.slice(document.indexOf('\n## One call, several operations\n'), document.indexOf('\n## Out of scope'));
    expect(section.length, 'section "One call, several operations"').toBeGreaterThan(40);
    const listed = new Map([...section.matchAll(/^- `([a-z]+\.[a-zA-Z]+)`: (.+)\.$/gm)].map((m) => [m[1] as string, [...(m[2] as string).matchAll(/`(\w+)`/g)].map((i) => i[1] as string)]));
    const byCall = new Map<string, string[]>();
    for (const row of rows) for (const call of row.calls) byCall.set(call, [...(byCall.get(call) ?? []), row.id]);
    const several = new Map([...byCall].filter(([, ids]) => ids.length > 1));
    expect([...listed.keys()].sort()).toEqual([...several.keys()].sort());
    for (const [call, ids] of several) expect(listed.get(call), call).toEqual(ids);
    // The variants the requirement names are among them.
    for (const call of ['keys.list', 'logger.list', 'storage.unlock', 'crypto.random', 'system.attestation', 'system.checkin', 'auth.login']) expect(several.has(call), call).toBe(true);
    expect(listed.get('storage.unlock')).toEqual(['getStorageUnlock', 'getStorageUnlockRw', 'getStorageUnlockRo']);
  });

  // verifies: REQ-API-017
  it('notes that the firmware has no private-key export', () => {
    const section = document.slice(document.indexOf('\n## Out of scope'));
    expect(section).toMatch(/Private-key export\.\*\* Firmware 1\.3\.x has no route that returns a\s+private key \(OAS 437\)/);
  });

  // verifies: REQ-API-017
  it('has no row saying that an operation is not sent', () => {
    for (const row of rows) expect(row.note, row.id).not.toMatch(/\bnot (called|sent)\b/i);
  });
});
