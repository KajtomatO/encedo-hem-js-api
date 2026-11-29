// The TSDoc of the configuration-write administration calls and of attestation
// states the firmware 1.3.1 facts their requirements name, in the emitted
// declarations: TLS import (REQ-SYS-014), CSR (REQ-SYS-015), the wipe in both
// forms (REQ-SYS-016, REQ-SYS-035, REQ-API-012), attestation (REQ-SYS-018,
// REQ-API-011), the provisioning write (REQ-SYS-019), TLS recovery
// (REQ-SYS-032) and the EPA bootstrap (REQ-SYS-042).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { docText, documentedMethods } from '../support/doc-check.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const declarations = join(root, 'dist/api/system.d.ts');

/** The TSDoc of a SystemApi method as one line. */
function doc(method: string): string {
  expect(existsSync(declarations), 'run `npm run build` first').toBe(true);
  const found = documentedMethods(readFileSync(declarations, 'utf8')).find((m) => m.className === 'SystemApi' && m.method === method);
  expect(found, method).toBeDefined();
  return docText(found?.doc ?? '').replace(/\s+/g, ' ');
}

const expectAll = (text: string, parts: readonly string[]): void => {
  for (const part of parts) expect(text, part).toContain(part);
};

describe('administration and attestation documentation (firmware 1.3.1)', () => {
  // verifies: REQ-SYS-014
  it('importTls: bundle PPA only, certificate-only needs the stored key, whole-request rejection, reboot, the once-per-power-up bootstrap, the not-initialised refusals, wipe survival, check-in renewal', () => {
    expectAll(doc('importTls'), [
      '**PPA only**',
      'TLS private key it already holds as `DNS:<hostname>`',
      'answers 400 without such a key',
      'rejects the whole request',
      'served after a reboot',
      '**once per power-up**',
      '409',
      'survives a classic wipe',
      'certificate delivered by check-in (`newcrt`)',
      'OAS 2170-2189',
      'on a device that is not initialised it refuses the certificate-only form',
      '@throws HemDeviceStateError before sending for a certificate alone on a device that is not initialised.',
      '@throws HemUnsupportedError before sending when an EPA build that is not initialised is given the bundle',
    ]);
  });

  // verifies: REQ-SYS-015, REQ-API-004
  it('generateCsr: DER bytes not PEM, genuine, the cause of a missing CSR', () => {
    expectAll(doc('generateCsr'), ['DER bytes', 'not PEM', '`genuine`', 'no stored TLS key, or the CSR failed', 'OAS 10660-10665']);
  });

  // verifies: REQ-SYS-016, REQ-SYS-035, REQ-API-012
  it('wipe: the 1.3.1 facts, the 400, both forms with what the factory form removes, and no 406', () => {
    const text = doc('wipe');
    expectAll(text, [
      'wipes about 2 seconds later and reboots',
      'works in any fault state and over plain HTTP',
      'TLS boot files and the web UI stay',
      '**on a PPA, the internal disk is formatted**',
      'the web UI must be uploaded again',
      'no TLS boot file remains',
      'On an EPA it is the same as `classic`',
      'TLS material again',
      '@throws HemBadRequestError (400)',
      'chosen only by `mode`',
    ]);
    expect(text).not.toContain('406');
  });

  // verifies: REQ-SYS-018, REQ-API-011
  it('attestation: every build with the build table, the raw r || s genuine, the 409 cases, no mass-storage note', () => {
    const text = doc('attestation');
    expectAll(text, ['on every build', 'OAS 2573-2580', '| PPA, chip provisioned |', '| EPA, no certificate |', 'never', '**raw `r || s`**', 'install', 'self-test failure state', 'EPA without its attestation key', 'Token scope: any valid token.']);
    expect(text).not.toContain('mass-storage');
    // USB mode exists on both builds too (OAS 3091): no PPA-only note (REQ-API-011).
    expect(doc('rebootIntoUsbMode')).not.toContain('mass-storage hardware');
  });

  // verifies: REQ-SYS-019, REQ-API-011
  it('writeAttestationCertificate: PPA only, 409 for initialised, busy or fault, 406 and 400, both limits', () => {
    expectAll(doc('writeAttestationCertificate'), ['mass-storage hardware', '@throws HemDeviceStateError (409)', 'already initialised', '@throws HemOperationFailedError (406)', '@throws HemBadRequestError (400)', 'nonce-less token', 'MAX_ATTESTATION_CERTIFICATE_BYTES']);
  });

  // verifies: REQ-SYS-032
  it('recoverTls: when recovery is needed on 1.3.1, the raw r || s token, the once-per-power-up bootstrap, the EPA refusal', () => {
    expectAll(doc('recoverTls'), ['upgrade from 1.2.2', 'factory wipe', 'raw `r || s`', '**once per power-up**', 'refuses an EPA build', '`GET /api/system/version`']);
  });

  // verifies: REQ-SYS-042
  it('bootstrapEpa: EPA only, once per power-up, silent tls failures, PPA users pointed at importTls', () => {
    expectAll(doc('bootstrapEpa'), ['**EPA**', '**once per power-up**', '**not reported**', 'HTTPS simply does not start', 'For an EPA only', '{@link SystemApi.importTls}', 'refuses a device that reports mass storage', 'Token scope: none.']);
  });
});
