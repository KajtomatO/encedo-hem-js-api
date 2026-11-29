// The TSDoc of the logger and storage calls in the emitted declarations: the
// labelled proof and its replayable device nonce, the challenge and the local
// check, the 1.3.1 meaning of the listing statistics and how to page, format v2,
// the open-file 409 and the short body, the 1.3.1 storage statuses, the
// not-lasting unlock and the plain path (OAS 512-513, 7802-8336).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { docText, documentedMethods } from '../support/doc-check.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const flat = (text: string): string => text.replace(/\s+/g, ' ');

function declarations(file: string): string {
  const path = join(root, 'dist/api', file);
  expect(existsSync(path), 'run `npm run build` first').toBe(true);
  return readFileSync(path, 'utf8');
}

function docOf(file: string, className: string, method: string): string {
  const found = documentedMethods(declarations(file)).find((m) => m.className === className && m.method === method);
  expect(found, `${className}.${method}`).toBeDefined();
  return flat(docText(found?.doc ?? ''));
}

/** The JSDoc right above an exported declaration, as one line. */
function exportDoc(file: string, name: string): string {
  const match = new RegExp(`(/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/)\\s*export declare (?:const|function) ${name}\\b`).exec(declarations(file));
  return flat(docText(match?.[1] ?? ''));
}

describe('logger documentation', () => {
  // verifies: REQ-SYS-009
  it('logger.key states the 1.3.1 signed message, the replayable device nonce, the 409 and both builds', () => {
    const doc = docOf('logger.d.ts', 'LoggerApi', 'key');
    for (const text of ['`encedo-logger-key:v1:` followed by the nonce', '1.2.2 signed the raw nonce', 'OAS 512-513', 'can be replayed', 'LoggerApi.keyChallenge', 'HemDeviceStateError (409)', 'both builds (PPA and EPA', 'verifyLoggerKeyProof']) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-SYS-040
  it('logger.keyChallenge states the challenge-response purpose, the encoding, the echo check and the local check', () => {
    const doc = docOf('logger.d.ts', 'LoggerApi', 'keyChallenge');
    for (const text of ['challenge-response', '32 to 64 bytes', 'base64url without padding', 'echoes anything else raises `HemProtocolError`', 'verifyLoggerKeyProof', 'expected nonce', 'Token scope: `logger:get`', 'Introduced in M4.']) {
      expect(doc, text).toContain(text);
    }
  });

  // verifies: REQ-SYS-041
  it('verifyLoggerKeyProof states the message, the expected nonce, the lengths and the Ed25519 platform rule', () => {
    const doc = exportDoc('logger.d.ts', 'verifyLoggerKeyProof');
    for (const text of ['LOGGER_KEY_PROOF_LABEL', 'No device request', 'expectedNonce', 'not 32 bytes', 'not 64 bytes', 'Web Crypto Ed25519', 'HemUnsupportedError']) {
      expect(doc, text).toContain(text);
    }
    expect(exportDoc('logger.d.ts', 'LOGGER_KEY_PROOF_LABEL')).toContain('21 bytes, no terminator');
  });

  // verifies: REQ-SYS-010, REQ-API-011
  it('logger.list states the 1.3.1 meaning of total and current, how to page, the limit and the PPA build', () => {
    const doc = docOf('logger.d.ts', 'LoggerApi', 'list');
    for (const text of [
      '`total` counts the downloadable files only',
      'not `log.tmp` and not the file of the current session, whose id is `current`',
      '1.2.2 counted every directory entry',
      'page with `offset` until it reaches `total` or a page comes back empty',
      'caps it at 128',
      'returned in lower case',
      'mass-storage hardware (a PPA build)',
      '/list/{offset}/{limit}',
    ]) {
      expect(doc, text).toContain(text);
    }
    expect(doc).not.toContain('every entry in the log directory');
  });

  // verifies: REQ-SYS-011, REQ-API-011
  it('logger.download describes format v2 with the OAS lines, says verification is the caller\'s, the 409 and the short body', () => {
    const doc = docOf('logger.d.ts', 'LoggerApi', 'download');
    for (const text of [
      'Format v2 (firmware 1.3.1, OAS 442, 8239-8261)',
      '`<seq>|<ts>|<type>|<result>|<subject>|<data>|<sig>`',
      'per-file key',
      'UTC day change',
      'Verifying the file is the caller\'s job',
      '409, `HemDeviceStateError`',
      'firmware 1.2.2 answered 406',
      'shorter than the announced `Content-Length`',
      'mass-storage hardware (a PPA build)',
    ]) {
      expect(doc, text).toContain(text);
    }
  });
});

describe('storage documentation', () => {
  // verifies: REQ-SYS-030, REQ-API-011
  it('storage.lock states the 1.3.1 403 and 409 causes, the automatic lock and the PPA build, and no 1.2.2 defect', () => {
    const doc = docOf('storage.d.ts', 'StorageApi', 'lock');
    for (const text of ['HemForbiddenError (403)', 'master role', 'was 406 on firmware 1.2.2', 'HemDeviceStateError (409)', 'a self-test failure state does not block a lock', 'USB bus reset', 'mass-storage hardware (a PPA build']) {
      expect(doc, text).toContain(text);
    }
    expect(doc).not.toMatch(/HemOperationFailedError|uninitialised value/);
  });

  // verifies: REQ-SYS-031, REQ-API-011
  it('storage.unlock states the plain path, the 1.3.1 403 and 409 causes, that an unlock is not lasting, and no 1.2.2 defect', () => {
    const doc = docOf('storage.d.ts', 'StorageApi', 'unlock');
    for (const text of ['`plainPath`', '`GET /api/storage/unlock`', 'takes the mode from it', 'HemForbiddenError (403)', 'lacks the `:rw` scope', 'was 406 on firmware 1.2.2', 'HemDeviceStateError (409)', 'self-test failure state', 'An unlock is not lasting', 'unlock again after it', 'mass-storage hardware (a PPA build']) {
      expect(doc, text).toContain(text);
    }
    expect(doc).not.toMatch(/HemOperationFailedError|uninitialised value|is not called/);
  });
});
