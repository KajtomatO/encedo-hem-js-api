// Disposable: the storage lock and the three unlock paths on the run's own
// module. On hardware these change what the USB host sees, so they never run
// against a physical unit unattended; the virtual HEM has no USB host and only
// keeps the mode in its state (https://github.com/encedo/hem-playground), which
// the public status reports. Every disk is locked again afterwards, pass or
// fail. Findings go to the run log (prefix `[storage]`).
import { afterAll, expect, it } from 'vitest';
import type { StorageAccess, StorageSlot } from '../../src/index.js';
import { describeDisposable, deviceClient } from '../support/disposable-env.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[storage] ${label}: ${JSON.stringify(value)}\n`);
}

const SLOTS: readonly StorageSlot[] = [0, 1];

describeDisposable('storage lock and unlock on the run’s own module', () => {
  const client = deviceClient();
  const probe = deviceClient({ passphrase: undefined });
  /** The mode part (`ro`, `rw`, `-`) of each disk's status entry `<sectors-1>:<mode>` (OAS 10094-10135). */
  const modes = async (): Promise<string[] | undefined> => (await probe.system.status()).storage?.map((entry) => entry.split(':')[1] ?? '?');

  afterAll(async () => {
    for (const slot of SLOTS) await client.storage.lock(slot).catch((error: unknown) => log(`cleanup lock ${slot} failed`, (error as Error).message));
    log('after cleanup', await modes());
  });

  // verifies: REQ-SYS-030, REQ-API-011
  it('locks slot 0 and slot 1; the status reports both hidden', async () => {
    log('before', await modes());
    for (const slot of SLOTS) await expect(client.storage.lock(slot)).resolves.toBeUndefined();
    const after = await modes();
    log('after lock 0 and 1', after);
    if (after !== undefined) expect(after).toEqual(['-', '-']);
  }, 60_000);

  // verifies: REQ-SYS-031, REQ-API-011
  it.each([
    [0, 'ro', false],
    [0, 'rw', false],
    [1, 'ro', false],
    [1, 'rw', false],
    [0, 'ro', true],
    [0, 'rw', true],
    [1, 'ro', true],
    [1, 'rw', true],
  ] as const)('unlocks slot %i %s (plain path: %s), then locks it again', async (slot: StorageSlot, access: StorageAccess, plainPath: boolean) => {
    await expect(client.storage.unlock(slot, access, { plainPath })).resolves.toBeUndefined();
    const unlocked = await modes();
    await expect(client.storage.lock(slot)).resolves.toBeUndefined();
    const locked = await modes();
    log(`unlock ${slot} ${access}${plainPath ? ' (plain path)' : ''}`, { unlocked, locked });
    if (unlocked !== undefined) expect(unlocked[slot]).toBe(access);
    if (locked !== undefined) expect(locked[slot]).toBe('-');
  }, 60_000);
});
