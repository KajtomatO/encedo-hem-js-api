// Storage slots (M3): the slot and the access mode select the token scope and the path.
import { describe, expect, it } from 'vitest';
import { HemOperationFailedError, HemUnsupportedError, HemValidationError } from '../../src/index.js';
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
  it('maps a 406 (invalid slot in the scope) to HemOperationFailedError', async () => {
    const fake = loginDevice().on('GET', '/api/storage/lock', { status: 406 });
    await expect(loggedInClient(fake).storage.lock(0)).rejects.toThrow(HemOperationFailedError);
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
  it('never calls the plain /api/storage/unlock', async () => {
    const fake = loginDevice().always('GET', /^\/api\/storage\/unlock\/(ro|rw)$/, { status: 200 });
    const client = loggedInClient(fake);
    await client.storage.unlock(0, 'ro');
    await client.storage.unlock(0, 'rw');
    expect(fake.requests.map((r) => r.path)).not.toContain('/api/storage/unlock');
  });

  // verifies: REQ-SYS-031
  it('maps a 406 to HemOperationFailedError', async () => {
    const fake = loginDevice().on('GET', '/api/storage/unlock/rw', { status: 406 });
    await expect(loggedInClient(fake).storage.unlock(1, 'rw')).rejects.toThrow(HemOperationFailedError);
  });

  // verifies: REQ-SYS-031, REQ-API-011
  it('maps a 404 to HemUnsupportedError', async () => {
    const fake = loginDevice().on('GET', '/api/storage/unlock/ro', { status: 404 });
    await expect(loggedInClient(fake).storage.unlock(1, 'ro')).rejects.toThrow(HemUnsupportedError);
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
});
