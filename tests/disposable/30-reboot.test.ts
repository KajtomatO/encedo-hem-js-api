// Disposable: an API reboot of the run's own module, then a login through the
// library's clock recovery. The module is provisioned with trusted_ts on, so a
// boot with its clock unset answers the login challenge with 403 until a
// check-in (OAS 643-646); the session runs that one check-in and logs in again
// (REQ-AUTH-009). On the virtual HEM the reboot is an instant new boot, not a
// power cycle (docs/FW-1.3.1-DIFFERENCES.md D-04). Findings go to the run log
// (prefix `[reboot]`).
import { expect, it } from 'vitest';
import { ANY_TOKEN, type OperationSpec, invoke } from '../../src/api/core.js';
import { contextOf } from '../../src/client.js';
import { DeviceRecorder } from '../support/device-watch.js';
import { describeDisposable, deviceClient, waitForStatus } from '../support/disposable-env.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[reboot] ${label}: ${JSON.stringify(value)}\n`);
}

describeDisposable('an API reboot of the run’s own module', () => {
  // verifies: REQ-SYS-029, REQ-AUTH-009, REQ-AUTH-008, REQ-AUTH-030
  it('reboots, comes back, and a login afterwards recovers the clock through one check-in; a client with a token from before needs exactly one new login, also for an any-token call with two dead tokens cached', async () => {
    const probe = deviceClient({ passphrase: undefined, minIntervalMs: 0 });
    // A client whose token dies with the reboot: its next call meets the 401 and logs in once (REQ-AUTH-008).
    const earlier = new DeviceRecorder();
    const sameClient = deviceClient({ fetch: earlier.fetch });
    await sameClient.keys.list();
    const proofsBefore = earlier.proofs;
    // A client holding two tokens from before the reboot: an any-token call must not retry with the other dead one.
    const anyRecorder = new DeviceRecorder();
    const anyClient = deviceClient({ fetch: anyRecorder.fetch });
    await anyClient.auth.login('keymgmt:list');
    await anyClient.auth.login('keymgmt:search');
    const anyProofsBefore = anyRecorder.proofs;
    const before = await probe.system.status();
    const started = Date.now();
    const result = await deviceClient().system.reboot();
    log('reboot', { ...result, uptimeBefore: before.uptime });
    const after = await waitForStatus(probe, (s) => s.uptime < before.uptime || !s.clockSet, 120_000);
    log('status after the reboot', { uptime: after.uptime, clockSet: after.clockSet, initialised: after.initialised, ms: Date.now() - started });
    expect(after.initialised).toBe(true);

    const recorder = new DeviceRecorder();
    const client = deviceClient({ fetch: recorder.fetch });
    const keys = await client.keys.listAll();
    log('login after the reboot', { listed: keys.length, proofs: recorder.proofs, checkins: recorder.checkins, clockWasSet: after.clockSet });
    if (!after.clockSet) expect(recorder.checkins).toBe(1);
    expect((await probe.system.status()).clockSet).toBe(true);

    await sameClient.keys.list();
    log('the client from before the reboot', { newProofs: earlier.proofs - proofsBefore, checkins: earlier.checkins });
    expect(earlier.proofs - proofsBefore).toBe(1);
    expect(earlier.checkins).toBe(0);

    // A test-only binding of GET /api/crypto/random/16, an operation that takes any valid token (OAS 252-257).
    const random: OperationSpec = { name: 'test.random', group: 'crypto', method: 'GET', path: '/api/crypto/random/16', scope: ANY_TOKEN, tlsOnly: true, required: ['rnd'] };
    const reply = await invoke(contextOf(anyClient), random, {});
    log('any-token call with two tokens from before the reboot', { newProofs: anyRecorder.proofs - anyProofsBefore, checkins: anyRecorder.checkins });
    expect(typeof reply['rnd']).toBe('string');
    expect(anyRecorder.proofs - anyProofsBefore).toBe(1);
    expect(anyRecorder.checkins).toBe(0);
  });
});
