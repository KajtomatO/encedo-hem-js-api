// The 1.3.1 scope grammar (OAS 263-288, 9199-9226), as a pure check.
import { describe, expect, it } from 'vitest';
import { FIXED_SCOPES, checkScope, describeScope, isScopeValue, scopeClaim, scopeSetKey } from '../../src/auth/scope.js';
import { HemValidationError } from '../../src/index.js';

const LOWER = '0123456789abcdef0123456789abcdef';
const UPPER = '0123456789ABCDEF0123456789ABCDEF';
const MIXED = '0123456789aBcDeF0123456789AbCdEf';

/** The error `checkScope` raises for `scope`. */
function refusal(scope: unknown): HemValidationError {
  try {
    checkScope(scope);
  } catch (error) {
    expect(error).toBeInstanceOf(HemValidationError);
    return error as HemValidationError;
  }
  throw new Error(`accepted: ${JSON.stringify(scope)}`);
}

describe('scope values', () => {
  // verifies: REQ-AUTH-028
  it('accepts the fourteen fixed names, keymgmt:use with 32 hex digits of either case, and the six storage forms', () => {
    expect(FIXED_SCOPES).toHaveLength(14);
    const accepted = [
      ...FIXED_SCOPES,
      `keymgmt:use:${LOWER}`,
      `keymgmt:use:${UPPER}`,
      `keymgmt:use:${MIXED}`,
      'storage:disk0',
      'storage:disk0:ro',
      'storage:disk0:rw',
      'storage:disk1',
      'storage:disk1:ro',
      'storage:disk1:rw',
    ];
    for (const value of accepted) {
      expect(isScopeValue(value), value).toBe(true);
      expect(checkScope(value), value).toEqual([value]);
    }
    // keymgmt:use:<32 hex> is the longest value: exactly 44 characters.
    expect(`keymgmt:use:${LOWER}`).toHaveLength(44);
  });

  // verifies: REQ-AUTH-028
  it('refuses wrong kid lengths and digits, the DEBUG disk, other storage forms, another case, a list in one string, 45 characters and the empty string', () => {
    const refused = [
      `keymgmt:use:${LOWER.slice(1)}`,
      `keymgmt:use:${LOWER}0`,
      `keymgmt:use:${LOWER.slice(1)}g`,
      'keymgmt:use:',
      'storage:disk2',
      'storage:disk1:xx',
      'storage:disk',
      'KEYMGMT:LIST',
      'keymgmt:list keymgmt:gen',
      'x'.repeat(45),
      `${'keymgmt:list'} `,
      'keymgmt:list\n',
      'x509:get',
      'keymgmt',
      '',
    ];
    for (const value of refused) {
      expect(isScopeValue(value), value).toBe(false);
      const error = refusal(value);
      expect(error.parameter).toBe('scope');
    }
    // The offending value is named (scopes are not secret).
    expect(refusal('storage:disk2').message).toContain('"storage:disk2"');
    expect(refusal('x'.repeat(100)).message).toContain('100-character value');
  });

  // verifies: REQ-AUTH-028
  it('refuses values that are not strings', () => {
    for (const value of [undefined, null, 1, true, {}, ['keymgmt:list', 1]]) refusal(value);
  });
});

describe('scope sets', () => {
  const EIGHT = ['keymgmt:list', 'keymgmt:search', 'keymgmt:gen', 'keymgmt:del', 'system:config', 'logger:get', `keymgmt:use:${LOWER}`, 'storage:disk1:rw'];

  // verifies: REQ-AUTH-028
  it('accepts eight distinct valid values with one storage value, in the caller’s order', () => {
    expect(checkScope(EIGHT)).toEqual(EIGHT);
    expect(checkScope(['keymgmt:gen', 'keymgmt:list'])).toEqual(['keymgmt:gen', 'keymgmt:list']);
    expect(checkScope(['keymgmt:list'])).toEqual(['keymgmt:list']);
  });

  // verifies: REQ-AUTH-028
  it('refuses nine values, a duplicate, two storage values, an invalid member and the empty array', () => {
    expect(refusal([...EIGHT, 'logger:del']).message).toContain('at most 8');
    expect(refusal(['keymgmt:list', 'keymgmt:gen', 'keymgmt:list']).message).toContain('"keymgmt:list" appears twice');
    expect(refusal(['storage:disk0', 'storage:disk1:ro']).message).toContain('one storage value');
    expect(refusal(['keymgmt:list', 'storage:disk2']).message).toContain('"storage:disk2"');
    expect(refusal([]).message).toContain('empty');
  });

  // verifies: REQ-AUTH-029
  it('puts one value on the wire as a string and a set as an array; the cache key ignores the order', () => {
    expect(scopeClaim(['keymgmt:gen'])).toBe('keymgmt:gen');
    expect(scopeClaim(['keymgmt:list', 'keymgmt:gen'])).toEqual(['keymgmt:list', 'keymgmt:gen']);
    expect(scopeSetKey(['keymgmt:list', 'keymgmt:gen'])).toBe(scopeSetKey(['keymgmt:gen', 'keymgmt:list']));
    expect(scopeSetKey(['keymgmt:list'])).toBe('keymgmt:list');
    expect(describeScope(['keymgmt:list', 'keymgmt:gen'])).toBe('["keymgmt:list","keymgmt:gen"]');
    expect(describeScope('keymgmt:list')).toBe('"keymgmt:list"');
  });
});
