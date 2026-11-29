// Runs once per device project (integration, attended, disposable) before any
// test file. Does nothing without a configured device. Otherwise, in this order
// and before any other device request:
//
//   1. the hosted-module refusal (REQ-TEST-008) — fails the run, never a skip;
//   2. disposable project only: the disposable-module guard (REQ-TEST-012) —
//      opt-in, parsed loopback URL, loopback-only addresses; a refusal sends
//      nothing and makes every disposable test skip with the reason;
//   3. the firmware gate (REQ-TEST-010): one unauthenticated version read on a
//      client without clock recovery or check-in relay; not 1.3.x, or a failed
//      read, fails the run; `EHEM_TEST_ANY_FIRMWARE=1` skips the read (not in
//      the disposable project, whose guard needs the `-sim` suffix);
//   4. the sweep of leftover EHEMTEST keys (REQ-TEST-006).
//
// implements: REQ-TEST-006 — the start-of-run sweep.
// implements: REQ-TEST-008 — the hosted refusal comes first, in every device project.
// implements: REQ-TEST-010 — the firmware gate, before the sweep.
// implements: REQ-TEST-012 — the disposable project's guard, before its first request.
import type { TestProject } from 'vitest/node';
import { HemClient, HemDeviceStateError, type HemClientOptions } from '../../src/index.js';
import { type DeviceEnv, customTrust, deviceFetch, readDeviceEnv } from './device-env.js';
import { type LookupAll, disposableRefusal, firmwareRefusal, hostedRefusal, isSimFirmware, systemLookup } from './target-guard.js';
import { keyListing, sweepTestKeys } from './test-keys.js';

declare module 'vitest' {
  export interface ProvidedContext {
    /** The `fwv` the gate read, or `''` when it read none (gate off). */
    ehemFirmware: string;
    /** Why the disposable project must not touch the target, or `''` when its guard admitted it. */
    ehemDisposableRefusal: string;
    /** The non-test keys the sweep listed (JSON of `ListedKey[]`), or `''` when it did not run. */
    ehemProtectedKeys: string;
  }
}

/** The message of a sweep that finds a module nobody has initialised. */
export const NOT_INITIALISED = 'module not initialised — run scripts/playground-init.mjs (or npm run live:local), which checks in and provisions it';

/** What the setup needs from its surroundings; the defaults are the real ones. */
export interface GlobalSetupContext {
  readonly env: Readonly<Record<string, string | undefined>>;
  /** The Vitest project being set up: `integration`, `attended` or `disposable`. */
  readonly project: string;
  /** The device transport; default: the environment's trust (`deviceFetch`) or the library's default. */
  readonly fetch?: HemClientOptions['fetch'];
  readonly lookup?: LookupAll;
  readonly stderr?: (line: string) => void;
  readonly provide?: (key: 'ehemFirmware' | 'ehemDisposableRefusal' | 'ehemProtectedKeys', value: string) => void;
}

/** A client for the target with the environment's trust, or the injected transport. */
function targetClient(env: DeviceEnv, fetch: HemClientOptions['fetch'], extra: Partial<HemClientOptions> = {}): HemClient {
  const options: HemClientOptions = { url: env.url, minIntervalMs: env.paceMs };
  if (fetch !== undefined) options.fetch = fetch;
  else if (customTrust(env)) options.fetch = deviceFetch(env);
  return new HemClient({ ...options, ...extra });
}

/** The global setup, with its surroundings passed in (unit-tested in tests/unit/live-guards.node.test.ts). */
export async function runGlobalSetup(context: GlobalSetupContext): Promise<void> {
  const stderr = context.stderr ?? ((line: string) => process.stderr.write(`${line}\n`));
  const provide = context.provide ?? (() => undefined);
  const env = readDeviceEnv(context.env);
  provide('ehemFirmware', '');
  provide('ehemDisposableRefusal', '');
  provide('ehemProtectedKeys', '');
  if (env === undefined) return;

  // 1. Never a hosted module, whatever else is set.
  const hosted = hostedRefusal(env.url);
  if (hosted !== null) throw new Error(hosted);

  // 2. The disposable project touches only a loopback module the run created.
  const disposable = context.project === 'disposable';
  if (disposable) {
    const refusal = await disposableRefusal(env.url, context.env['EHEM_TEST_DISPOSABLE'], context.lookup ?? systemLookup);
    if (refusal !== null) {
      stderr(`[disposable] every disposable test is skipped: ${refusal}`);
      provide('ehemDisposableRefusal', refusal);
      return;
    }
  }

  // 3. The firmware gate: one unauthenticated version read, no recovery that could turn a failure into a check-in.
  if (env.anyFirmware && !disposable) {
    stderr('[gate] EHEM_TEST_ANY_FIRMWARE=1: the firmware gate is off — no version read; the suites run against any firmware');
  } else {
    const probe = targetClient(env, context.fetch, { passphrase: undefined, clockRecovery: false, checkinRelay: null });
    const version = await probe.system.version();
    stderr(`[gate] target fwv ${JSON.stringify(version.fwv)}${env.anyFirmware ? ' (gate off: EHEM_TEST_ANY_FIRMWARE=1)' : ''}`);
    provide('ehemFirmware', version.fwv);
    if (!env.anyFirmware) {
      const refusal = firmwareRefusal(version.fwv);
      if (refusal !== null) throw new Error(refusal);
    }
    if (disposable && !isSimFirmware(version.fwv)) {
      const refusal = `disposable guard (REQ-TEST-012): the target reports fwv ${JSON.stringify(version.fwv)}, not a virtual HEM (-sim) — a physical device forwarded to a loopback port?`;
      stderr(`[disposable] every disposable test is skipped: ${refusal}`);
      provide('ehemDisposableRefusal', refusal);
      return;
    }
  }

  // 4. The sweep.
  if (env.passphrase === undefined) {
    stderr('[sweep] EHEM_TEST_PASSPHRASE is not set: leftover EHEMTEST keys are not swept');
    return;
  }
  const client = targetClient(env, context.fetch, { passphrase: env.passphrase });
  // Public call, no token: says whether the login below will have to repair the clock first.
  const status = await client.system.status();
  if (!status.initialised) throw new Error(`[sweep] ${NOT_INITIALISED}`);
  stderr(`[sweep] device up ${status.uptime} s, clock ${status.clockSet ? 'set' : 'NOT set (the login will run one check-in)'}`);
  let swept: string[];
  try {
    // The protected set at the start of the run, for the device-policy check at its end (REQ-TEST-011).
    const listing = keyListing(await client.keys.listAll());
    provide('ehemProtectedKeys', JSON.stringify(listing));
    stderr(`[sweep] ${listing.length} key(s) other than EHEMTEST keys on the device: ${listing.map((key) => key.label).join(', ') || '(none)'}`);
    swept = await sweepTestKeys(client);
  } catch (error) {
    if (error instanceof HemDeviceStateError) throw new Error(`[sweep] ${NOT_INITIALISED} (${error.message})`, { cause: error });
    throw error;
  }
  stderr(swept.length === 0 ? '[sweep] no leftover EHEMTEST keys on the device' : `[sweep] deleted ${swept.length} leftover EHEMTEST key(s): ${swept.join(', ')}`);
}

/** Vitest's entry point: once per project. */
export async function setup(project: TestProject): Promise<void> {
  await runGlobalSetup({
    env: process.env,
    project: project.name,
    provide: (key, value) => project.provide(key, value),
  });
}
