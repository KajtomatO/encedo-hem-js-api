// The TSDoc of keys.derive states the firmware 1.3.x derivation — the IKM rules,
// the KDF formula and that the result is reproducible, the targets, the SECP*
// default mode, the 409 and 406 meanings (OAS 5142-5172, 5264-5277) — in the
// emitted declarations, and the migration notes state the optional peer and that
// keys derived under 1.2.2 are not reproduced.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { docText, documentedMethods } from '../support/doc-check.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const declarations = join(root, 'dist/api/keymgmt.d.ts');
const flat = (text: string): string => text.replace(/\s+/g, ' ');

describe('keys.derive documentation', () => {
  // verifies: REQ-KEY-009
  it('states the IKM rules, the KDF formula, reproducibility, the targets, the SECP* default and the 409 / 406 meanings', () => {
    expect(existsSync(declarations), 'run `npm run build` first').toBe(true);
    const method = documentedMethods(readFileSync(declarations, 'utf8')).find((m) => m.className === 'KeysApi' && m.method === 'derive');
    const doc = flat(docText(method?.doc ?? ''));
    for (const text of [
      'OAS 5142-5162',
      'reproduces the key outside the device',
      'the full ECDH secret Z of `kid` and the peer',
      'Without a peer: the secret of an HMAC `SHA2-256` / `SHA2-384` / `SHA2-512` parent',
      'HKDF-SHA512 (RFC 5869) with salt = `hkdfSalt`',
      'info = `encedo-derive:v1:<target type in lower case>`',
      'reduced to a scalar in [1, n-1] (FIPS 186-5 A.2.1)',
      'first 16 bytes of SHA-1',
      'The 18 {@link DERIVABLE_KEY_TYPES}, `SHA1` and `SECP*` included',
      '`mode: ECDH` is sent for it unless `mode` is given',
      'never carries `ATT`',
      'Keys derived by firmware 1.2.x are not reproduced',
      'raises `HemDeviceStateError` (409)',
      '`HemOperationFailedError` (406) means the parent or the peer is unknown or unsuitable',
      'Token scope: `keymgmt:gen`',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-KEY-009, REQ-API-016
  it('has a migration item naming the optional peer, the salt, SHA1 and that 1.2.2 keys are not reproduced', () => {
    const notes = readFileSync(join(root, 'docs/MIGRATION-1.0.md'), 'utf8');
    const item = flat(notes.split('\n### ').find((section) => section.startsWith('Key derive:')) ?? '');
    for (const text of ['`DeriveKeyParams.peer` is optional', '`DeriveKeyParams.hkdfSalt`', 'gains `SHA1`', 'are **not** reproduced', '409 `HemDeviceStateError`', '*What to change:*']) {
      expect(item, text).toContain(text);
    }
  });
});
