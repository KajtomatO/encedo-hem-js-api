// The TSDoc of the HPKE calls in the emitted declarations: the three recipient
// forms and their tokens, the two causes of a 403, the authentication causes of
// a 406, the reply checks and "omit for none" on info and aad (OAS 7333-7589).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { docText, documentedMethods } from '../support/doc-check.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const crypto = join(root, 'dist/api/crypto.d.ts');
const hpke = join(root, 'dist/api/hpke.d.ts');
const flat = (text: string): string => text.replace(/\s+/g, ' ');

function docOf(method: string): string {
  expect(existsSync(crypto), 'run `npm run build` first').toBe(true);
  const found = documentedMethods(readFileSync(crypto, 'utf8')).find((m) => m.className === 'CryptoApi' && m.method === method);
  return flat(docText(found?.doc ?? ''));
}

/** The JSDoc of one interface member in the HPKE declarations, as one line. */
function memberDoc(interfaceName: string, member: string): string {
  const text = readFileSync(hpke, 'utf8');
  const body = new RegExp(`export interface ${interfaceName}(?: extends \\w+)? \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? '';
  const match = new RegExp(`(/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/)\\s*(?:readonly )?${member}\\??:`).exec(body);
  return flat(docText(match?.[1] ?? ''));
}

describe('HPKE documentation', () => {
  // verifies: REQ-OPS-023, REQ-AUTH-005, REQ-AUTH-030
  it('hpkeSeal states the recipient forms, their tokens, the 403 causes and the reply checks', () => {
    const doc = docOf('hpkeSeal');
    for (const text of [
      'a key pair must have been created or derived with mode `HPKE`',
      'A public key stored by `keys.import` needs no flag',
      'one token holds both scopes',
      'any valid token serves',
      'a token without the key scope (or of role `M`), or a key pair without the `HPKE` mode flag',
      'the message names both',
      '`mode` `base`',
      'the ciphertext the message length + 16',
      'Token scope: any valid token for `pubkey`, `keymgmt:use:<kid>` for `kid`, `keymgmt:use:<kid>` and `keymgmt:use:<ext_kid>` for `extKid`',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-OPS-024, REQ-API-009
  it('hpkeOpen lists the authentication causes of a 406 and the two causes of a 403', () => {
    const doc = docOf('hpkeOpen');
    for (const text of [
      '`HemOperationFailedError` (406) means the message did not authenticate',
      '`ct`, `info`, `aad`, `kdf`, `aead` or the key differ from the sealing side',
      'a DHKEM `enc` is not a valid or is a low-order point',
      'implicit rejection',
      'a token without the key scope (or of role `M`), or a private key without the `HPKE` mode flag',
      '`pubkey` and `kem` are seal parameters and are refused here',
      'never carries the plaintext',
      'Token scope: `keymgmt:use:<kid>` for `kid`, `keymgmt:use:<kid>` and `keymgmt:use:<ext_kid>` for `extKid`',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-API-019
  it('info and aad say "omit for none; an empty value is refused"', () => {
    for (const member of ['info', 'aad']) expect(memberDoc('HpkeContextParams', member), member).toContain('Omit for none; an empty value is refused.');
  });
});
