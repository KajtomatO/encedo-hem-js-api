// Live: the device policy after a run — no EHEMTEST key remains, and every other
// key (the protected set: TLS material, paired authenticators, the owner's keys)
// is exactly the set the global setup listed at the start of this run
// (REQ-TEST-011: compared with an earlier listing of the same run, never with a
// list of one unit's keys). Runs last in the integration project
// (vitest.integration.config.ts); its listing goes to the run log (prefix `[policy]`).
import { expect, inject, it } from 'vitest';
import { describeDevice, deviceClient } from '../support/integration-env.js';
import { type ListedKey, isTestKey, keyListing } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[policy] ${label}: ${JSON.stringify(value)}\n`);
}

describeDevice('device policy after the run', () => {
  // verifies: REQ-TEST-006, REQ-TEST-011, REQ-TEST-009
  it('lists no EHEMTEST key, and every other key is the one listed at the start of the run', async () => {
    const all = await deviceClient().keys.listAll();
    const test = all.filter(isTestKey);
    const now = keyListing(all);
    const atStart = inject('ehemProtectedKeys');
    log('repository', { total: all.length, test: test.length, protected: now.map((key) => key.label) });
    expect(test).toHaveLength(0);
    if (atStart === '') {
      log('protected set', 'no listing from the start of the run (the sweep did not run); only the EHEMTEST check applies');
      return;
    }
    const before = JSON.parse(atStart) as ListedKey[];
    log('protected set at the start', before.map((key) => key.label));
    expect(now).toEqual(before);
  });
});
