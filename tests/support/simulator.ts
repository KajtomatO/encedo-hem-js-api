// Live tests that cannot pass on the virtual HEM for a reason recorded in
// docs/FW-1.3.1-DIFFERENCES.md are skipped there — and only there — naming the
// row: the library follows the reference, never the simulator. The simulator is
// recognised by the `-sim` suffix of the reported firmware (hem-playground).
// tests/unit/differences-log.node.test.ts cross-checks every call below with the
// rows of the log.
// implements: REQ-TEST-016 — a simulator-only skip names its row of the difference log.
import { type TestContext, inject } from 'vitest';
import { deviceClient } from './device-env.js';
import { isSimFirmware } from './target-guard.js';

let firmware: Promise<string> | undefined;

/** The target's `fwv`: from the global setup's gate read, or one version read of its own. */
export function targetFirmware(): Promise<string> {
  if (firmware === undefined) {
    const fromSetup = inject('ehemFirmware');
    firmware = fromSetup !== '' ? Promise.resolve(fromSetup) : deviceClient({ passphrase: undefined }).system.version().then((v) => v.fwv);
  }
  return firmware;
}

/** Whether the target is the virtual HEM. */
export async function onSimulator(): Promise<boolean> {
  return isSimFirmware(await targetFirmware());
}

/**
 * Skip the running test on the virtual HEM only, naming the difference-log row
 * (`D-<nn>`) that explains why; on any other target the test runs.
 */
export async function skipOnSimulator(context: TestContext, row: string, why: string): Promise<void> {
  if (!/^D-\d{2}$/.test(row)) throw new Error(`skipOnSimulator needs a row id D-<nn> of docs/FW-1.3.1-DIFFERENCES.md, not ${row}`);
  if (await onSimulator()) context.skip(`virtual HEM: ${why} (docs/FW-1.3.1-DIFFERENCES.md ${row})`);
}
