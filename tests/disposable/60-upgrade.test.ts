// Disposable: the upgrade flow on the run's own module, unattended (REQ-TEST-004,
// user decision 2026-11-29). Firmware: upload → check (polled) → install, the
// module restarts and a login afterwards goes through the clock recovery;
// dashboard: upload → check → activation. The images are generated here: the
// virtual HEM checks no signature and installs nothing, so these tests show the
// API flow, never an actual upgrade (docs/FW-1.3.1-DIFFERENCES.md D-31). On the
// physical unit an install needs a signed image and stays attended (M4B).
// Findings go to the run log (prefix `[upgrade]`).
import { expect, it } from 'vitest';
import { HemDeviceStateError, HemOperationFailedError, HemTimeoutError, HemUnsupportedError, MAX_FIRMWARE_BYTES } from '../../src/index.js';
import { DeviceRecorder, describeError } from '../support/device-watch.js';
import { describeDisposable, deviceClient, waitForStatus } from '../support/disposable-env.js';
import { onSimulator } from '../support/simulator.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[upgrade] ${label}: ${JSON.stringify(value)}\n`);
}

const failure = (promise: Promise<unknown>): Promise<unknown> => promise.then(() => undefined, (e: unknown) => e);

/** Random bytes, never 0xFF in the first byte (an erased-flash image, which the virtual HEM refuses). */
function testImage(length: number): Uint8Array {
  const image = new Uint8Array(length);
  for (let at = 0; at < length; at += 65_536) crypto.getRandomValues(image.subarray(at, Math.min(at + 65_536, length)));
  image[0] = 0x5a;
  return image;
}

/** One ustar header block for a regular file of `size` bytes. */
function tarHeader(name: string, size: number): Uint8Array {
  const block = new Uint8Array(512);
  const put = (text: string, at: number): void => block.set(new TextEncoder().encode(text), at);
  put(name, 0);
  put('0000644\0', 100);
  put('0000000\0', 108);
  put('0000000\0', 116);
  put(`${size.toString(8).padStart(11, '0')}\0`, 124);
  put('00000000000\0', 136);
  put('        ', 148);
  block[156] = 0x30;
  put('ustar\0', 257);
  put('00', 263);
  const sum = block.reduce((a, b) => a + b, 0);
  put(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  return block;
}

/**
 * A well-formed tar with one file and a manifest, followed by a 96-byte trailer
 * (public key ‖ signature) of a key that is none of the three pinned web-UI
 * publishers (OAS 3285-3291): every 1.3.1 device refuses it.
 */
async function unsignedArchive(): Promise<Uint8Array> {
  const file = new TextEncoder().encode('<!doctype html><title>EHEMTEST</title>\n');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', file));
  const hex = [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
  const manifest = new TextEncoder().encode(`${hex}  ./index.html\n`);
  const pad = (bytes: Uint8Array): Uint8Array => {
    const out = new Uint8Array(Math.ceil(bytes.length / 512) * 512);
    out.set(bytes);
    return out;
  };
  const parts = [tarHeader('./index.html', file.length), pad(file), tarHeader('./manifest', manifest.length), pad(manifest), new Uint8Array(1024)];
  const trailer = new Uint8Array(96);
  crypto.getRandomValues(trailer);
  parts.push(trailer);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

describeDisposable('the upgrade flow on the run’s own module', () => {
  // verifies: REQ-SYS-020, REQ-SYS-021, REQ-SYS-022, REQ-API-011, REQ-API-013, REQ-AUTH-008, REQ-AUTH-009, REQ-TEST-004
  it('firmware: install without a checked image is 409; a refused image checks as failed (sticky); the largest accepted image checks as verified, installs, the module restarts reporting fwUpgrade, and the next call logs in again', async () => {
    const recorder = new DeviceRecorder();
    const client = deviceClient({ fetch: recorder.fetch, minIntervalMs: 0 });
    const probe = deviceClient({ passphrase: undefined, minIntervalMs: 0 });

    const nothingStaged = await failure(client.system.checkFirmware({ intervalMs: 200 }));
    log('check with nothing uploaded', describeError(nothingStaged));
    expect(nothingStaged).toBeInstanceOf(HemUnsupportedError);
    const noImage = await failure(client.system.installFirmware());
    log('install without a checked image', describeError(noImage));
    expect(noImage).toBeInstanceOf(HemDeviceStateError);

    // An image the module refuses (an erased first byte on the virtual HEM, D-31): 406, repeated until the next upload.
    const refused = testImage(4_096);
    refused[0] = 0xff;
    await client.system.uploadFirmware(refused);
    const failed = await client.system.checkFirmware({ intervalMs: 200 });
    const failedAgain = await client.system.checkFirmware({ intervalMs: 200 });
    log('check of a refused image', { first: failed, second: failedAgain });
    expect(failed).toEqual({ verified: false });
    expect(failedAgain).toEqual({ verified: false });
    expect(await failure(client.system.installFirmware())).toBeInstanceOf(HemDeviceStateError);

    // The largest image the device takes (3 145 727 bytes, OAS 3541-3552), with the size-derived time limit.
    const image = testImage(MAX_FIRMWARE_BYTES);
    const uploadStarted = Date.now();
    await client.system.uploadFirmware(image);
    log('upload of the largest image', { bytes: image.length, ms: Date.now() - uploadStarted });
    const checkStarted = Date.now();
    const verified = await client.system.checkFirmware({ intervalMs: 200 });
    log('check of the uploaded image', { ...verified, ms: Date.now() - checkStarted });
    expect(verified).toEqual({ verified: true });

    const before = await probe.system.status();
    const proofsBefore = recorder.proofs;
    const checkinsBefore = recorder.checkins;
    const started = Date.now();
    const result = await client.system.installFirmware();
    log('install', result);
    const after = await waitForStatus(probe, (s) => s.uptime < before.uptime || !s.clockSet || s.fwUpgrade, 120_000);
    log('status after the install', { uptime: after.uptime, clockSet: after.clockSet, fwUpgrade: after.fwUpgrade, initialised: after.initialised, ms: Date.now() - started });
    expect(after.initialised).toBe(true);
    expect(after.fwUpgrade).toBe(true);

    // The install dropped every token; the same client logs in again, recovering the clock when it is unset.
    await client.keys.list();
    log('login after the install', { newProofs: recorder.proofs - proofsBefore, checkins: recorder.checkins - checkinsBefore, clockWasSet: after.clockSet });
    expect(recorder.proofs - proofsBefore).toBe(1);
    if (!after.clockSet) expect(recorder.checkins - checkinsBefore).toBe(1);
    // The installed image is used up: nothing is staged any more.
    expect(await failure(client.system.installFirmware())).toBeInstanceOf(HemDeviceStateError);
  });

  // verifies: REQ-SYS-023, REQ-SYS-024, REQ-SYS-025, REQ-API-011, REQ-TEST-004
  it('dashboard: a check without an upload ends as failed (or never ends on the virtual HEM, D-31), activation without a verified dashboard is 406; an archive of no pinned publisher uploads, checks as failed, and its activation is 406', async () => {
    const client = deviceClient({ minIntervalMs: 0 });

    const withoutUpload = await client.system.checkDashboard({ intervalMs: 200, totalTimeoutMs: 3_000 }).catch((e: unknown) => e);
    log('dashboard check without an upload', withoutUpload instanceof Error ? describeError(withoutUpload) : withoutUpload);
    if (await onSimulator()) {
      // D-31: the virtual HEM answers 201 on every call while nothing was uploaded; the reference ends the check as failed.
      expect(withoutUpload instanceof HemTimeoutError || (withoutUpload as { verified?: boolean }).verified === false).toBe(true);
    } else {
      expect(withoutUpload).toEqual({ verified: false });
    }
    const noDashboard = await failure(client.system.activateDashboard());
    log('activation without a verified dashboard', describeError(noDashboard));
    expect(noDashboard).toBeInstanceOf(HemOperationFailedError);

    const archive = await unsignedArchive();
    await client.system.uploadDashboard(archive);
    const checked = await client.system.checkDashboard({ intervalMs: 200 });
    log('check of an archive of no pinned publisher', { bytes: archive.length, ...checked });
    expect(checked).toEqual({ verified: false });
    // A second check of the same archive: a first-request result is a leftover and discarded, and the check still ends as failed.
    const again = await client.system.checkDashboard({ intervalMs: 200 });
    log('second check of the same archive', again);
    expect(again).toEqual({ verified: false });

    const activation = await failure(client.system.activateDashboard());
    log('activation after the failed check', describeError(activation));
    expect(activation).toBeInstanceOf(HemOperationFailedError);
  });
});
