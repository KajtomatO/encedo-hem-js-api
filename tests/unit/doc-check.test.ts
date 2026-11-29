// The documentation checker must be able to fail.
import { describe, expect, it } from 'vitest';
import { docProblems, documentedMethods, scopeWording } from '../support/doc-check.js';

const sample = `export declare class DemoApi {
    #private;
    /** @internal */
    constructor(context: unknown);
    /**
     * Fine.
     *
     * @remarks Token scope: none. Introduced in M1.
     */
    good(options?: unknown): Promise<void>;
    /**
     * No scope here.
     *
     * @remarks Introduced in M1.
     */
    noScope(): Promise<void>;
    /** Token scope: \`keymgmt:gen\`. */
    noMilestone(): Promise<void>;
    undocumented<T>(x: T): Promise<T>;
    get role(): string;
}`;

describe('documentation checker', () => {
  // verifies: REQ-API-007
  it('finds every method with its doc block and flags a missing scope or milestone', () => {
    const methods = documentedMethods(sample);
    expect(methods.map((m) => [m.method, docProblems(m.doc)])).toEqual([
      ['good', []],
      ['noScope', ['no token scope']],
      ['noMilestone', ['no milestone']],
      ['undocumented', ['no token scope', 'no milestone']],
    ]);
    expect(methods.every((m) => m.className === 'DemoApi')).toBe(true);
  });

  // verifies: REQ-API-011
  it('requires the mass-storage note only for operations flagged so', () => {
    const doc = '/** Lists files. Token scope: `logger:get`. Introduced in M2. */';
    expect(docProblems(doc, { mscOnly: true })).toEqual(['no mass-storage hardware note']);
    expect(docProblems(doc)).toEqual([]);
    expect(docProblems(`${doc.slice(0, -2)} Needs mass-storage hardware. */`, { mscOnly: true })).toEqual([]);
  });

  // verifies: REQ-API-007
  it('accepts a scope set and "any valid token" as scope wordings, and no other free text', () => {
    const line = (scope: string): string => `/**\n * Does it.\n *\n * @remarks Token scope: ${scope}. Introduced in M4.\n */`;
    for (const accepted of [
      'none',
      'none (makes no request)',
      'any valid token',
      '`keymgmt:list`',
      '`keymgmt:use:<kid>` and `keymgmt:use:<extKid>`',
      '`storage:disk<slot>` for `ro`, `storage:disk<slot>:rw` for `rw`',
      '`system:config` (any scope is accepted)',
      // The HPKE seal: request variants, one of them any valid token.
      'any valid token for `pubkey`, `keymgmt:use:<kid>` for `kid`, `keymgmt:use:<kid>` and `keymgmt:use:<ext_kid>` for `extKid` (one token holding both)',
    ]) {
      expect(docProblems(line(accepted)), accepted).toEqual([]);
    }
    for (const refused of ['any token', 'whatever the device wants', '`keymgmt:list` or anything else', 'keymgmt:list', 'any valid token or none', 'any valid token and `keymgmt:list`', 'none for `pubkey`']) {
      expect(docProblems(line(refused)), refused).toEqual(['token scope not in an accepted wording']);
    }
    // A wording split over two comment lines is read as one line.
    expect(docProblems('/**\n * @remarks Token scope: `keymgmt:use:<kid>` (the same token serves\n *   crypto operations). Introduced in M1.\n */')).toEqual([]);
  });

  // verifies: REQ-API-007
  it('derives the expected wording from an operation description', () => {
    expect(scopeWording(null)).toBe('Token scope: none');
    expect(scopeWording('any')).toBe('Token scope: any valid token');
    expect(scopeWording('keymgmt:use:{kid}')).toBe('`keymgmt:use:<kid>`');
    expect(scopeWording(['keymgmt:use:{kid}', 'keymgmt:use:{extKid}'])).toBe('`keymgmt:use:<kid>` and `keymgmt:use:<extKid>`');
  });
});
