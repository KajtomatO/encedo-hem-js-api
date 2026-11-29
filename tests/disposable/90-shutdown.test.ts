// Disposable, last of the run: shut the run's own module down. Afterwards it
// answers nothing until it is restarted (on the virtual HEM: until the module is
// reset or the stack is torn down, docs/FW-1.3.1-DIFFERENCES.md D-04), so no test
// may follow this file (vitest.integration.config.ts orders the files by name).
// Findings go to the run log (prefix `[shutdown]`).
import { expect, it } from 'vitest';
import { HemDeviceError, HemUnreachableError } from '../../src/index.js';
import { describeDisposable, deviceClient } from '../support/disposable-env.js';
import { onSimulator } from '../support/simulator.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[shutdown] ${label}: ${JSON.stringify(value)}\n`);
}

describeDisposable('shutdown of the run’s own module (last)', () => {
  // verifies: REQ-SYS-028, REQ-TEST-004
  it('shuts down; the next status call finds no device', async () => {
    const result = await deviceClient().system.shutdown();
    log('shutdown', result);
    const probe = deviceClient({ passphrase: undefined, timeoutMs: 5_000, minIntervalMs: 0 });
    const after = await probe.system.status().catch((e: unknown) => e);
    log('status after the shutdown', after instanceof Error ? { name: after.name, message: after.message } : after);
    if (await onSimulator()) {
      // D-04: the simulator drops the module's connection and its proxy answers 502 instead of no reply.
      const proxied = after instanceof HemDeviceError && after.status === 502;
      expect(proxied || after instanceof HemUnreachableError, 'virtual HEM: no reply, or the proxy\'s 502 (docs/FW-1.3.1-DIFFERENCES.md D-04)').toBe(true);
    } else {
      expect(after).toBeInstanceOf(HemUnreachableError);
    }
  });
});
