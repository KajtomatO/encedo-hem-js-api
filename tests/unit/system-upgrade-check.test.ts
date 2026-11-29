// Firmware and dashboard verification as start-and-poll (M3): 201/202 keep
// polling, 200 and 406 end it, the limit and the signal stop it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HemAbortError, HemDeviceStateError, HemProtocolError, HemTimeoutError, HemUnsupportedError, HemValidationError } from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { advanceUntil, fakeClock, track } from '../support/timers.js';

const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
const FW = '/api/system/upgrade/check_fw';
const UI = '/api/system/upgrade/check_ui';
const device = (): FakeFetch => loginDevice().always('GET', '/api/system/status', { body: STATUS });

/**
 * A client that already holds the upgrade token, with the clock faked after
 * the login: the login's key derivation takes real time, during which fake
 * time must not run ahead (the transport's own request timer would fire).
 */
async function readyClient(fake: FakeFetch): Promise<ReturnType<typeof loggedInClient>> {
  const client = loggedInClient(fake);
  await client.auth.login('system:upgrade');
  fakeClock();
  return client;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('system.checkFirmware', () => {
  // verifies: REQ-SYS-021, REQ-AUTH-005
  it('with 201, 202, 202, 200 resolves verified after four polls at the interval, with scope system:upgrade', async () => {
    const fake = device().on('GET', FW, { status: 201 }, { status: 202 }, { status: 202 }, { status: 200 });
    const run = track((await readyClient(fake)).system.checkFirmware({ intervalMs: 1000 }));
    await advanceUntil(() => run.settled, 100);
    expect((await run.result).value).toEqual({ verified: true });
    expect(fake.requestsTo('GET', FW)).toHaveLength(4);
    expect(loginScopes(fake)).toEqual(['system:upgrade']);
    const request = fake.requestsTo('GET', FW)[0];
    expect(request?.url.href).toBe(`https://my.ence.do${FW}`);
    expect(Object.keys(request?.headers ?? {})).toEqual(['authorization']);
  });

  // verifies: REQ-SYS-021
  it('with a final 406 resolves failed', async () => {
    const fake = device().on('GET', FW, { status: 201 }, { status: 406 });
    expect(await loggedInClient(fake).system.checkFirmware({ intervalMs: 1 })).toEqual({ verified: false });
  });

  // verifies: REQ-SYS-021
  it('resolves at once on an immediate 200', async () => {
    const fake = device().on('GET', FW, { status: 200 });
    expect(await loggedInClient(fake).system.checkFirmware()).toEqual({ verified: true });
    expect(fake.requestsTo('GET', FW)).toHaveLength(1);
  });

  // verifies: REQ-SYS-021, REQ-API-011
  it('maps a 404 to an error saying nothing is staged (or the hardware has no mass storage)', async () => {
    const fake = device().on('GET', FW, { status: 404 });
    const error = await loggedInClient(fake).system.checkFirmware().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as HemUnsupportedError).message).toContain('staged');
    expect((error as HemUnsupportedError).message).toContain('mass-storage');
  });

  // verifies: REQ-SYS-021
  it('raises HemTimeoutError when the overall limit is exceeded, polling at the interval meanwhile', async () => {
    const fake = device().always('GET', FW, { status: 202 });
    const run = track((await readyClient(fake)).system.checkFirmware({ intervalMs: 1000, totalTimeoutMs: 3500 }));
    await advanceUntil(() => run.settled, 100);
    const { error } = await run.result;
    expect(error).toBeInstanceOf(HemTimeoutError);
    expect((error as HemTimeoutError).operation).toBe('system.checkFirmware');
    expect((error as HemTimeoutError).message).toContain('3500');
    // Polls at 0, 1000, 2000, 3000 and 3500 ms; the limit is then reached.
    expect(fake.requestsTo('GET', FW)).toHaveLength(5);
  });

  // verifies: REQ-SYS-021, REQ-NET-005
  it("stops polling on the caller's signal", async () => {
    const fake = device().always('GET', FW, { status: 202 });
    const controller = new AbortController();
    const run = track((await readyClient(fake)).system.checkFirmware({ intervalMs: 1000, signal: controller.signal }));
    await advanceUntil(() => fake.requestsTo('GET', FW).length >= 2, 100);
    controller.abort();
    await advanceUntil(() => run.settled, 100);
    expect((await run.result).error).toBeInstanceOf(HemAbortError);
    const polls = fake.requestsTo('GET', FW).length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(fake.requestsTo('GET', FW)).toHaveLength(polls);
  });

  // verifies: REQ-SYS-021, REQ-API-005
  it.each([
    [{ intervalMs: 0 }, 'intervalMs'],
    [{ totalTimeoutMs: -1 }, 'totalTimeoutMs'],
  ])('refuses %j naming %s', async (options, parameter) => {
    const fake = device();
    const error = await loggedInClient(fake).system.checkFirmware(options).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-021, REQ-API-006
  it('raises HemProtocolError on a 2xx status the task does not use', async () => {
    const fake = device().on('GET', FW, { status: 204 });
    await expect(loggedInClient(fake).system.checkFirmware()).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-SYS-021, REQ-SYS-017
  it('goes without a token on a factory-fresh device', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: { ...STATUS, inited: false } }).on('GET', FW, { status: 200 });
    await loggedInClient(fake).system.checkFirmware();
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.requestsTo('GET', FW)[0]?.headers['authorization']).toBeUndefined();
  });
});

describe('system.checkDashboard', () => {
  // verifies: REQ-SYS-024, REQ-AUTH-005
  it('with 201, 202, 200 resolves verified with scope system:upgrade', async () => {
    const fake = device().on('GET', UI, { status: 201 }, { status: 202 }, { status: 200 });
    expect(await loggedInClient(fake).system.checkDashboard({ intervalMs: 1 })).toEqual({ verified: true });
    expect(fake.requestsTo('GET', UI)).toHaveLength(3);
    expect(loginScopes(fake)).toEqual(['system:upgrade']);
    expect(fake.requestsTo('GET', UI)[0]?.url.href).toBe(`https://my.ence.do${UI}`);
  });

  // verifies: REQ-SYS-024
  it('with a final 406 resolves failed', async () => {
    const fake = device().on('GET', UI, { status: 201 }, { status: 202 }, { status: 406 });
    expect(await loggedInClient(fake).system.checkDashboard({ intervalMs: 1 })).toEqual({ verified: false });
  });

  // verifies: REQ-SYS-024
  it('maps a 409 (disk format in progress, OAS 3341-3342) to HemDeviceStateError', async () => {
    const fake = device().on('GET', UI, { status: 409 });
    await expect(loggedInClient(fake).system.checkDashboard()).rejects.toThrow(HemDeviceStateError);
  });

  // verifies: REQ-SYS-024, REQ-API-011
  it('maps a 404 to HemUnsupportedError (mass-storage hardware)', async () => {
    const fake = device().on('GET', UI, { status: 404 });
    await expect(loggedInClient(fake).system.checkDashboard()).rejects.toThrow(HemUnsupportedError);
  });

  // verifies: REQ-SYS-024
  it('raises HemTimeoutError when the overall limit is exceeded', async () => {
    const fake = device().always('GET', UI, { status: 202 });
    const run = track((await readyClient(fake)).system.checkDashboard({ intervalMs: 500, totalTimeoutMs: 1200 }));
    await advanceUntil(() => run.settled, 100);
    expect((await run.result).error).toBeInstanceOf(HemTimeoutError);
  });
});
