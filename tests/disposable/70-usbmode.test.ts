// Disposable: the switch to the bootloader's USB mode on the run's own module,
// unattended (REQ-TEST-004). A device then leaves the network until it is
// restarted (OAS 3113-3117); the virtual HEM treats the call as a plain reboot
// (docs/FW-1.3.1-DIFFERENCES.md D-31), so the module answers again with a new
// boot and the next login goes through the clock recovery. What a device
// presents over USB stays a physical check (M4B). Findings go to the run log
// (prefix `[usbmode]`).
import { expect, it } from 'vitest';
import { HemDeviceError, HemUnreachableError } from '../../src/index.js';
import { DeviceRecorder } from '../support/device-watch.js';
import { describeDisposable, deviceClient, waitForStatus } from '../support/disposable-env.js';
import { onSimulator } from '../support/simulator.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[usbmode] ${label}: ${JSON.stringify(value)}\n`);
}

describeDisposable('USB mode on the run’s own module', () => {
  // verifies: REQ-SYS-026, REQ-API-013, REQ-AUTH-008, REQ-AUTH-009, REQ-TEST-004
  it('reports success, drops the tokens, and the module answers again with a new boot that clears fwUpgrade; the same client logs in once', async () => {
    const recorder = new DeviceRecorder();
    const client = deviceClient({ fetch: recorder.fetch, minIntervalMs: 0 });
    const probe = deviceClient({ passphrase: undefined, minIntervalMs: 0 });
    await client.keys.list();
    const before = await probe.system.status();
    const proofsAtStart = recorder.proofs;

    const started = Date.now();
    const result = await client.system.rebootIntoUsbMode();
    log('rebootIntoUsbMode', { ...result, uptimeBefore: before.uptime, fwUpgradeBefore: before.fwUpgrade });
    // Counted after the call: its own system:upgrade login is not the one after the restart.
    const proofsBefore = recorder.proofs;
    const checkinsBefore = recorder.checkins;
    log('logins of the call itself', { proofs: proofsBefore - proofsAtStart });

    if (!(await onSimulator())) {
      // A device leaves the network: nothing more can be checked unattended.
      const gone = await probe.system.status({ timeoutMs: 5_000 }).catch((e: unknown) => e);
      expect(gone instanceof HemUnreachableError || gone instanceof HemDeviceError).toBe(true);
      return;
    }
    // D-31: on the virtual HEM a new boot, at once.
    const after = await waitForStatus(probe, (s) => s.uptime < before.uptime || !s.clockSet, 120_000);
    log('status after the switch', { uptime: after.uptime, clockSet: after.clockSet, fwUpgrade: after.fwUpgrade, initialised: after.initialised, ms: Date.now() - started });
    expect(after.initialised).toBe(true);
    // fw_upgrade lasts until the next reboot (OAS 10109-10112); this was one.
    expect(after.fwUpgrade).toBe(false);

    await client.keys.list();
    log('login after the switch', { newProofs: recorder.proofs - proofsBefore, checkins: recorder.checkins - checkinsBefore, clockWasSet: after.clockSet });
    expect(recorder.proofs - proofsBefore).toBe(1);
    if (!after.clockSet) expect(recorder.checkins - checkinsBefore).toBe(1);
  });
});
