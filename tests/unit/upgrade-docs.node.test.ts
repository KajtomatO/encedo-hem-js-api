// The TSDoc of the upgrade family, reboot and shutdown states the firmware
// 1.3.1 facts their requirements name, in the emitted declarations
// (STEP-M4A-250): the upload limits, deadline and derived time limit
// (REQ-SYS-020, REQ-SYS-023), the check meanings (REQ-SYS-021, REQ-SYS-024),
// the install and activation refusals (REQ-SYS-022, REQ-SYS-025), USB mode
// without its 1.2.2 406 (REQ-SYS-026), and the reboot and shutdown facts
// (REQ-SYS-028, REQ-SYS-029).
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

const UPGRADE_CALLS = ['uploadFirmware', 'uploadDashboard', 'checkFirmware', 'checkDashboard', 'installFirmware', 'activateDashboard', 'rebootIntoUsbMode'];

describe('upgrade family, reboot and shutdown documentation (firmware 1.3.1)', () => {
  // verifies: REQ-SYS-020, REQ-SYS-023, REQ-SYS-021, REQ-SYS-024, REQ-SYS-022, REQ-SYS-025, REQ-SYS-026
  it('every upgrade call names system:config as the scope the device also accepts', () => {
    for (const method of UPGRADE_CALLS) expect(doc(method), method).toMatch(/Token scope: `system:upgrade` \(the device also accepts `system:config`, OAS \d+-\d+\)/);
  });

  // verifies: REQ-SYS-020, REQ-API-011, REQ-NET-004
  it('uploadFirmware: the EPA 400, the 409 meanings, the state reset, the body deadline and the derived time limit', () => {
    expectAll(doc('uploadFirmware'), [
      'an EPA answers every upload with 400',
      '@throws HemUnsupportedError (400)',
      '@throws HemDeviceStateError (409) while a firmware check runs, a software install is in progress or the disks are being formatted',
      'forgets a previously checked image, even when this upload then fails',
      '15 s plus 1 s per 32 KB',
      "the client's `timeoutMs` plus {@link uploadDeadlineMs} of the image size",
      'a `timeoutMs` in the options replaces it',
      '@throws HemDeviceError (500)',
    ]);
  });

  // verifies: REQ-SYS-023, REQ-API-011
  it('uploadDashboard: the size bounds, the EPA 400, the 409, the 500 during a running check, the deadline', () => {
    expectAll(doc('uploadDashboard'), [
      '1 byte to 16 MiB inclusive',
      'an EPA answers every upload with 400',
      '@throws HemDeviceStateError (409) while a software install is in progress or the disks are being formatted',
      '@throws HemDeviceError (500) while a running dashboard check holds the archive open',
      'about 9 minutes for 16 MiB',
    ]);
  });

  // verifies: REQ-SYS-021
  it('checkFirmware: the image checks with no downgrade, the sticky 406, the 409 and the 500 with retry', () => {
    expectAll(doc('checkFirmware'), [
      'publisher key of the running firmware',
      '**no downgrade**',
      'strict Intel HEX',
      'A failed check is repeated on every call until the next upload',
      '@throws HemDeviceStateError (409) while the disks are being formatted',
      '@throws HemDeviceError (500) when the device could not create the check task; the image stays and calling again retries',
    ]);
  });

  // verifies: REQ-SYS-024
  it('checkDashboard: the pinned publishers, a check without an upload ends as failed, the 409 and the 500', () => {
    const text = doc('checkDashboard');
    expectAll(text, [
      '**three pinned Encedo web-UI publisher keys**',
      'A check without an uploaded archive starts as well and ends as failed',
      'an earlier passed check left its unpacked dashboard in place',
      'discards a 200 or 406 that comes on its first request',
      'reported once',
      '@throws HemDeviceStateError (409) while the disks are being formatted',
      '@throws HemDeviceError (500)',
    ]);
    expect(text).not.toContain('unexpected state');
  });

  // verifies: REQ-SYS-022
  it('installFirmware: every refusal is 409 with its three causes, no 406, fwUpgrade afterwards', () => {
    const text = doc('installFirmware');
    expectAll(text, [
      '@throws HemDeviceStateError (409) for every refusal of firmware 1.3.1',
      'no successfully checked image',
      'a software install already in progress',
      'the disks being formatted',
      '`fwUpgrade: true` until the next reboot',
    ]);
    expect(text).not.toContain('406');
    expect(text).not.toContain('HemOperationFailedError');
  });

  // verifies: REQ-SYS-025
  it('activateDashboard: the three 409 causes, the 406 and the 500', () => {
    expectAll(doc('activateDashboard'), [
      '@throws HemOperationFailedError (406) when no verified dashboard is staged',
      'the disks are being formatted, a software install is in progress, or the dashboard check is still running',
      '@throws HemDeviceError (500) when renaming the new dashboard into place failed; the previous one is kept',
    ]);
  });

  // verifies: REQ-SYS-026, REQ-API-011
  it('rebootIntoUsbMode: the two 409 causes, no 406, every build', () => {
    const text = doc('rebootIntoUsbMode');
    expectAll(text, ['on every build', '@throws HemDeviceStateError (409) while a software install is in progress or the disks are being formatted']);
    expect(text).not.toContain('406');
    expect(text).not.toContain('mass-storage hardware');
  });

  // verifies: REQ-SYS-029
  it('reboot: tokens die with the restart, the 409 before the token, the three scopes, the reset counter', () => {
    expectAll(doc('reboot'), [
      'Every token the device issued becomes invalid',
      '@throws HemDeviceStateError (409) while a software install is in progress or the disks are being formatted; checked before the token',
      'the device also accepts `system:upgrade` and `system:shutdown`',
      "clears the bootloader's reset counter",
    ]);
  });

  // verifies: REQ-SYS-028
  it('shutdown: not powered off, a power cycle, a token always, the 409, the two scopes', () => {
    expectAll(doc('shutdown'), [
      'it is not powered off',
      'until it is power-cycled',
      'Always needs a token, also on a factory-fresh device',
      '@throws HemDeviceStateError (409) while a software install is in progress or the disks are being formatted',
      'the device also accepts `system:config`',
    ]);
  });
});
