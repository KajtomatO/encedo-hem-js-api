// The error classes document the firmware 1.3.1 status meanings (OAS 334-358),
// and the documentation reaches the emitted type declarations.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const declarations = join(root, 'dist/errors.d.ts');

/** The TSDoc block right above `export declare class <name>`, '' if none. */
function classDoc(text: string, name: string): string {
  const match = new RegExp(`(/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/)\\s*export declare class ${name}\\b`).exec(text);
  return match?.[1] ?? '';
}

describe('error class documentation', () => {
  const text = existsSync(declarations) ? readFileSync(declarations, 'utf8') : '';

  // verifies: REQ-API-002
  it('states the 1.3.1 meaning of 403, 404, 406, 409 and 503 with the contract lines', () => {
    expect(existsSync(declarations), 'run `npm run build` first').toBe(true);
    const expected: Record<string, readonly string[]> = {
      HemForbiddenError: ['403', 'scope', 'clock', 'policy', 'OAS 345'],
      HemNotFoundError: ['404', 'NOT_FOUND', 'OAS 346', 'HemDeviceError', '@since M4'],
      HemOperationFailedError: ['406', 'OAS 348', 'HemNotFoundError', '409'],
      HemDeviceStateError: ['409', 'busy', 'OAS 157-166', 'already exists', 'OAS 349', 'HemRemoteLockError', 'HemDefragRefusedError'],
      HemRemoteLockError: ['503', 'REMOTE_LOCK', 'OAS 357', 'check-in', 'HemDeviceStateError', '@since M4', 'system.defragCheck', 'OAS 4008-4014', 'retried later'],
      HemDefragRefusedError: ['409', 'OAS 4099-4108', 'DEVICE_STATE', 'HemDeviceStateError', 'system.defragStart', '@since M4'],
      HemOriginRejectedError: ['412', 'OAS 180-183', 'browser'],
      HemDeviceError: ['500', '405', '411', '414', '501', 'HemNotFoundError'],
    };
    for (const [name, phrases] of Object.entries(expected)) {
      const doc = classDoc(text, name);
      for (const phrase of phrases) expect(doc, `${name} documents ${phrase}`).toContain(phrase);
    }
  });

  // verifies: REQ-API-002
  it('no longer gives 406 the 1.2.2 meanings "not found" or "already exists"', () => {
    const doc = classDoc(text, 'HemOperationFailedError');
    expect(doc).toMatch(/no longer 406/);
    expect(doc).not.toMatch(/refused or failed/);
  });
});
