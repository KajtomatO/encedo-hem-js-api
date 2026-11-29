// The snapshot comparison must fail on changes and removals and pass on additions.
import { describe, expect, it } from 'vitest';
import { breakingChanges, exportedNames, formatSurface, parseSurface, surfaceEntries, surfaceViolations, unlistedChanges } from '../support/surface.js';

const v1 = `/** Doc; with a semicolon. */
export declare class KeysApi {
    #private;
    /** @internal */
    constructor(context: Context);
    /** Create; returns the id. */
    create(params: CreateKeyParams, options?: CallOptions): Promise<string>;
    get(kid: string, options?: CallOptions): Promise<KeyDetails>;
    get role(): Role | undefined;
}
export interface CreateKeyParams {
    label: string;
    type: KeyType;
}
export type KeyType = 'AES256' | 'SHA2-256';
export declare const HEM_API_VERSION = "1.2.2";
`;

const surface = (text: string): Map<string, string> => {
  const all = new Map<string, string>();
  for (const name of ['KeysApi', 'CreateKeyParams', 'KeyType', 'HEM_API_VERSION']) for (const [k, v] of surfaceEntries(name, text)) all.set(k, v);
  return all;
};

describe('surface snapshot comparison', () => {
  // verifies: REQ-API-015
  it('extracts one entry per declaration and public member, leaving out private and internal ones', () => {
    expect([...surface(v1).keys()].sort()).toEqual([
      'CreateKeyParams',
      'CreateKeyParams.label',
      'CreateKeyParams.type',
      'HEM_API_VERSION',
      'KeyType',
      'KeysApi',
      'KeysApi.create',
      'KeysApi.get',
      'KeysApi.role',
    ]);
    expect(surface(v1).get('KeysApi.create')).toBe('create(params:CreateKeyParams,options?:CallOptions):Promise<string>');
  });

  // verifies: REQ-API-015
  it('passes when entries are only added', () => {
    const v2 = v1
      .replace('    get role()', '    list(options?: CallOptions): Promise<KeyPage>;\n    get role()')
      .replace('    type: KeyType;\n', '    type: KeyType;\n    descr?: Uint8Array;\n');
    expect(breakingChanges(surface(v1), surface(v2))).toEqual([]);
  });

  // verifies: REQ-API-015
  it.each([
    ['a changed signature', v1.replace('create(params: CreateKeyParams, options?: CallOptions): Promise<string>', 'create(params: CreateKeyParams): Promise<string>')],
    ['a removed method', v1.replace('    get(kid: string, options?: CallOptions): Promise<KeyDetails>;\n', '')],
    ['a narrowed type', v1.replace("'AES256' | 'SHA2-256'", "'AES256'")],
    ['a changed constant', v1.replace('"1.2.2"', '"1.3.0"')],
    ['a removed property', v1.replace('    label: string;\n', '')],
  ])('fails on %s', (_, changed) => {
    expect(breakingChanges(surface(v1), surface(changed)).length).toBeGreaterThan(0);
  });

  it('round-trips through the snapshot format and reads index exports', () => {
    expect(parseSurface(formatSurface(surface(v1)))).toEqual(surface(v1));
    expect(exportedNames("export { A, B as C } from './a.js';\nexport type { D } from './d.js';\nexport declare const E = 1;")).toEqual(
      new Map([['A', './a.js'], ['C', './a.js'], ['D', './d.js'], ['E', '']]),
    );
  });
});

describe('surface freeze switch (REQ-API-015)', () => {
  const removed = v1.replace('    get(kid: string, options?: CallOptions): Promise<KeyDetails>;\n', '');
  const changed = v1.replace('"1.2.2"', '"1.3.1"');
  const added = v1.replace('    get role()', '    list(options?: CallOptions): Promise<KeyPage>;\n    get role()');

  // verifies: REQ-API-015
  it('before the freeze, accepts a removal or change once the working snapshot is edited by hand', () => {
    expect(surfaceViolations(surface(removed), surface(removed))).toEqual([]);
    expect(surfaceViolations(surface(changed), surface(changed))).toEqual([]);
    // Without the hand edit the working snapshot still catches it.
    expect(surfaceViolations(surface(v1), surface(removed))).toEqual(['removed: KeysApi.get']);
  });

  // verifies: REQ-API-015
  it('once frozen, fails a removed or changed entry even when the working snapshot was edited, and passes an addition', () => {
    const frozen = surface(v1);
    expect(surfaceViolations(surface(removed), surface(removed), frozen)).toEqual(['frozen at 1.0.0, removed: KeysApi.get']);
    expect(surfaceViolations(surface(changed), surface(changed), frozen)).toHaveLength(1);
    expect(surfaceViolations(surface(changed), surface(changed), frozen)[0]).toMatch(/^frozen at 1\.0\.0, changed: HEM_API_VERSION/);
    expect(surfaceViolations(surface(added), surface(added), frozen)).toEqual([]);
  });
});

describe('migration-notes check (REQ-API-016)', () => {
  // verifies: REQ-API-016
  it('reports every removed or changed 0.2.1 entry the notes do not name, and ignores additions', () => {
    const base = surface(v1);
    const now = surface(v1.replace('"1.2.2"', '"1.3.1"').replace('    label: string;\n', '').replace('    get role()', '    list(): Promise<KeyPage>;\n    get role()'));
    expect(unlistedChanges(base, now, '').sort()).toEqual(['CreateKeyParams.label', 'HEM_API_VERSION']);
    expect(unlistedChanges(base, now, 'The constant `HEM_API_VERSION` is 1.3.1.')).toEqual(['CreateKeyParams.label']);
    // A name without backticks, or a longer name that only contains it, does not count.
    expect(unlistedChanges(base, now, 'CreateKeyParams.label and `CreateKeyParams.labels` and `HEM_API_VERSION`')).toEqual(['CreateKeyParams.label']);
    expect(unlistedChanges(base, now, '`CreateKeyParams.label`, `HEM_API_VERSION`')).toEqual([]);
  });
});
