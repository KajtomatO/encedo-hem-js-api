// The TSDoc of encrypt, decrypt, wrap and unwrap states the firmware 1.3.1 rules
// in the emitted declarations — the key-size rule of the stored-key mode, that CBC
// is not authenticated, the HKDF-SHA512 derivation of the agreed-key mode and that
// its 1.2.2 material does not decrypt or unwrap (OAS 497-501, 6000-6012,
// 6151-6156, 6305-6316) — and the migration notes cover the removed ECB names, the
// renamed HKDF context and the GCM IV. The TSDoc of hmac and hmacVerify states that
// their 406 / 404 message names the contract's readings (OAS 5348-5351, 5405-5410,
// 5542-5546).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { docText, documentedMethods } from '../support/doc-check.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const declarations = join(root, 'dist/api/crypto.d.ts');
const flat = (text: string): string => text.replace(/\s+/g, ' ');

function docOf(method: string): string {
  expect(existsSync(declarations), 'run `npm run build` first').toBe(true);
  const found = documentedMethods(readFileSync(declarations, 'utf8')).find((m) => m.className === 'CryptoApi' && m.method === method);
  return flat(docText(found?.doc ?? ''));
}

/** The JSDoc of one interface member in the declarations, as one line. */
function memberDoc(interfaceName: string, member: string): string {
  const text = readFileSync(declarations, 'utf8');
  const body = new RegExp(`export interface ${interfaceName} \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? '';
  const match = new RegExp(`(/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/)\\s*(?:readonly )?${member}\\??:`).exec(body);
  return flat(docText(match?.[1] ?? ''));
}

describe('cipher and wrap documentation', () => {
  // verifies: REQ-OPS-008
  it('encrypt states the key-size rule (an AES256 key for ChaCha20-Poly1305), that CBC is not authenticated, the statuses and the derivation', () => {
    const doc = docOf('encrypt');
    for (const text of [
      'CBC, GCM or ChaCha20-Poly1305',
      'must be the key size of `alg`, and ChaCha20-Poly1305 needs an `AES256` key',
      'answers 400, `HemBadRequestError`',
      '**not authenticated**',
      '16 bytes for CBC, 12 for GCM, a 12-byte nonce for ChaCha20-Poly1305',
      '`HemNotFoundError` (404)',
      '`HemOperationFailedError` (406',
      'HKDF-SHA512',
      '`encedo-encrypt:v1:<alg in lower case>:` followed by `hkdfCtx`',
      'firmware 1.2.2 (HKDF-SHA256, `ctx`) do not decrypt on 1.3.1',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-OPS-009
  it('decrypt states that CBC is not authenticated, the IV rules and that 1.2.2 agreed-key ciphertexts do not decrypt', () => {
    const doc = docOf('decrypt');
    for (const text of ['1 to 2064 bytes', 'GCM 12 — or 16 for a ciphertext made by firmware before 1.3.x', '**not authenticated**', '`HemNotFoundError` (404)', 'by firmware 1.2.2 do not decrypt on 1.3.1']) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-OPS-002
  it('wrap states that the stored key size must equal the KEK size of alg (AES128 / AES192 keys need alg) and the 400', () => {
    const doc = docOf('wrap');
    for (const text of ['must be the KEK size of `alg`, which defaults to `AES256`', 'an `AES128` or `AES192` key needs `alg` sent', 'the device answers 400 otherwise, `HemBadRequestError`', '`encedo-wrap:v1:aes<bits>:`']) {
      expect(doc, text).toContain(text);
    }
    expect(memberDoc('WrapParams', 'kid')).toContain('its size must be the KEK size of `alg` (an `AES128` or `AES192` key needs `alg`)');
  });

  // verifies: REQ-OPS-003
  it('unwrap states the 24..2064-byte input and the 406 / 404 meanings', () => {
    const doc = docOf('unwrap');
    for (const text of ['24 to 2064 bytes and a multiple of 8', '`HemOperationFailedError` (406', '`HemNotFoundError` (404']) expect(doc, text).toContain(text);
  });

  // verifies: REQ-OPS-001, REQ-OPS-015
  it('hmac states that every failure is 406 and that its message names the stored-key or the agreed-key readings', () => {
    const doc = docOf('hmac');
    for (const text of ['every failure of the operation as 406', "The 406's message names these readings: the stored-key ones without `peer`, the agreed-key ones with it."]) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-OPS-005
  it('hmacVerify states the stored-key 404 readings and that its message names them', () => {
    const doc = docOf('hmacVerify');
    for (const text of ['a symmetric key that is not an HMAC key (AES, `SHA1`)', "In the stored-key mode the 404's message names these readings."]) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-API-019, REQ-OPS-015
  it('every HKDF input, AAD and wrap IV parameter says "omit for none; an empty value is refused", the decrypt tag that an empty value is refused', () => {
    for (const [name, member] of [
      ['AgreedKeyParams', 'hkdfCtx'],
      ['AgreedKeyParams', 'hkdfSalt'],
      ['EncryptParams', 'hkdfCtx'],
      ['EncryptParams', 'hkdfSalt'],
      ['EncryptParams', 'aad'],
      ['DecryptParams', 'hkdfCtx'],
      ['DecryptParams', 'hkdfSalt'],
      ['DecryptParams', 'aad'],
      ['WrapParams', 'hkdfCtx'],
      ['WrapParams', 'hkdfSalt'],
      ['WrapParams', 'iv'],
    ] as const) {
      expect(memberDoc(name, member), `${name}.${member}`).toContain('Omit for none; an empty value is refused.');
    }
    expect(memberDoc('AgreedKeyParams', 'hkdfCtx')).toContain('`encedo-`');
    expect(memberDoc('DecryptParams', 'tag')).toContain('An empty value is refused.');
  });

  // verifies: REQ-API-016
  it('the migration notes name ECB, hkdfCtx / hkdfSalt and the GCM IV, with what to change', () => {
    const notes = readFileSync(join(root, 'docs/MIGRATION-1.0.md'), 'utf8');
    const item = (start: string): string => flat(notes.split('\n### ').find((section) => section.startsWith(start)) ?? '');
    const ecb = item('ECB cipher algorithms removed');
    for (const text of ['`CHACHA20-POLY1305`', '`CipherMode`', '*What to change:*']) expect(ecb, text).toContain(text);
    const hkdf = item('Agreed-key derivation input');
    for (const text of ['`hkdfCtx`', '`hkdfSalt`', '`MAX_HKDF_CONTEXT_BYTES`', '`encedo-`', 'HKDF-SHA512', '*What to change:*']) expect(hkdf, text).toContain(text);
    const gcm = item('Encrypt and decrypt: 12-byte GCM IV');
    for (const text of ['`EncryptResult.iv`', '`DecryptParams.iv`', '2064', '*What to change:*']) expect(gcm, text).toContain(text);
  });
});
