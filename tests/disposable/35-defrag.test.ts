// Disposable: the key-storage reclaim on the run's own module. Test keys are
// created and deleted until the report says a reclaim would run, then
// `system.defragStart` requests it: the module answers 202 and restarts, the
// next login goes through the clock recovery (trusted_ts on, OAS 643-646),
// a key created before is still usable with the same key material, and the
// next check shows the holes gone; a second start has nothing to reclaim (200,
// no restart, the tokens stay). On the virtual HEM the restart is an instant
// new boot (docs/FW-1.3.1-DIFFERENCES.md D-04) and its report a model
// (D-30): holes are made until it says `reclaimable`. Findings go to the run
// log (prefix `[defrag]`).
import { afterAll, expect, it } from 'vitest';
import type { DefragReport } from '../../src/index.js';
import { DeviceRecorder } from '../support/device-watch.js';
import { describeDisposable, deviceClient, waitForStatus } from '../support/disposable-env.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[defrag] ${label}: ${JSON.stringify(value)}\n`);
}

const MSG = new TextEncoder().encode('kept across the reclaim');
/** At most this many create-and-delete rounds to make the storage reclaimable. */
const MAX_HOLES = 120;

const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i]);

describeDisposable('a key-storage reclaim on the run’s own module', () => {
  const recorder = new DeviceRecorder();
  const client = deviceClient({ fetch: recorder.fetch, minIntervalMs: 0 });
  const probe = deviceClient({ passphrase: undefined, minIntervalMs: 0 });
  const keys = new TestKeys(client);

  afterAll(async () => {
    await keys.cleanup();
  });

  // verifies: REQ-SYS-039, REQ-API-013, REQ-TEST-004, REQ-SYS-038
  it('after keys were created and deleted the start reports started, the module comes back, a key from before still works, and the holes are gone; a second start has nothing to reclaim', async () => {
    const kept = await keys.create({ type: 'SHA2-256' });
    const macBefore = await client.crypto.hmac({ kid: kept, msg: MSG });

    let report: DefragReport = await client.system.defragCheck();
    log('report at the start', report);
    let holes = 0;
    while (!report.reclaimable && holes < MAX_HOLES) {
      const kid = await client.keys.create({ type: 'AES256', label: keys.label() });
      await client.keys.delete(kid);
      holes += 1;
      if (holes % 10 === 0) report = await client.system.defragCheck();
    }
    report = await client.system.defragCheck();
    log('report before the start', { ...report, holesMade: holes });
    expect(report.reclaimable).toBe(true);
    expect(report.invalid).toBe(0);

    const uptimeBefore = (await probe.system.status()).uptime;
    const proofsBefore = recorder.proofs;
    const started = Date.now();
    const result = await client.system.defragStart();
    log('defragStart', { started: result.started, acknowledged: result.acknowledged, report: result.report });
    expect(result.started).toBe(true);
    if (result.acknowledged && result.report !== undefined) expect(result.report.reclaimable).toBe(true);

    const after = await waitForStatus(probe, (s) => s.uptime < uptimeBefore || !s.clockSet, 120_000);
    log('status after the restart', { uptime: after.uptime, clockSet: after.clockSet, initialised: after.initialised, keyStorageLocked: after.keyStorageLocked, ms: Date.now() - started });
    expect(after.initialised).toBe(true);
    expect(after.keyStorageLocked).toBe(false);

    // The same client: its tokens were dropped, so the next call logs in, recovering the clock when it is unset.
    const checkinsBefore = recorder.checkins;
    const macAfter = await client.crypto.hmac({ kid: kept, msg: MSG });
    log('login after the restart', { newProofs: recorder.proofs - proofsBefore, checkins: recorder.checkins - checkinsBefore, clockWasSet: after.clockSet });
    expect(recorder.proofs - proofsBefore).toBeGreaterThanOrEqual(1);
    if (!after.clockSet) expect(recorder.checkins - checkinsBefore).toBe(1);
    expect(same(macAfter, macBefore)).toBe(true);
    expect((await client.keys.get(kept)).label).toMatch(/^EHEMTEST-/);

    const reclaimed = await client.system.defragCheck();
    log('report after the reclaim', reclaimed);
    expect(reclaimed.deleted).toBeLessThan(report.deleted);
    expect(reclaimed.keys).toBe(report.keys);
    expect(reclaimed.invalid).toBe(0);
    expect(reclaimed.reclaimable).toBe(false);

    // Nothing to reclaim now: 200, no restart, and the tokens stay cached.
    const proofsBeforeSecond = recorder.proofs;
    const uptimeBeforeSecond = (await probe.system.status()).uptime;
    const second = await client.system.defragStart();
    log('second defragStart', second);
    expect(second.started).toBe(false);
    expect(second.acknowledged).toBe(true);
    expect(second.report?.reclaimable).toBe(false);
    await client.system.defragCheck();
    expect(recorder.proofs).toBe(proofsBeforeSecond);
    expect((await probe.system.status()).uptime).toBeGreaterThanOrEqual(uptimeBeforeSecond);
  });
});
