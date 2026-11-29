// Reboot and shutdown (M3), the restart semantics every restarting operation
// shares, and the token policy for a factory-fresh device.
import { describe, expect, it } from 'vitest';
import { HemDeviceStateError, HemForbiddenError, HemOperationFailedError, HemUnauthenticatedError, HemUnreachableError } from '../../src/index.js';
import { contextOf } from '../../src/client.js';
import { REQUEST_SENT } from '../../src/transport/node-https.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
const FRESH = { ...STATUS, inited: false };

function sentError(sent: boolean): Error {
  return Object.assign(new Error('socket hang up'), { [REQUEST_SENT]: sent });
}

describe('system.reboot', () => {
  // verifies: REQ-SYS-029, REQ-AUTH-005
  it('sends GET /api/system/reboot with scope system:config on an initialised device', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: STATUS }).on('GET', '/api/system/reboot', { status: 200 });
    expect(await loggedInClient(fake).system.reboot()).toEqual({ acknowledged: true });
    expect(loginScopes(fake)).toEqual(['system:config']);
    const request = fake.requestsTo('GET', '/api/system/reboot')[0];
    expect(request?.url.href).toBe('https://my.ence.do/api/system/reboot');
    expect(Object.keys(request?.headers ?? {})).toEqual(['authorization']);
    expect(request?.body).toBeUndefined();
  });

  // verifies: REQ-SYS-029
  it('maps a 409 (install in progress) to HemDeviceStateError', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: STATUS }).on('GET', '/api/system/reboot', { status: 409 });
    await expect(loggedInClient(fake).system.reboot()).rejects.toThrow(HemDeviceStateError);
  });
});

describe('system.shutdown', () => {
  // verifies: REQ-SYS-028, REQ-AUTH-005
  it('sends GET /api/system/shutdown with scope system:shutdown', async () => {
    const fake = loginDevice().on('GET', '/api/system/shutdown', { status: 200 });
    expect(await loggedInClient(fake).system.shutdown()).toEqual({ acknowledged: true });
    expect(loginScopes(fake)).toEqual(['system:shutdown']);
    const request = fake.requestsTo('GET', '/api/system/shutdown')[0];
    expect(request?.url.href).toBe('https://my.ence.do/api/system/shutdown');
    expect(Object.keys(request?.headers ?? {})).toEqual(['authorization']);
  });

  // verifies: REQ-SYS-028, REQ-SYS-017
  it('always sends a token, also when the device reports itself uninitialised', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: FRESH }).on('GET', '/api/system/shutdown', { status: 200 });
    await loggedInClient(fake).system.shutdown();
    expect(loginScopes(fake)).toEqual(['system:shutdown']);
    expect(fake.requestsTo('GET', '/api/system/status')).toHaveLength(0);
    expect(fake.requestsTo('GET', '/api/system/shutdown')[0]?.headers['authorization']).toMatch(/^Bearer /);
  });

  // verifies: REQ-SYS-028
  it('maps a 409 (install in progress) to HemDeviceStateError', async () => {
    const fake = loginDevice().on('GET', '/api/system/shutdown', { status: 409 });
    await expect(loggedInClient(fake).system.shutdown()).rejects.toThrow(HemDeviceStateError);
  });
});

describe('restart semantics', () => {
  const rebootDevice = (reply: Parameters<FakeFetch['on']>[2]): FakeFetch =>
    loginDevice().always('GET', '/api/system/status', { body: STATUS }).on('GET', '/api/system/reboot', reply);

  // verifies: REQ-API-013
  it('resolves with acknowledged: false when fetch rejects and cannot say whether the request went out', async () => {
    const fake = rebootDevice(new Error('socket hang up'));
    expect(await loggedInClient(fake).system.reboot()).toEqual({ acknowledged: false });
  });

  // verifies: REQ-API-013
  it('resolves with acknowledged: false when the transport says the request went out before the connection dropped', async () => {
    const fake = rebootDevice(sentError(true));
    expect(await loggedInClient(fake).system.reboot()).toEqual({ acknowledged: false });
  });

  // verifies: REQ-API-013
  it('raises HemUnreachableError when the transport says the request never went out', async () => {
    const fake = rebootDevice(sentError(false));
    const error = await loggedInClient(fake).system.reboot().then(() => undefined, (e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnreachableError);
    expect((error as HemUnreachableError).requestSent).toBe(false);
  });

  // verifies: REQ-API-013
  it.each([
    ['fetch cannot say whether the request went out', new TypeError('Failed to fetch')],
    ['the transport says the request went out', sentError(true)],
  ])('raises HemUnreachableError when the login drops before the restart request, and sends no restart (%s)', async (_, failure) => {
    const fake = rebootDevice({ status: 200 }).on('GET', '/api/auth/token', failure);
    const error = await loggedInClient(fake).system.reboot().then(() => undefined, (e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnreachableError);
    expect((error as HemUnreachableError).operation).not.toBe('system.reboot');
    expect(fake.requestsTo('GET', '/api/system/reboot')).toHaveLength(0);
  });

  // verifies: REQ-API-013
  it('resolves with acknowledged: true when a 200 arrives but its body is cut off', async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('connection reset'));
      },
    });
    const fake = rebootDevice(new Response(stream, { status: 200 }));
    expect(await loggedInClient(fake).system.reboot()).toEqual({ acknowledged: true });
  });

  // verifies: REQ-API-013
  it.each([
    [401, HemUnauthenticatedError],
    [403, HemForbiddenError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
  ])('still raises on an error status %i', async (status, errorClass) => {
    // A 401 is retried once with a fresh token, as for every operation; the second 401 is the error.
    const fake = rebootDevice({ status }).on('GET', '/api/system/reboot', { status });
    await expect(loggedInClient(fake).system.reboot()).rejects.toThrow(errorClass);
  });

  // verifies: REQ-API-013
  it('empties the token cache but keeps the credential: the next call logs in again', async () => {
    const fake = rebootDevice({ status: 200 }).always('GET', '/api/keymgmt/list', { body: { offset: 0, deleted: 0, total: 0, listed: 0, list: [] } });
    const client = loggedInClient(fake);
    await client.keys.list();
    await client.system.reboot();
    expect(contextOf(client).tokens.has('keymgmt:list')).toBe(false);
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
    await client.keys.list();
    expect(loginScopes(fake)).toEqual(['keymgmt:list', 'system:config', 'keymgmt:list']);
  });

  // verifies: REQ-API-013
  it('empties the token cache also when the connection dropped', async () => {
    const fake = rebootDevice(new Error('socket hang up'));
    const client = loggedInClient(fake);
    await client.system.reboot();
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
  });
});

describe('factory-fresh device policy', () => {
  // verifies: REQ-SYS-017
  it('sends a fresh-device operation without Authorization and without a login when the status says inited: false', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: FRESH }).on('GET', '/api/system/reboot', { status: 200 });
    await loggedInClient(fake).system.reboot();
    expect(loginScopes(fake)).toEqual([]);
    expect(operationRequests(fake).map((r) => r.path)).toEqual(['/api/system/status', '/api/system/reboot']);
    expect(fake.requestsTo('GET', '/api/system/reboot')[0]?.headers['authorization']).toBeUndefined();
  });

  // verifies: REQ-SYS-017
  it('works without any credentials on an uninitialised device', async () => {
    const fake = new FakeFetch().always('GET', '/api/system/status', { body: FRESH }).on('GET', '/api/system/reboot', { status: 200 });
    const client = loggedInClient(fake, { passphrase: undefined });
    expect(await client.system.reboot()).toEqual({ acknowledged: true });
    expect(fake.requestsTo('GET', '/api/system/reboot')[0]?.headers['authorization']).toBeUndefined();
  });

  // verifies: REQ-SYS-017
  it('sends a token of its scope when the status says the device is initialised', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: STATUS }).on('GET', '/api/system/reboot', { status: 200 });
    await loggedInClient(fake).system.reboot();
    expect(loginScopes(fake)).toEqual(['system:config']);
    expect(fake.requestsTo('GET', '/api/system/status')).toHaveLength(1);
  });

  // verifies: REQ-SYS-017
  it('skips the status probe when a token for the scope is cached', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: STATUS }).on('GET', '/api/system/reboot', { status: 200 });
    const client = loggedInClient(fake);
    await client.auth.login('system:config');
    await client.system.reboot();
    expect(fake.requestsTo('GET', '/api/system/status')).toHaveLength(0);
    expect(loginScopes(fake)).toEqual(['system:config']);
  });

  // verifies: REQ-SYS-017
  it('attributes a failing probe to the operation', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', new Error('down'));
    const error = await loggedInClient(fake).system.reboot().then(() => undefined, (e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnreachableError);
    expect((error as HemUnreachableError).operation).toBe('system.reboot');
  });
});
