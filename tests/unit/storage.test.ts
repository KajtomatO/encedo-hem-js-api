// Storage slots (M3, reworked M4 for firmware 1.3.1): the slot and the access mode
// select the token scope and the path; the plain unlock path on request; the 1.3.1
// statuses 403 and 409 with their meanings.
import { describe, expect, it } from 'vitest';
import { HemDeviceStateError, HemForbiddenError, HemUnsupportedError, HemValidationError } from '../../src/index.js';
import { claimsOf } from '../support/login.js';
import { loggedInClient, loginDevice, loginScopes } from '../support/device.js';

describe('storage.lock', () => {
  // verifies: REQ-SYS-030, REQ-AUTH-005
  it.each([0, 1] as const)('sends GET /api/storage/lock with scope storage:disk%i', async (slot) => {
    const fake = loginDevice().on('GET', '/api/storage/lock', { status: 200 });
    await expect(loggedInClient(fake).storage.lock(slot)).resolves.toBeUndefined();
    expect(loginScopes(fake)).toEqual([`storage:disk${slot}`]);
    const request = fake.requestsTo('GET', '/api/storage/lock')[0];
    expect(request?.url.href).toBe('https://my.ence.do/api/storage/lock');
    expect(request?.body).toBeUndefined();
    expect(claimsOf((request?.headers['authorization'] as string).replace('Bearer ', ''))['scope']).toBe(`storage:disk${slot}`);
  });

  // verifies: REQ-SYS-030
  it('maps a 403 (no disk of this build in the scope, or the master role; OAS 7849-7856) to HemForbiddenError with its meaning', async () => {
    const fake = loginDevice().on('GET', '/api/storage/lock', { status: 403 });
    const error = await loggedInClient(fake).storage.lock(0).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemForbiddenError);
    expect((error as HemForbiddenError).status).toBe(403);
    expect((error as Error).message).toMatch(/names no disk of this build, or the token has the master role/);
  });

  // verifies: REQ-SYS-030
  it('maps a 409 (not initialised, install or disk format; OAS 7858) to HemDeviceStateError, saying a self-test failure does not block a lock', async () => {
    const fake = loginDevice().on('GET', '/api/storage/lock', { status: 409 });
    const error = await loggedInClient(fake).storage.lock(1).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as Error).message).toMatch(/not initialised.*self-test failure state does not block a lock/);
  });

  // verifies: REQ-SYS-030, REQ-API-011
  it('maps a 404 to HemUnsupportedError naming mass-storage hardware', async () => {
    const fake = loginDevice().on('GET', '/api/storage/lock', { status: 404 });
    const error = await loggedInClient(fake).storage.lock(0).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as HemUnsupportedError).message).toContain('mass-storage');
  });

  // verifies: REQ-SYS-030, REQ-API-005
  it.each([2, -1, '0', 1.5, undefined])('refuses slot %j with zero fetch calls', async (slot) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).storage.lock(slot as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('slot');
    expect(fake.requests).toHaveLength(0);
  });
});

describe('storage.unlock', () => {
  // verifies: REQ-SYS-031, REQ-AUTH-005
  it.each([
    [0, 'ro', '/api/storage/unlock/ro', 'storage:disk0'],
    [1, 'ro', '/api/storage/unlock/ro', 'storage:disk1'],
    [0, 'rw', '/api/storage/unlock/rw', 'storage:disk0:rw'],
    [1, 'rw', '/api/storage/unlock/rw', 'storage:disk1:rw'],
  ] as const)('slot %i %s → GET %s with scope %s', async (slot, access, path, scope) => {
    const fake = loginDevice().on('GET', path, { status: 200 });
    await expect(loggedInClient(fake).storage.unlock(slot, access)).resolves.toBeUndefined();
    expect(loginScopes(fake)).toEqual([scope]);
    const request = fake.requestsTo('GET', path)[0];
    expect(request?.url.href).toBe(`https://my.ence.do${path}`);
    expect(claimsOf((request?.headers['authorization'] as string).replace('Bearer ', ''))['scope']).toBe(scope);
  });

  // verifies: REQ-SYS-031
  it('uses the suffixed paths unless the plain path is asked for', async () => {
    const fake = loginDevice().always('GET', /^\/api\/storage\/unlock\/(ro|rw)$/, { status: 200 });
    const client = loggedInClient(fake);
    await client.storage.unlock(0, 'ro');
    await client.storage.unlock(0, 'rw', {});
    await client.storage.unlock(1, 'rw', { plainPath: false });
    expect(fake.requests.map((r) => r.path)).not.toContain('/api/storage/unlock');
  });

  // verifies: REQ-SYS-031, REQ-AUTH-005
  it.each([
    [0, 'ro', 'storage:disk0'],
    [1, 'ro', 'storage:disk1'],
    [0, 'rw', 'storage:disk0:rw'],
    [1, 'rw', 'storage:disk1:rw'],
  ] as const)('plainPath: slot %i %s → GET /api/storage/unlock with scope %s (the mode follows the scope, OAS 7870-7873)', async (slot, access, scope) => {
    const fake = loginDevice().on('GET', '/api/storage/unlock', { status: 200 });
    await expect(loggedInClient(fake).storage.unlock(slot, access, { plainPath: true })).resolves.toBeUndefined();
    expect(loginScopes(fake)).toEqual([scope]);
    const request = fake.requestsTo('GET', '/api/storage/unlock')[0];
    expect(request?.url.href).toBe('https://my.ence.do/api/storage/unlock');
    expect(request?.body).toBeUndefined();
    expect(claimsOf((request?.headers['authorization'] as string).replace('Bearer ', ''))['scope']).toBe(scope);
  });

  // verifies: REQ-SYS-031
  it.each([
    ['/api/storage/unlock/rw', undefined],
    ['/api/storage/unlock', { plainPath: true }],
  ] as const)('%s: maps a 403 (no disk, master role, or rw without :rw; OAS 7905-7909, 7941-7945) to HemForbiddenError with its meaning', async (path, options) => {
    const fake = loginDevice().on('GET', path, { status: 403 });
    const error = await loggedInClient(fake).storage.unlock(1, 'rw', options).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemForbiddenError);
    expect((error as Error).message).toMatch(/names no disk of this build.*read-write unlock without a :rw scope/);
  });

  // verifies: REQ-SYS-031
  it('maps a 409 (FLS state, not initialised, install or format; OAS 7911) to HemDeviceStateError with its meaning', async () => {
    const fake = loginDevice().on('GET', '/api/storage/unlock/ro', { status: 409 });
    const error = await loggedInClient(fake).storage.unlock(0, 'ro').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as Error).message).toMatch(/self-test failure \(FLS\) state, is not initialised/);
  });

  // verifies: REQ-SYS-031, REQ-API-011
  it('maps a 404 to HemUnsupportedError, on the plain path too', async () => {
    const fake = loginDevice().on('GET', '/api/storage/unlock/ro', { status: 404 }).on('GET', '/api/storage/unlock', { status: 404 });
    await expect(loggedInClient(fake).storage.unlock(1, 'ro')).rejects.toThrow(HemUnsupportedError);
    const error = await loggedInClient(fake).storage.unlock(1, 'rw', { plainPath: true }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as Error).message).toContain('mass-storage');
  });

  // verifies: REQ-SYS-031, REQ-API-005
  it.each([
    [2, 'ro', 'slot'],
    [0, 'write', 'access'],
    [0, undefined, 'access'],
    [0, 'RW', 'access'],
  ])('refuses slot %j access %j naming %s with zero fetch calls', async (slot, access, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).storage.unlock(slot as never, access as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-031, REQ-API-005
  it.each(['yes', 1, null])('refuses plainPath %j with HemValidationError and no request', async (plainPath) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).storage.unlock(0, 'ro', { plainPath: plainPath as never }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('plainPath');
    expect(fake.requests).toHaveLength(0);
  });
});
