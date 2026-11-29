// The TSDoc of the external-authenticator calls states the firmware 1.3.1
// rules in the emitted declarations: `ctx` limited in UTF-8 bytes and bound into
// the request (the app's reply must carry the same `ctx`, else 401), no limit of
// 8 pairings at `ext/validate` (only the first 8 receive approval requests), and
// the 1.3.1 status meanings of the five calls (OAS 1058-1538).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { docText, documentedMethods } from '../support/doc-check.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file: string): string => {
  const path = join(root, 'dist', file);
  expect(existsSync(path), 'run `npm run build` first').toBe(true);
  return readFileSync(path, 'utf8');
};

/** The TSDoc block of member `ctx` inside `export interface <name>`, whitespace folded. */
function memberDoc(text: string, name: string, member: string): string {
  const body = new RegExp(`export interface ${name}\\b[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? '';
  const match = new RegExp(`(/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/)\\s*${member}\\?:`).exec(body);
  return docText(match?.[1] ?? '').replace(/\s+/g, ' ');
}

function methodDoc(text: string, method: string): string {
  const found = documentedMethods(text).find((m) => m.className === 'AuthApi' && m.method === method);
  return docText(found?.doc ?? '').replace(/\s+/g, ' ');
}

describe('external-authenticator documentation', () => {
  // verifies: REQ-AUTH-014, REQ-API-020
  it.each([
    ['auth/approval.d.ts', 'ApprovalDetails'],
    ['api/auth-api.d.ts', 'ApprovalRequestParams'],
    ['client.d.ts', 'MobileApprovalOptions'],
  ])('%s %s: ctx states the byte limit and that the reply must carry the same ctx or the redeem fails with 401', (file, name) => {
    const doc = memberDoc(read(file), name, 'ctx');
    for (const text of ['1 to 64 bytes as UTF-8', 'not characters', 'same `ctx`', '401']) expect(doc, `${name}.ctx: ${text}`).toContain(text);
    expect(memberDoc(read(file), name, 'note')).toContain('1 to 128 bytes as UTF-8');
  });

  // verifies: REQ-AUTH-024
  it('pairingReply: no limit of 8 pairings; only the first 8 receive approval requests; the 1.3.1 statuses', () => {
    const doc = methodDoc(read('api/auth-api.d.ts'), 'pairingReply');
    expect(doc).not.toMatch(/Up to 8 apps|table is full|cannot be told apart/);
    for (const text of ['first 8 pairings', '`EXTAID`', '@throws HemDeviceStateError (409) when the app is already paired', '@throws HemOperationFailedError (406) when storing', '@throws HemBadRequestError (400)', '@throws HemDeviceError (500)']) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-AUTH-015, REQ-AUTH-023, REQ-AUTH-025, REQ-AUTH-014
  it.each([
    ['redeemApproval', ['@throws HemUnauthenticatedError (401)', 'its `ctx` differs', 'not consumed', '@throws HemOperationFailedError (406)', 'scope rules', '@throws HemDeviceStateError (409)']],
    ['requestApproval', ['@throws HemValidationError', 'UTF-8', '@throws HemBadRequestError (400)', 'low-order', '@throws HemDeviceStateError (409)', 'first 8 paired apps']],
    ['pairingRequest', ['@throws HemBadRequestError (400)', 'low-order', '@throws HemDeviceStateError (409)']],
    ['identityProof', ['@throws HemDeviceError (500)', 'low-order', '@throws HemDeviceStateError (409)']],
  ] as const)('%s states the 1.3.1 statuses', (method, texts) => {
    const doc = methodDoc(read('api/auth-api.d.ts'), method);
    for (const text of texts) expect(doc, `${method}: ${text}`).toContain(text);
  });
});
