// The TSDoc of the post-quantum calls in the emitted declarations: the keys
// ML-KEM accepts and refuses, implicit rejection, the ML-DSA modes, the 30 s
// ML-DSA lock against the default timeout, imported public keys in verify, and
// the X-Wing token holding both key scopes (OAS 7006-7795).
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
  const body = new RegExp(`export interface ${interfaceName}(?: extends \\w+)? \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? '';
  const match = new RegExp(`(/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/)\\s*(?:readonly )?${member}\\??:`).exec(body);
  return flat(docText(match?.[1] ?? ''));
}

describe('post-quantum documentation', () => {
  // verifies: REQ-OPS-011
  it('mlkemEncaps states that imported public keys and HPKE-mode keys are accepted, and the 1.3.1 statuses', () => {
    const doc = docOf('mlkemEncaps');
    for (const text of ['a public key stored by `keys.import`', 'a key of mode `HPKE`', '`HemBadRequestError` (400)', '`HemNotFoundError` (404)', '`HemOperationFailedError` (406)', 'never carries the secret']) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-OPS-012
  it('mlkemDecaps states implicit rejection, the refused key kinds and the 400 for a valid length that is not the key\'s', () => {
    const doc = docOf('mlkemDecaps');
    for (const text of ['**Implicit rejection**', 'an unrelated pseudorandom secret', 'an imported public key, a key of another family and a key of mode `HPKE`', 'a valid length that is not the key\'s raises `HemBadRequestError` (400)', '0.2.1 returned the bare secret']) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-OPS-013
  it('mldsaSign states the modes, the 30 s lock, the timeout advice and the statuses', () => {
    const doc = docOf('mldsaSign');
    for (const text of ['{@link MLDSA_MODES}', 'HashML-DSA', 'external mu', 'waits up to 30 s', '`HemDeviceStateError` (409)', '`HemNotFoundError` (404)', 'equals the default request timeout', 'pass a longer `timeoutMs`', 'at least 65 s']) {
      expect(doc, text).toContain(text);
    }
    expect(memberDoc('MldsaSignParams', 'ctx')).toContain('Omit for none; an empty value is refused.');
    expect(memberDoc('MldsaSignParams', 'ctx')).toContain('Not allowed with `ML-DSA-mu`');
    expect(memberDoc('MldsaSignParams', 'mode')).toContain('sent only when given');
  });

  // verifies: REQ-OPS-014
  it('mldsaVerify states that imported public keys verify, the mode rules and the body-limit advice', () => {
    const doc = docOf('mldsaVerify');
    for (const text of ['a public key stored by `keys.import` included', '`mode`, `msg` and `ctx` follow', '`HashML-DSA-*` mode', '`ML-DSA-mu`', '7300-byte body limit', 'at least 65 s']) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-OPS-021, REQ-OPS-022, REQ-AUTH-005
  it('xwingEncaps and xwingDecaps state the two keys, one token for both scopes, the sizes and the refusals', () => {
    const encaps = docOf('xwingEncaps');
    for (const text of ['an `MLKEM768` key with a public part', 'a `CURVE25519` key with the `ECDH` flag', 'one token holding both scopes', 'Equal key ids are refused', '1120-byte ciphertext', '{@link XWING_PUBLIC_KEY_BYTES}', 'Token scope: `keymgmt:use:<kid>` and `keymgmt:use:<ext_kid>`']) {
      expect(encaps, text).toContain(text);
    }
    const decaps = docOf('xwingDecaps');
    for (const text of ['not exactly 1120 bytes', 'implicit rejection', 'low-order point raises `HemOperationFailedError` (406', 'keys of mode `HPKE` raise `HemBadRequestError` (400)', 'Token scope: `keymgmt:use:<kid>` and `keymgmt:use:<ext_kid>`']) {
      expect(decaps, text).toContain(text);
    }
  });
});
