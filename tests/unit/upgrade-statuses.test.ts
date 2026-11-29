// The upgrade family, reboot and shutdown on firmware 1.3.1 (STEP-M4A-250):
// every documented status of the seven release routes and of reboot and
// shutdown reaches the caller as its error class (OAS 3082-3668, 3858-3945),
// the upload time limit grows with the size (OAS 3513-3514), the dashboard
// size bounds, and the 1.2.2 406 of install and USB mode is no longer read as
// a documented outcome.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HemBadRequestError,
  HemDeviceError,
  HemDeviceStateError,
  HemError,
  HemForbiddenError,
  HemNotFoundError,
  HemOperationFailedError,
  HemPayloadTooLargeError,
  HemTimeoutError,
  HemUnsupportedError,
  HemValidationError,
  MAX_DASHBOARD_BYTES,
  uploadDeadlineMs,
  type HemClient,
} from '../../src/index.js';
import { contextOf } from '../../src/client.js';
import { loggedInClient, loginDevice, loginScopes } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { advanceUntil, fakeClock, track } from '../support/timers.js';

const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
const IMAGE = Uint8Array.from({ length: 1000 }, (_, i) => (i % 250) + 1);
const device = (): FakeFetch => loginDevice().always('GET', '/api/system/status', { body: STATUS });
const failure = (promise: Promise<unknown>): Promise<unknown> => promise.then(() => undefined, (e: unknown) => e);

type Call = (client: HemClient) => Promise<unknown>;
type ErrorClass = abstract new (...args: never[]) => HemError;

/** One route: how to call it, its method and path, and the statuses firmware 1.3.1 documents for it with the class each raises. */
interface Route {
  readonly name: string;
  readonly method: 'GET' | 'POST';
  readonly path: string;
  readonly call: Call;
  readonly scope: string;
  readonly statuses: readonly (readonly [number, ErrorClass])[];
}

const UPGRADE_GET = '/api/system/upgrade';
const ROUTES: readonly Route[] = [
  {
    name: 'system.uploadFirmware',
    method: 'POST',
    path: `${UPGRADE_GET}/upload_fw`,
    call: (c) => c.system.uploadFirmware(IMAGE),
    scope: 'system:upgrade',
    // OAS 3556-3586: 400 → the EPA reading, 403, 406 body, 409 busy, 413 size, 500 storage.
    statuses: [[400, HemUnsupportedError], [403, HemForbiddenError], [406, HemOperationFailedError], [409, HemDeviceStateError], [413, HemPayloadTooLargeError], [500, HemDeviceError]],
  },
  {
    name: 'system.uploadDashboard',
    method: 'POST',
    path: `${UPGRADE_GET}/upload_ui`,
    call: (c) => c.system.uploadDashboard(IMAGE),
    scope: 'system:upgrade',
    // OAS 3646-3668: 500 also while a running check holds the archive open.
    statuses: [[400, HemUnsupportedError], [403, HemForbiddenError], [406, HemOperationFailedError], [409, HemDeviceStateError], [413, HemPayloadTooLargeError], [500, HemDeviceError]],
  },
  {
    name: 'system.checkFirmware',
    method: 'GET',
    path: `${UPGRADE_GET}/check_fw`,
    call: (c) => c.system.checkFirmware({ intervalMs: 1 }),
    scope: 'system:upgrade',
    // OAS 3195-3217: 404 nothing uploaded or EPA, 409 disk format, 500 task not created (406 is a result, below).
    statuses: [[403, HemForbiddenError], [404, HemUnsupportedError], [409, HemDeviceStateError], [500, HemDeviceError]],
  },
  {
    name: 'system.checkDashboard',
    method: 'GET',
    path: `${UPGRADE_GET}/check_ui`,
    call: (c) => c.system.checkDashboard({ intervalMs: 1 }),
    scope: 'system:upgrade',
    // OAS 3322-3349.
    statuses: [[403, HemForbiddenError], [404, HemUnsupportedError], [409, HemDeviceStateError], [500, HemDeviceError]],
  },
  {
    name: 'system.installFirmware',
    method: 'GET',
    path: `${UPGRADE_GET}/install_fw`,
    call: (c) => c.system.installFirmware(),
    scope: 'system:upgrade',
    // OAS 3250-3264: every refusal is 409; no 406 any more.
    statuses: [[403, HemForbiddenError], [404, HemUnsupportedError], [409, HemDeviceStateError]],
  },
  {
    name: 'system.activateDashboard',
    method: 'GET',
    path: `${UPGRADE_GET}/install_ui`,
    call: (c) => c.system.activateDashboard(),
    scope: 'system:upgrade',
    // OAS 3385-3402.
    statuses: [[403, HemForbiddenError], [404, HemUnsupportedError], [406, HemOperationFailedError], [409, HemDeviceStateError], [500, HemDeviceError]],
  },
  {
    name: 'system.rebootIntoUsbMode',
    method: 'GET',
    path: `${UPGRADE_GET}/usbmode`,
    call: (c) => c.system.rebootIntoUsbMode(),
    scope: 'system:upgrade',
    // OAS 3122-3138: every build, so a 404 is a plain not-found; no 406 any more.
    statuses: [[403, HemForbiddenError], [404, HemNotFoundError], [409, HemDeviceStateError]],
  },
  {
    name: 'system.reboot',
    method: 'GET',
    path: '/api/system/reboot',
    call: (c) => c.system.reboot(),
    scope: 'system:config',
    // OAS 3891-3907.
    statuses: [[403, HemForbiddenError], [404, HemNotFoundError], [409, HemDeviceStateError]],
  },
  {
    name: 'system.shutdown',
    method: 'GET',
    path: '/api/system/shutdown',
    call: (c) => c.system.shutdown(),
    scope: 'system:shutdown',
    // OAS 3929-3945.
    statuses: [[403, HemForbiddenError], [404, HemNotFoundError], [409, HemDeviceStateError]],
  },
];

const CASES = ROUTES.flatMap((route) => route.statuses.map(([status, errorClass]) => [route.name, status, errorClass.name, route, errorClass] as const));

afterEach(() => {
  vi.useRealTimers();
});

describe('the documented statuses of the upgrade family, reboot and shutdown (firmware 1.3.1)', () => {
  // verifies: REQ-SYS-020, REQ-SYS-021, REQ-SYS-022, REQ-SYS-023, REQ-SYS-024, REQ-SYS-025, REQ-SYS-026, REQ-SYS-028, REQ-SYS-029, REQ-API-011
  it.each(CASES)('%s: a %i raises %s', async (_name, status, _className, route, errorClass) => {
    const fake = device().on(route.method, route.path, { status });
    const error = await failure(route.call(loggedInClient(fake)));
    expect(error).toBeInstanceOf(errorClass);
    // A 500 is the plain device error, not one of its subclasses.
    if (errorClass === HemDeviceError) expect((error as HemError).constructor).toBe(HemDeviceError);
    expect((error as HemError).status).toBe(status);
    expect((error as HemError).operation).toBe(route.name);
    expect(fake.requestsTo(route.method, route.path)).toHaveLength(1);
  });

  // verifies: REQ-AUTH-005, REQ-SYS-028, REQ-SYS-029
  it.each(ROUTES.map((route) => [route.name, route.scope, route] as const))('%s asks for %s', async (_name, scope, route) => {
    const fake = device().always(route.method, route.path, { status: 200 });
    await route.call(loggedInClient(fake));
    expect(loginScopes(fake)).toEqual([scope]);
  });

  // verifies: REQ-SYS-022, REQ-SYS-026
  it('a 406 from the install or USB mode is no documented outcome on 1.3.1, but still an error, not a restart', async () => {
    for (const route of ROUTES.filter((r) => r.name === 'system.installFirmware' || r.name === 'system.rebootIntoUsbMode')) {
      expect(route.statuses.some(([status]) => status === 406), route.name).toBe(false);
      const fake = device().on(route.method, route.path, { status: 406 });
      const client = loggedInClient(fake);
      await client.auth.login('system:upgrade');
      expect(await failure(route.call(client))).toBeInstanceOf(HemOperationFailedError);
      // An error status keeps the tokens: nothing restarted (REQ-API-013).
      expect(contextOf(client).tokens.has('system:upgrade')).toBe(true);
    }
  });

  // verifies: REQ-SYS-022, REQ-API-013
  it('a 409 from the install keeps the tokens: the device did not restart', async () => {
    const fake = device().on('GET', `${UPGRADE_GET}/install_fw`, { status: 409 });
    const client = loggedInClient(fake);
    await client.auth.login('system:upgrade');
    expect(await failure(client.system.installFirmware())).toBeInstanceOf(HemDeviceStateError);
    expect(contextOf(client).tokens.has('system:upgrade')).toBe(true);
  });
});

describe('firmware verification results on 1.3.1', () => {
  // verifies: REQ-SYS-021
  it('a failed check stays failed on every call until the next upload (406 sticky)', async () => {
    const fake = device().always('GET', `${UPGRADE_GET}/check_fw`, { status: 406 });
    const client = loggedInClient(fake);
    expect(await client.system.checkFirmware()).toEqual({ verified: false });
    expect(await client.system.checkFirmware()).toEqual({ verified: false });
    expect(fake.requestsTo('GET', `${UPGRADE_GET}/check_fw`)).toHaveLength(2);
  });

  // verifies: REQ-SYS-021
  it('a 500 while polling ends the call as HemDeviceError; calling again retries and can pass', async () => {
    const fake = device().on('GET', `${UPGRADE_GET}/check_fw`, { status: 201 }, { status: 500 }, { status: 201 }, { status: 200 });
    const client = loggedInClient(fake);
    const error = await failure(client.system.checkFirmware({ intervalMs: 1 }));
    expect((error as HemError).constructor).toBe(HemDeviceError);
    expect(await client.system.checkFirmware({ intervalMs: 1 })).toEqual({ verified: true });
  });

  // verifies: REQ-SYS-021, REQ-SYS-024
  it('a 409 while polling (the disk format) raises HemDeviceStateError for both checks', async () => {
    for (const path of [`${UPGRADE_GET}/check_fw`, `${UPGRADE_GET}/check_ui`]) {
      const fake = device().on('GET', path, { status: 201 }, { status: 202 }, { status: 409 });
      const client = loggedInClient(fake);
      const run = path.endsWith('fw') ? client.system.checkFirmware({ intervalMs: 1 }) : client.system.checkDashboard({ intervalMs: 1 });
      expect(await failure(run), path).toBeInstanceOf(HemDeviceStateError);
      expect(fake.requestsTo('GET', path)).toHaveLength(3);
    }
  });

  // verifies: REQ-SYS-024
  it('a dashboard check without an upload starts (201) and ends as failed', async () => {
    const fake = device().on('GET', `${UPGRADE_GET}/check_ui`, { status: 201 }, { status: 406 });
    expect(await loggedInClient(fake).system.checkDashboard({ intervalMs: 1 })).toEqual({ verified: false });
  });

  // verifies: REQ-SYS-024
  it('a dashboard result on the first request is a leftover of an earlier check: discarded, a new check runs', async () => {
    const fake = device().on('GET', `${UPGRADE_GET}/check_ui`, { status: 200 }, { status: 201 }, { status: 202 }, { status: 406 });
    expect(await loggedInClient(fake).system.checkDashboard({ intervalMs: 1 })).toEqual({ verified: false });
    expect(fake.requestsTo('GET', `${UPGRADE_GET}/check_ui`)).toHaveLength(4);
  });

  // verifies: REQ-SYS-024
  it('a leftover 406 is discarded as well, and only once', async () => {
    const fake = device().on('GET', `${UPGRADE_GET}/check_ui`, { status: 406 }, { status: 201 }, { status: 200 });
    expect(await loggedInClient(fake).system.checkDashboard({ intervalMs: 1 })).toEqual({ verified: true });
    const twice = device().on('GET', `${UPGRADE_GET}/check_ui`, { status: 406 }, { status: 406 });
    expect(await loggedInClient(twice).system.checkDashboard({ intervalMs: 1 })).toEqual({ verified: false });
    expect(twice.requestsTo('GET', `${UPGRADE_GET}/check_ui`)).toHaveLength(2);
  });

  // verifies: REQ-SYS-021
  it('the firmware check keeps a first-request result: its 406 is sticky until the next upload (OAS 3184)', async () => {
    const fake = device().on('GET', `${UPGRADE_GET}/check_fw`, { status: 406 });
    expect(await loggedInClient(fake).system.checkFirmware({ intervalMs: 1 })).toEqual({ verified: false });
    expect(fake.requestsTo('GET', `${UPGRADE_GET}/check_fw`)).toHaveLength(1);
  });

  // verifies: REQ-SYS-024
  it('the dashboard check stops at the result reported once: no poll after the 200', async () => {
    const fake = device().on('GET', `${UPGRADE_GET}/check_ui`, { status: 201 }, { status: 200 }, { status: 201 });
    expect(await loggedInClient(fake).system.checkDashboard({ intervalMs: 1 })).toEqual({ verified: true });
    expect(fake.requestsTo('GET', `${UPGRADE_GET}/check_ui`)).toHaveLength(2);
    expect(fake.pending).toHaveLength(1);
  });
});

describe('dashboard archive size', () => {
  // verifies: REQ-SYS-023, REQ-API-005
  it('refuses an empty archive before sending', async () => {
    const fake = device();
    const error = await failure(loggedInClient(fake).system.uploadDashboard(new Uint8Array(0)));
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('archive');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-023
  it('sends an archive of exactly 16 MiB', async () => {
    const fake = device().on('POST', `${UPGRADE_GET}/upload_ui`, { status: 200 });
    await loggedInClient(fake).system.uploadDashboard(new Uint8Array(MAX_DASHBOARD_BYTES));
    expect(MAX_DASHBOARD_BYTES).toBe(16_777_216);
    expect((fake.requestsTo('POST', `${UPGRADE_GET}/upload_ui`)[0]?.body as Uint8Array | undefined)?.byteLength).toBe(16_777_216);
  });
});

describe('upload time limit', () => {
  // verifies: REQ-SYS-020, REQ-SYS-023, REQ-NET-004
  it('uploadDeadlineMs is 15 s plus 1 s per started 32 000 bytes, never shorter than the device deadline', () => {
    expect(uploadDeadlineMs(0)).toBe(15_000);
    expect(uploadDeadlineMs(1)).toBe(16_000);
    expect(uploadDeadlineMs(32_000)).toBe(16_000);
    expect(uploadDeadlineMs(32_001)).toBe(17_000);
    // The largest firmware image: the device allows about 110 s (OAS 3514), 15 s + 3 145 727 / 32 768 s ≈ 111 s.
    expect(uploadDeadlineMs(3_145_727)).toBe(114_000);
    expect(uploadDeadlineMs(3_145_727)).toBeGreaterThanOrEqual(15_000 + (3_145_727 / 32_768) * 1_000);
    // The largest dashboard archive: about 9 minutes (OAS 3602).
    expect(uploadDeadlineMs(MAX_DASHBOARD_BYTES)).toBe(540_000);
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => uploadDeadlineMs(bad), String(bad)).toThrow(HemValidationError);
  });

  /** A client with a 1 s time limit that already holds the upgrade token, the clock faked after the real-time login. */
  async function ready(fake: FakeFetch): Promise<HemClient> {
    const client = loggedInClient(fake, { timeoutMs: 1_000 });
    await client.auth.login('system:upgrade');
    fakeClock();
    return client;
  }

  // verifies: REQ-SYS-020, REQ-NET-004
  it('without timeoutMs a firmware upload waits the client limit plus the device deadline for its size', async () => {
    const fake = device().on('POST', `${UPGRADE_GET}/upload_fw`, 'hang');
    const client = await ready(fake);
    const image = new Uint8Array(64_000).fill(1);
    const run = track(client.system.uploadFirmware(image));
    // 1 s client limit + 15 s + 2 s: still waiting at 17.9 s.
    await vi.advanceTimersByTimeAsync(17_900);
    expect(run.settled).toBe(false);
    await advanceUntil(() => run.settled, 50);
    const { error } = await run.result;
    expect(error).toBeInstanceOf(HemTimeoutError);
    expect((error as HemTimeoutError).message).toContain('18000 ms');
  });

  // verifies: REQ-SYS-023, REQ-NET-004
  it('the same for a dashboard upload', async () => {
    const fake = device().on('POST', `${UPGRADE_GET}/upload_ui`, 'hang');
    const client = await ready(fake);
    const run = track(client.system.uploadDashboard(new Uint8Array(96_001).fill(1)));
    await advanceUntil(() => run.settled, 50);
    expect(((await run.result).error as HemTimeoutError).message).toContain('20000 ms');
  });

  // verifies: REQ-SYS-020, REQ-NET-004
  it("the call's own timeoutMs replaces the derived limit", async () => {
    const fake = device().on('POST', `${UPGRADE_GET}/upload_fw`, 'hang');
    const client = await ready(fake);
    const run = track(client.system.uploadFirmware(new Uint8Array(64_000).fill(1), { timeoutMs: 2_500 }));
    await advanceUntil(() => run.settled, 50);
    const { error } = await run.result;
    expect(error).toBeInstanceOf(HemTimeoutError);
    expect((error as HemTimeoutError).message).toContain('2500 ms');
  });

  // verifies: REQ-SYS-020
  it('a 400 after the library checks still names both readings; a 400 is never a plain HemBadRequestError', async () => {
    const fake = device().on('POST', `${UPGRADE_GET}/upload_fw`, { status: 400 });
    const error = await failure(loggedInClient(fake).system.uploadFirmware(IMAGE));
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as HemUnsupportedError).cause).toBeInstanceOf(HemBadRequestError);
  });
});
