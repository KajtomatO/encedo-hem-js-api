// Live: the key-storage reclaim report (`system.defragCheck`, read-only,
// OAS 3946-4015) on EHEMTEST keys only. A key created and deleted again
// leaves a hole in the append-only key storage (OAS 524-529), which the
// report counts. The reclaim start restarts the device and is in the
// disposable class (tests/disposable/35-defrag.test.ts). The virtual HEM
// models the report (docs/FW-1.3.1-DIFFERENCES.md D-30), so only the counters
// a hole moves are asserted. Findings go to the run log (prefix `[defrag-check]`).
import { afterAll, expect, it } from 'vitest';
import type { DefragReport } from '../../src/index.js';
import { describeDevice, deviceClient } from '../support/integration-env.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[defrag-check] ${label}: ${JSON.stringify(value)}\n`);
}

const RESERVED_STATES: readonly string[] = ['idle', 'ours', 'erased', 'foreign'];

describeDevice('key-storage reclaim report on the device', () => {
  const client = deviceClient();
  const keys = new TestKeys(client);

  afterAll(async () => {
    await keys.cleanup();
  });

  // verifies: REQ-SYS-038
  it('parses, has no invalid records and a known RESERVED state, and counts a created key and then its hole', async () => {
    const before: DefragReport = await client.system.defragCheck();
    log('report', before);
    expect(before.invalid).toBe(0);
    expect(RESERVED_STATES).toContain(before.reserved);
    expect(typeof before.reclaimable).toBe('boolean');

    const kid = await keys.create({ type: 'AES256' });
    const withKey = await client.system.defragCheck();
    await client.keys.delete(kid);
    const after = await client.system.defragCheck();
    log('after one create and delete', { keys: [before.keys, withKey.keys, after.keys], deleted: [before.deleted, after.deleted], deletedSize: [before.deletedSize, after.deletedSize], used: [before.used, withKey.used, after.used] });
    expect(withKey.keys).toBe(before.keys + 1);
    expect(withKey.used).toBeGreaterThan(before.used);
    expect(after.keys).toBe(before.keys);
    expect(after.deleted).toBe(before.deleted + 1);
    expect(after.deletedSize).toBeGreaterThan(before.deletedSize);
    expect(after.invalid).toBe(0);
  }, 120_000);
});
