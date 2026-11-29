/**
 * The scope grammar of firmware 1.3.1 and scope sets: which scope values a
 * token request may carry, and the forms the library sends and caches them
 * in.
 *
 * @packageDocumentation
 */
import { HemValidationError } from '../errors.js';

/**
 * A token scope as the device's scope rules allow it (firmware 1.3.1,
 * OAS 263-288, 9199-9226): one scope value, or a scope set — an array of 1
 * to 8 distinct values, in the order given, of which at most one starts with
 * `storage:`. One token obtained for a set serves every value in it.
 *
 * A value is matched exactly and case-sensitively, at most 44 characters,
 * and is one of:
 * - `auth:ext:pair`, `system:config`, `system:upgrade`, `system:shutdown`,
 *   `logger:get`, `logger:del`, `keymgmt:list`, `keymgmt:search`,
 *   `keymgmt:get`, `keymgmt:del`, `keymgmt:gen`, `keymgmt:upd`,
 *   `keymgmt:imp`, `keymgmt:derive`;
 * - `keymgmt:use:<kid>` with exactly 32 hexadecimal digits (the key need
 *   not exist; the device compares the hex case as sent);
 * - `storage:disk0` or `storage:disk1`, optionally followed by `:ro` or
 *   `:rw`.
 *
 * Anything else — another case, a space-separated list in one string, the
 * DEBUG-build `storage:disk2`, the former x509 scopes, `''`, `[]` — is
 * refused with `HemValidationError` before any request, since the device
 * would refuse it only after consuming the login nonce and counting a
 * failed login (OAS 734-739, 812-817).
 */
export type Scope = string | readonly string[];

/** Longest scope value (OAS 9202). */
export const MAX_SCOPE_VALUE_LENGTH = 44;
/** Most values in one scope set (OAS 265-268, 9222-9223). */
export const MAX_SCOPE_SET_SIZE = 8;

/** The fourteen fixed scope names (OAS 272-285). */
export const FIXED_SCOPES: readonly string[] = [
  'auth:ext:pair',
  'system:config',
  'system:upgrade',
  'system:shutdown',
  'logger:get',
  'logger:del',
  'keymgmt:list',
  'keymgmt:search',
  'keymgmt:get',
  'keymgmt:del',
  'keymgmt:gen',
  'keymgmt:upd',
  'keymgmt:imp',
  'keymgmt:derive',
];

const FIXED = new Set(FIXED_SCOPES);
const KEY_USE = /^keymgmt:use:[0-9a-fA-F]{32}$/;
// disk 2 exists only in a DEBUG build (OAS 287, 9206-9207); the release grammar is 0..1.
const STORAGE = /^storage:disk[01](:ro|:rw)?$/;

/** How a value appears in an error message: the value itself when it is a short string, else its kind. */
function shown(value: unknown): string {
  if (typeof value === 'string') return value.length <= 64 ? JSON.stringify(value) : `a ${value.length}-character value`;
  return value === null ? 'null' : `a ${typeof value}`;
}

function fail(parameter: string, problem: string): never {
  throw new HemValidationError(`Invalid ${parameter}: ${problem}`, { parameter });
}

/** Whether `value` is one scope value of the 1.3.1 grammar. */
export function isScopeValue(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_SCOPE_VALUE_LENGTH && (FIXED.has(value) || KEY_USE.test(value) || STORAGE.test(value));
}

/**
 * Check a scope or scope set against the 1.3.1 rules and return its values
 * in the caller's order. Raises `HemValidationError` naming the offending
 * value; nothing is sent.
 */
// implements: REQ-AUTH-028
export function checkScope(scope: unknown, parameter = 'scope'): readonly string[] {
  const values: readonly unknown[] = typeof scope === 'string' ? [scope] : Array.isArray(scope) ? (scope as readonly unknown[]) : fail(parameter, 'must be a scope value or an array of 1 to 8 scope values');
  if (values.length === 0) fail(parameter, 'an empty scope set is refused; give 1 to 8 scope values');
  if (values.length > MAX_SCOPE_SET_SIZE) fail(parameter, `a scope set holds at most ${MAX_SCOPE_SET_SIZE} values, not ${values.length}`);
  for (const value of values) {
    if (!isScopeValue(value)) fail(parameter, `${shown(value)} is not a scope value of firmware 1.3.1`);
  }
  const strings = values as readonly string[];
  const duplicate = strings.find((value, index) => strings.indexOf(value) !== index);
  if (duplicate !== undefined) fail(parameter, `${shown(duplicate)} appears twice in the scope set`);
  if (strings.filter((value) => value.startsWith('storage:')).length > 1) fail(parameter, 'a scope set holds at most one storage value');
  return Object.freeze([...strings]);
}

/** The wire form of checked values: a string for one value, an array for a set (OAS 9209-9226). */
export function scopeClaim(values: readonly string[]): string | readonly string[] {
  return values.length === 1 ? (values[0] as string) : values;
}

/** The scope as the caller gave it: a string stays a string, an array is copied. */
export function asRequested(scope: Scope, values: readonly string[]): Scope {
  return typeof scope === 'string' ? (values[0] as string) : values;
}

/** A readable form of checked values for messages: `"a"` or `["a","b"]`. */
export function describeScope(values: Scope): string {
  return JSON.stringify(typeof values === 'string' ? values : values.length === 1 ? values[0] : values);
}

/** Order-independent key of a scope set, for caches and in-flight acquisitions. */
export function scopeSetKey(values: readonly string[]): string {
  return [...values].sort().join(' ');
}
