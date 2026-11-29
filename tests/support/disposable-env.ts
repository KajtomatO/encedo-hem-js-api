// What a disposable-class test imports. Every file under tests/disposable/ opens
// with `describeDisposable`, which runs its block only when the disposable-module
// guard admits the target — opt-in `EHEM_TEST_DISPOSABLE=1`, a parsed loopback
// URL, loopback-only addresses (checked here, before the file sends anything),
// and a `-sim` firmware read by the project's global setup — and both
// passphrases of the run's module are set. Otherwise the block is skipped with
// the reason. The module is then the run's own, to wipe, reboot and shut down.
// implements: REQ-TEST-012 — the guarded describe.
// implements: REQ-TEST-004 — disruptive tests outside the attended class run only behind it.
import { describe, inject } from 'vitest';
import type { DeviceConfig, HemClient, ProvisionConfig, SystemStatus } from '../../src/index.js';
import { deviceEnv } from './device-env.js';
import { disposableRefusal } from './target-guard.js';

export { DEFAULT_PACE_MS, type DeviceEnv, deviceClient, deviceEnv, deviceFetch, requireDevice } from './device-env.js';
export { RequestRecorder, type SeenRequest, readDevicePolicy } from './policy.js';

/** Why the disposable tests of this file must not run, or `null`. */
async function skipReason(): Promise<string | null> {
  const guard = await disposableRefusal(process.env['EHEM_TEST_URL'], process.env['EHEM_TEST_DISPOSABLE']);
  if (guard !== null) return guard;
  const fromSetup = inject('ehemDisposableRefusal');
  if (fromSetup !== '') return fromSetup;
  if (inject('ehemFirmware') === '') return 'disposable guard (REQ-TEST-012): the global setup read no firmware version';
  if (deviceEnv?.passphrase === undefined) return 'EHEM_TEST_PASSPHRASE is not set';
  if (deviceEnv.masterPassphrase === undefined) return 'EHEM_TEST_MASTER_PASSPHRASE is not set';
  return null;
}

/** Why this file's disposable tests are skipped, or `null` when they run. */
export const disposableSkip: string | null = await skipReason();

const noted = Symbol.for('encedo-hem-js-api.disposable-tests-note');
const state = globalThis as { [noted]?: true };
if (disposableSkip !== null && !state[noted]) {
  state[noted] = true;
  process.stderr.write(`[disposable] skipped: ${disposableSkip}\n`);
}

/** `describe` for disposable tests: skipped with the guard's reason unless the target is the run's own module. */
export function describeDisposable(name: string, body: () => void): void {
  describe.skipIf(disposableSkip !== null)(disposableSkip === null ? name : `${name} (skipped: ${disposableSkip})`, body);
}

/** The master passphrase of the run's module; only inside a `describeDisposable` block. */
export function masterPassphrase(): string {
  const value = deviceEnv?.masterPassphrase;
  if (value === undefined) throw new Error('EHEM_TEST_MASTER_PASSPHRASE is not set; use describeDisposable so the test skips instead');
  return value;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Poll the public status (errors count as not yet) until `done` holds; the last status. */
export async function waitForStatus(client: HemClient, done: (status: SystemStatus) => boolean, limitMs: number): Promise<SystemStatus> {
  const started = Date.now();
  let last: unknown;
  while (Date.now() - started < limitMs) {
    try {
      const status = await client.system.status({ timeoutMs: 5_000 });
      if (done(status)) return status;
      last = status;
    } catch (error) {
      last = error;
    }
    await sleep(500);
  }
  throw new Error(`status condition not reached within ${limitMs / 1000} s (last: ${last instanceof Error ? last.message : JSON.stringify(last)})`);
}

/**
 * Wait for the disk format after a provisioning: every call but status and
 * version answers 409 until `format` is absent or `done` (OAS 157-166, 966-967).
 */
export async function waitForFormat(client: HemClient, limitMs: number): Promise<{ format: string; ms: number }> {
  const started = Date.now();
  const status = await waitForStatus(client, (s) => s.format === undefined || s.format === 'done', limitMs);
  return { format: status.format ?? 'absent', ms: Date.now() - started };
}

/**
 * The personalisation to provision the run's module with again after a wipe:
 * what the configuration read before the wipe reports, the policy included,
 * and the storage settings only where the module reports them (mass-storage
 * hardware; REQ-TEST-011: the build is read, not presumed).
 */
export function personalisationOf(config: DeviceConfig): ProvisionConfig {
  const personalisation: ProvisionConfig = {
    user: config.user,
    email: config.email,
    hostname: config.hostname,
    origin: config.origin,
    trustedTime: config.trustedTime,
    trustedBackend: config.trustedBackend,
    allowKeysearch: config.allowKeysearch,
    policy: config.policy as ProvisionConfig['policy'],
  };
  if (config.storageMode !== undefined && config.storageDisk0Size !== undefined) {
    personalisation.storage = { ip: config.ip, storageMode: config.storageMode as 81, storageDisk0Size: config.storageDisk0Size, dnsd: config.dnsd };
  }
  return personalisation;
}
