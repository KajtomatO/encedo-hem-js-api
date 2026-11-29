// How device tests find the device. The environment is read here, by the test
// harness only; the library reads none of it (ARCHITECTURE.md D12). The variable
// names follow https://github.com/KajtomatO/encedo-hem-c-api. From M4 the
// unattended target is a local virtual HEM that scripts/live-local.sh starts
// and configures itself (tests/README.md); never source a hem.env for it.
//
//   EHEM_TEST_URL          device URL; unset → every device test is skipped
//   EHEM_TEST_PASSPHRASE   user passphrase for authenticated operations
//   EHEM_TEST_INSECURE=1   accept the device certificate without verification
//   EHEM_TEST_CACERT=FILE  verify the device certificate against this CA file only
//   EHEM_TEST_PACE_MS      minimum interval between device requests; default 150
//   EHEM_ALLOW_DISRUPTIVE=1  additionally required by attended tests (attended-env.ts)
//   EHEM_TEST_DISPOSABLE=1   the module is the run's own, to wipe: required (exactly
//                          "1") by the disposable project and the init helper (REQ-TEST-012)
//   EHEM_TEST_MASTER_PASSPHRASE  master passphrase of that module (disposable tests only)
//   EHEM_TEST_ANY_FIRMWARE=1 turns the 1.3.x firmware gate off (exactly "1"; REQ-TEST-010)
//   EHEM_TEST_HOSTNAME     the host name the device is expected to report (optional;
//                          unset → only a non-empty name is asserted, REQ-TEST-011)
//
// This module imports nothing from vitest, so the global setup can use it too.
// implements: REQ-TEST-003 — the device is configured through the environment, or not at all.
// implements: REQ-TEST-007 — the run's own module is configured only through these variables;
//   custom TLS trust goes through createNodeFetch({ ca }), as README "Trusting the device's TLS
//   certificate" shows (EHEM_TEST_CACERT is the module's Caddy root).
// implements: REQ-TEST-011 — the expected host name comes only from EHEM_TEST_HOSTNAME.
import { readFileSync } from 'node:fs';
import { HemClient, type HemClientOptions, type NodeFetchOptions, createNodeFetch } from '../../src/index.js';
import type { FetchFunction } from '../../src/transport/transport.js';

/** The default minimum interval between device requests (the C client's suite uses the same). */
export const DEFAULT_PACE_MS = 150;

/** What the environment says about the device. */
export interface DeviceEnv {
  readonly url: string;
  readonly passphrase: string | undefined;
  readonly insecure: boolean;
  readonly caCert: string | undefined;
  readonly paceMs: number;
  readonly allowDisruptive: boolean;
  /** `EHEM_TEST_DISPOSABLE` is exactly `1`; the target guard checks the rest (REQ-TEST-012). */
  readonly disposable: boolean;
  /** The master passphrase of the run's own module (disposable tests only). */
  readonly masterPassphrase: string | undefined;
  /** `EHEM_TEST_ANY_FIRMWARE` is exactly `1`: the firmware gate is off (REQ-TEST-010). */
  readonly anyFirmware: boolean;
  /** The host name the device is expected to report, when one is given (REQ-TEST-011). */
  readonly hostname: string | undefined;
}

/** Parse the device variables; `undefined` when `EHEM_TEST_URL` is not set. */
export function readDeviceEnv(env: Readonly<Record<string, string | undefined>> = process.env): DeviceEnv | undefined {
  const url = env['EHEM_TEST_URL'];
  if (url === undefined || url === '') return undefined;
  const pace = env['EHEM_TEST_PACE_MS'];
  const paceMs = pace === undefined || pace === '' ? DEFAULT_PACE_MS : Number(pace);
  if (!Number.isFinite(paceMs) || paceMs < 0) throw new Error(`EHEM_TEST_PACE_MS must be a number of milliseconds, not ${JSON.stringify(pace)}`);
  return {
    url,
    passphrase: env['EHEM_TEST_PASSPHRASE'] || undefined,
    insecure: env['EHEM_TEST_INSECURE'] === '1',
    caCert: env['EHEM_TEST_CACERT'] || undefined,
    paceMs,
    allowDisruptive: env['EHEM_ALLOW_DISRUPTIVE'] === '1',
    disposable: env['EHEM_TEST_DISPOSABLE'] === '1',
    masterPassphrase: env['EHEM_TEST_MASTER_PASSPHRASE'] || undefined,
    anyFirmware: env['EHEM_TEST_ANY_FIRMWARE'] === '1',
    hostname: env['EHEM_TEST_HOSTNAME'] || undefined,
  };
}

/** The configured device, read once when the harness loads. */
export const deviceEnv: DeviceEnv | undefined = readDeviceEnv();

/** The configured device, or an error naming the variable to set. */
export function requireDevice(): DeviceEnv {
  if (deviceEnv === undefined) throw new Error('EHEM_TEST_URL is not set; use describeDevice so the test skips instead');
  return deviceEnv;
}

/** TLS options for the device connection. */
export interface DeviceTls {
  /** Name to check the certificate against, for a device addressed by IP. */
  servername?: string | undefined;
  /** Trust anchors (PEM) replacing both the system roots and `EHEM_TEST_CACERT`. */
  ca?: string | readonly string[] | undefined;
}

/** Whether the environment asks for trust the system does not have. */
export function customTrust(env: DeviceEnv): boolean {
  return env.insecure || env.caCert !== undefined;
}

/**
 * A `fetch` for the device with the TLS trust the environment asks for, built
 * exactly as README "Trusting the device's TLS certificate" shows.
 */
export function deviceFetch(env: DeviceEnv, tls: DeviceTls = {}): FetchFunction {
  const options: NodeFetchOptions = {};
  if (tls.servername !== undefined) options.servername = tls.servername;
  if (env.insecure) options.rejectUnauthorized = false;
  if (env.caCert !== undefined) options.ca = readFileSync(env.caCert);
  if (tls.ca !== undefined) options.ca = tls.ca;
  return createNodeFetch(options);
}

/**
 * The transport that recording wrappers in live tests sit on: the
 * environment's custom trust when it asks for one (`deviceFetch`), otherwise
 * the library's default Node transport — so a module behind a private CA is
 * reached without `NODE_EXTRA_CA_CERTS`.
 */
export function deviceTransport(): FetchFunction {
  const env = requireDevice();
  return customTrust(env) ? deviceFetch(env) : createNodeFetch();
}

/**
 * A client for the configured device: its URL, passphrase and pacing from the
 * environment, and a `fetch` only when the environment asks for custom trust
 * — otherwise the library's default Node transport, which is what consumers
 * get. `extra` overrides any option (for example `fetch` with a `servername`,
 * or `url` for the IP address).
 */
export function deviceClient(extra: Partial<HemClientOptions> = {}): HemClient {
  const env = requireDevice();
  const options: HemClientOptions = { url: env.url, minIntervalMs: env.paceMs };
  if (customTrust(env)) options.fetch = deviceFetch(env);
  if (env.passphrase !== undefined) options.passphrase = env.passphrase;
  return new HemClient({ ...options, ...extra });
}
