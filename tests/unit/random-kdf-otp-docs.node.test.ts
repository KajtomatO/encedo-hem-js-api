// The TSDoc of crypto.random, crypto.kdf, crypto.otpGenerate and crypto.otpVerify
// in the emitted declarations: the any-token and no-token access of random, the
// KDF constructions and key rule, the unset-clock 409 of TOTP, and the caller's
// duty to refuse OTP replays, and that the 400 of kdf and OTP names the key type
// (OAS 250-257, 5578-5583, 5682-5690, 6741-6750, 6822-6829, 6886-6889).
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

describe('random, KDF and OTP documentation', () => {
  // verifies: REQ-OPS-017, REQ-AUTH-030, REQ-SYS-017
  it('random states the lengths, one request per call, any valid token and no token on a device that is not initialised', () => {
    const doc = docOf('random');
    for (const text of ['1 to 8192, or 32 when `length` is omitted', 'One call is one request', 'any valid token', '`keymgmt:list`', 'goes without a token and no login is attempted', 'never raw TRNG output', 'Token scope: any valid token']) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-OPS-018, REQ-API-019
  it('kdf states both constructions, the key rule and the statuses; salt and info say "omit for none; an empty value is refused"', () => {
    const doc = docOf('kdf');
    for (const text of ['HKDF (RFC 5869', 'SP 800-108r1', 'K(i) = HMAC(key, [i]32 || info || [L]32)', '`SHA2-256`, `SHA2-384` or `SHA2-512`', '`keys.derive`', '`HemBadRequestError` (400)', '`HemNotFoundError` (404)', '`HemOperationFailedError` (406)']) {
      expect(doc, text).toContain(text);
    }
    expect(doc).toContain("The 400's message names the key-type reading, and a request the device refused as malformed");
    for (const member of ['salt', 'info']) expect(memberDoc('KdfParams', member), member).toContain('Omit for none; an empty value is refused.');
    expect(memberDoc('KdfParams', 'info')).toContain('`encedo-`');
  });

  // verifies: REQ-OPS-019
  it('otpGenerate states the SHA1 key, the step, the unset-clock 409 and its remedies, and the reply checks', () => {
    const doc = docOf('otpGenerate');
    for (const text of ['stored `SHA1` key', 'T = floor(`time` / `period`)', 'names the unset clock', '`system.checkin()` or pass `time`', 'does not carry the code', "The 400's message names the key-type reading"]) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-OPS-020
  it('otpVerify states that the caller must keep the last accepted step and refuse replays, and the window', () => {
    const doc = docOf('otpVerify');
    for (const text of ['**Replays are the caller\'s to refuse.**', 'The device keeps no replay state', 'Keep the last accepted `step` per key and refuse a step that is not larger', 'The library stores nothing', 'T - `window` (not below 0) to T + `window`', 'fail-closed']) {
      expect(doc, text).toContain(text);
    }
    expect(memberDoc('OtpVerification', 'step')).toContain('refuse a later step that is not larger');
  });
});
