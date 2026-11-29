// The TSDoc of auth.changePassphrase states both proof forms, the single-use
// nonce, the 400 and 403 meanings and the role rule, citing the contract
// (REQ-SYS-013, OAS 2247-2255), in the emitted declarations.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { docText, documentedMethods } from '../support/doc-check.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const declarations = join(root, 'dist/api/auth-api.d.ts');

describe('auth.changePassphrase documentation', () => {
  // verifies: REQ-SYS-013
  it('states both proof forms, the single-use nonce, the 400 and 403 meanings and the role rule', () => {
    expect(existsSync(declarations), 'run `npm run build` first').toBe(true);
    const method = documentedMethods(readFileSync(declarations, 'utf8')).find((m) => m.className === 'AuthApi' && m.method === 'changePassphrase');
    const doc = docText(method?.doc ?? '').replace(/\s+/g, ' ');
    for (const text of [
      'OAS 2247-2255',
      'X25519(new private key, `spk`) followed by X25519(current private key, `spk`), 64 bytes',
      'X25519(new private key, `spk`) alone, 32 bytes',
      '**user role** (`sub` `U`)',
      '**master role** (`sub` `M`',
      'The nonce is accepted once, within 15 minutes',
      'never sends a nonce twice',
      'the whole attempt runs once more',
      '@throws HemBadRequestError (400)',
      '@throws HemForbiddenError (403)',
      'OAS 2232-2233',
      'keeps its master credential',
      'credential is the new key and every cached token is dropped',
    ]) {
      expect(doc, text).toContain(text);
    }
  });
});
