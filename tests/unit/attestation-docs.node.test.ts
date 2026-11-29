// The TSDoc of the nonce attestation and the attestation token in the emitted
// declarations: the token formats, the access rules, the proof methods per key
// type, the status meanings, that nothing is verified, and "omit for none" on
// the proof-of-possession arguments (OAS 2690-2967, 10784-10819).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { docText, documentedMethods } from '../support/doc-check.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const system = join(root, 'dist/api/system.d.ts');
const attestation = join(root, 'dist/api/attestation.d.ts');
const flat = (text: string): string => text.replace(/\s+/g, ' ');

function docOf(method: string): string {
  expect(existsSync(system), 'run `npm run build` first').toBe(true);
  const found = documentedMethods(readFileSync(system, 'utf8')).find((m) => m.className === 'SystemApi' && m.method === method);
  return flat(docText(found?.doc ?? ''));
}

/** The JSDoc of one interface member in a declaration file, as one line. */
function memberDoc(file: string, interfaceName: string, member: string): string {
  const text = readFileSync(file, 'utf8');
  const body = new RegExp(`export interface ${interfaceName}(?: extends \\w+)? \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? '';
  const match = new RegExp(`(/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/)\\s*(?:readonly )?${member}\\??:`).exec(body);
  return flat(docText(match?.[1] ?? ''));
}

describe('attestation documentation', () => {
  // verifies: REQ-SYS-036
  it('attestation states the nonce token format, the access rule and that provisioning needs the nonce-less form', () => {
    const doc = docOf('attestation');
    for (const text of [
      '`<nonce>.<SKID>.<TS>.<SIG>` with the nonce exactly as sent',
      'over SHA-256 of the text `<nonce>.<SKID>.<TS>`',
      'base64url without padding (43 to 86 characters',
      'starts with another nonce or does not have its four segments raises `HemProtocolError`',
      'the provisioning write needs the nonce-less form',
      'any valid token is accepted',
      'on a device that is not initialised the call is sent without one',
      '`GET /api/system/config/attestation/<nonce>` with `nonce`',
      'Token scope: any valid token.',
    ]) {
      expect(doc, text).toContain(text);
    }
    expect(memberDoc(system, 'AttestationOptions', 'nonce')).toContain('Omit for the nonce-less token.');
  });

  // verifies: REQ-SYS-037, REQ-NET-003, REQ-AUTH-030
  it('attestationToken states the access rules, the proof methods per key type, the statuses and that nothing is verified', () => {
    const doc = docOf('attestationToken');
    for (const text of [
      // access
      'any valid token on an initialised device',
      'none on a device that is not initialised',
      'raises `HemTlsRequiredError` before any request, the login included',
      'a token for exactly `keymgmt:use:<kid>` with the hex case as given',
      'a master (`M`) token gets 403',
      // proof methods per key type
      'an ExDSA NIST-curve key, an Edwards key or an ML-DSA key takes `{}` and returns `pop.signature`',
      'X25519 or X448 key take `verifierEphPub` and return `pop.mac`',
      'an ML-KEM key takes `ciphertext` and returns `pop.mac`',
      'a key with the `HPKE` mode takes `enc` only and returns `pop.export`',
      // result and verification
      'The result is the JWS exactly as sent (`token`)',
      '**Nothing is verified**: not the signature',
      'not the proof',
      // statuses
      'HemBadRequestError (400)',
      'Without `pop` an unknown `kid` gives a token without a key block',
      'HemForbiddenError (403)',
      'this 403 is not audit-logged',
      'HemDeviceStateError (409)',
      'an EPA without its attestation key',
      'tag `atecc_6`, not JSON, available as `bodyText`',
      'Token scope: any valid token, `keymgmt:use:<kid>` for `kid`.',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-SYS-037
  it('the proof-of-possession arguments list the method per key type', () => {
    const text = flat(docText(readFileSync(attestation, 'utf8')));
    for (const row of ['`SECP*` with `ECDH` (also `ECDH_RAW`)', '`MLKEM512`, `MLKEM768`, `MLKEM1024` | `ciphertext`', 'a key with the `HPKE` mode | `enc` only', '`{}` asks for a signature proof']) {
      expect(text, row).toContain(row);
    }
  });

  // verifies: REQ-API-019
  it('verifierEphPub, ciphertext and enc say "omit for none; an empty value is refused"', () => {
    for (const member of ['verifierEphPub', 'ciphertext', 'enc']) expect(memberDoc(attestation, 'AttestationPopArgs', member), member).toContain('Omit for none; an empty value is refused.');
  });
});
