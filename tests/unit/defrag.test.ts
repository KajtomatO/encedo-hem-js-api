// The key-storage reclaim of firmware 1.3.1 (M4): the report of
// `GET /api/system/defrag/check` and the request `GET /api/system/defrag/start`
// with its 200 / 202 / 409-with-report outcomes, the restart semantics and the
// 503 "retry later" (OAS 3946-4120, 11169-11216).
import { describe, expect, it } from 'vitest';
import {
  type DefragReport,
  HemDefragRefusedError,
  HemDeviceError,
  HemDeviceStateError,
  HemError,
  HemForbiddenError,
  HemProtocolError,
  HemRemoteLockError,
  HemUnauthenticatedError,
  HemUnreachableError,
} from '../../src/index.js';
import { contextOf } from '../../src/client.js';
import { copyError } from '../../src/errors.js';
import { REQUEST_SENT } from '../../src/transport/node-https.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { claimsOf, vectorChallenge } from '../support/login.js';
import type { FakeFetch, Reply } from '../support/fake-fetch.js';

/** The example of OAS 3987-3998 (also the 202 example, OAS 4087-4098). */
const WIRE = {
  used: 114848,
  keys: 243,
  deleted: 46,
  deleted_size: 12352,
  invalid: 0,
  duplicates: 0,
  reclaimable: true,
  reclaimable_size: 12352,
  broken: 0,
  broken_size: 0,
  reserved: 'idle',
};
const REPORT: DefragReport = {
  used: 114848,
  keys: 243,
  deleted: 46,
  deletedSize: 12352,
  invalid: 0,
  duplicates: 0,
  reclaimable: true,
  reclaimableSize: 12352,
  broken: 0,
  brokenSize: 0,
  reserved: 'idle',
};
const NOTHING = { ...WIRE, deleted: 2, deleted_size: 384, reclaimable: false, reclaimable_size: 0 };
const INVALID = { ...WIRE, invalid: 3, reclaimable: false, reclaimable_size: 0 };
const LIST = { offset: 0, deleted: 0, invalid: 0, total: 0, listed: 0, list: [] };
const CHECK = '/api/system/defrag/check';
const START = '/api/system/defrag/start';

const device = (path: string, ...replies: Reply[]): FakeFetch => loginDevice().on('GET', path, ...replies).always('GET', '/api/keymgmt/list', { body: LIST });

const errorOf = (promise: Promise<unknown>): Promise<unknown> => promise.then(() => undefined, (error: unknown) => error);

function sentError(sent: boolean): Error {
  return Object.assign(new Error('socket hang up'), { [REQUEST_SENT]: sent });
}

/** A success response whose body stream fails: the device answered and closed the connection. */
const cutOff = (status: number): Response =>
  new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('connection reset'));
      },
    }),
    { status },
  );

describe('system.defragCheck', () => {
  // verifies: REQ-SYS-038, REQ-AUTH-005
  it('sends GET /api/system/defrag/check with scope system:config and no body, and parses the reference example into every field', async () => {
    const fake = device(CHECK, { body: WIRE });
    expect(await loggedInClient(fake).system.defragCheck()).toEqual(REPORT);
    expect(loginScopes(fake)).toEqual(['system:config']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('GET');
    expect(request?.url.href).toBe('https://my.ence.do/api/system/defrag/check');
    expect(request?.body).toBeUndefined();
    expect(Object.keys(request?.headers ?? {})).toEqual(['authorization']);
    expect(claimsOf((request?.headers['authorization'] as string).replace('Bearer ', ''))['scope']).toBe('system:config');
  });

  // verifies: REQ-SYS-038, REQ-API-006
  it.each(Object.keys(WIRE))('raises HemProtocolError naming "%s" when the report lacks it', async (field) => {
    const body: Record<string, unknown> = { ...WIRE };
    delete body[field];
    const error = await errorOf(loggedInClient(device(CHECK, { body })).system.defragCheck());
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain(`"${field}"`);
  });

  // verifies: REQ-SYS-038, REQ-API-006
  it('passes an unknown reserved value through, keeps a wrong field type a protocol error, and ignores unknown fields', async () => {
    expect((await loggedInClient(device(CHECK, { body: { ...WIRE, reserved: 'journal', extra: 1 } })).system.defragCheck()).reserved).toBe('journal');
    for (const reserved of ['ours', 'erased', 'foreign'] as const) {
      expect((await loggedInClient(device(CHECK, { body: { ...WIRE, reserved } })).system.defragCheck()).reserved).toBe(reserved);
    }
    const broken = { ...WIRE, broken: 2, broken_size: 640 };
    expect(await loggedInClient(device(CHECK, { body: broken })).system.defragCheck()).toMatchObject({ broken: 2, brokenSize: 640 });
    const error = await errorOf(loggedInClient(device(CHECK, { body: { ...WIRE, reclaimable: 'yes' } })).system.defragCheck());
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain('"reclaimable"');
  });

  // verifies: REQ-SYS-038, REQ-API-002
  it('raises HemDeviceStateError for a 409 with its meanings', async () => {
    const error = await errorOf(loggedInClient(device(CHECK, { status: 409 })).system.defragCheck());
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect(error).not.toBeInstanceOf(HemRemoteLockError);
    expect((error as HemError).status).toBe(409);
    expect((error as Error).message).toMatch(/install or disk format.*not initialised.*key storage is not ready/);
  });

  // verifies: REQ-SYS-038, REQ-API-002
  it('raises the remote-lock class for a 503 with a message naming both causes', async () => {
    const error = await errorOf(loggedInClient(device(CHECK, { status: 503 })).system.defragCheck());
    expect(error).toBeInstanceOf(HemRemoteLockError);
    expect((error as HemError).code).toBe('REMOTE_LOCK');
    expect((error as HemError).status).toBe(503);
    expect((error as Error).message).toMatch(/not enough free RAM.*retry later/);
    expect((error as Error).message).toMatch(/remotely locked/);
  });

  // verifies: REQ-SYS-038, REQ-API-002
  it('raises HemDeviceError for a 500', async () => {
    const error = await errorOf(loggedInClient(device(CHECK, { status: 500 })).system.defragCheck());
    expect(error).toBeInstanceOf(HemDeviceError);
    expect((error as HemError).status).toBe(500);
  });

  // verifies: REQ-API-012
  it('never starts a reclaim, whatever option object it is given', async () => {
    const fake = device(CHECK, { body: WIRE });
    await loggedInClient(fake).system.defragCheck({ start: true, restart: true } as never);
    expect(operationRequests(fake).map((r) => r.path)).toEqual([CHECK]);
    expect(fake.requestsTo('GET', START)).toHaveLength(0);
  });

  // verifies: REQ-SYS-038
  it('keeps the token cache', async () => {
    const client = loggedInClient(device(CHECK, { body: WIRE }));
    await client.system.defragCheck();
    expect(contextOf(client).tokens.has('system:config')).toBe(true);
  });
});

describe('system.defragStart', () => {
  // verifies: REQ-SYS-039, REQ-API-013, REQ-AUTH-005
  it('a 202 with the report resolves as started with the report and empties the token cache', async () => {
    const fake = device(START, { status: 202, body: WIRE });
    const client = loggedInClient(fake);
    await client.keys.list();
    expect(await client.system.defragStart()).toEqual({ started: true, acknowledged: true, report: REPORT });
    const request = fake.requestsTo('GET', START)[0];
    expect(request?.url.href).toBe('https://my.ence.do/api/system/defrag/start');
    expect(request?.body).toBeUndefined();
    expect(contextOf(client).tokens.has('keymgmt:list')).toBe(false);
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
    await client.keys.list();
    expect(loginScopes(fake)).toEqual(['keymgmt:list', 'system:config', 'keymgmt:list']);
  });

  // verifies: REQ-SYS-039, REQ-API-013
  it('a 202 without a body resolves as started without a report', async () => {
    const client = loggedInClient(device(START, { status: 202 }));
    expect(await client.system.defragStart()).toEqual({ started: true, acknowledged: true });
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
  });

  // verifies: REQ-SYS-039, REQ-API-013
  it('a 200 resolves as not started with the report and leaves the token cache unchanged', async () => {
    const fake = device(START, { status: 200, body: NOTHING });
    const client = loggedInClient(fake);
    await client.keys.list();
    const result = await client.system.defragStart();
    expect(result).toEqual({ started: false, acknowledged: true, report: { ...REPORT, deleted: 2, deletedSize: 384, reclaimable: false, reclaimableSize: 0 } });
    expect(contextOf(client).tokens.has('keymgmt:list')).toBe(true);
    expect(contextOf(client).tokens.has('system:config')).toBe(true);
    await client.keys.list();
    expect(loginScopes(fake)).toEqual(['keymgmt:list', 'system:config']);
  });

  // verifies: REQ-SYS-039
  it('a 200 without a body resolves as not started without a report', async () => {
    expect(await loggedInClient(device(START, { status: 200 })).system.defragStart()).toEqual({ started: false, acknowledged: true });
  });

  // verifies: REQ-SYS-039, REQ-API-002
  it('a 409 with the report raises HemDefragRefusedError, a HemDeviceStateError, exposing the parsed report', async () => {
    const client = loggedInClient(device(START, { status: 409, body: INVALID }));
    const error = await errorOf(client.system.defragStart());
    expect(error).toBeInstanceOf(HemDefragRefusedError);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    const refused = error as HemDefragRefusedError;
    expect(refused.code).toBe('DEVICE_STATE');
    expect(refused.name).toBe('HemDefragRefusedError');
    expect(refused.status).toBe(409);
    expect(refused.operation).toBe('system.defragStart');
    expect(refused.report).toEqual({ ...REPORT, invalid: 3, reclaimable: false, reclaimableSize: 0 });
    expect(refused.body).toEqual(INVALID);
    expect(refused.message).toMatch(/refused, 3 record\(s\) fail the record check/);
    // Nothing was written, so the tokens stay.
    expect(contextOf(client).tokens.has('system:config')).toBe(true);
    // A copy keeps the class and the report.
    const copy = copyError(refused, {}, 'copied');
    expect(copy).toBeInstanceOf(HemDefragRefusedError);
    expect((copy as HemDefragRefusedError).report).toEqual(refused.report);
  });

  // verifies: REQ-SYS-039, REQ-API-002
  it('a 409 without a body raises HemDeviceStateError without a report, naming its meanings', async () => {
    const error = await errorOf(loggedInClient(device(START, { status: 409 })).system.defragStart());
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect(error).not.toBeInstanceOf(HemDefragRefusedError);
    expect((error as Error).message).toMatch(/self-test failure state \(FLS\).*install or disk format.*not initialised.*not ready.*records fail their check.*could not allocate the report/);
  });

  // verifies: REQ-SYS-039
  it('a 409 whose JSON body is not a report stays a plain HemDeviceStateError with the body kept', async () => {
    const error = await errorOf(loggedInClient(device(START, { status: 409, body: { invalid: 1 } })).system.defragStart());
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect(error).not.toBeInstanceOf(HemDefragRefusedError);
    expect((error as HemError).body).toEqual({ invalid: 1 });
  });

  // verifies: REQ-SYS-039, REQ-API-013
  it.each([
    ['fetch cannot say whether the request went out', new Error('socket hang up')],
    ['the transport says the request went out', sentError(true)],
  ])('a dropped connection after sending resolves as started, not acknowledged, and empties the cache (%s)', async (_, failure) => {
    const fake = device(START, failure);
    const client = loggedInClient(fake);
    await client.keys.list();
    expect(await client.system.defragStart()).toEqual({ started: true, acknowledged: false });
    expect(contextOf(client).tokens.has('keymgmt:list')).toBe(false);
    await client.keys.list();
    expect(loginScopes(fake)).toEqual(['keymgmt:list', 'system:config', 'keymgmt:list']);
  });

  // verifies: REQ-SYS-039, REQ-API-013
  it('a 202 whose body is cut off resolves as started and acknowledged without a report, and empties the cache', async () => {
    const client = loggedInClient(device(START, cutOff(202)));
    expect(await client.system.defragStart()).toEqual({ started: true, acknowledged: true });
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
  });

  // verifies: REQ-SYS-039, REQ-API-013
  it('a 200 whose body is cut off resolves as not started and keeps the cache', async () => {
    const client = loggedInClient(device(START, cutOff(200)));
    expect(await client.system.defragStart()).toEqual({ started: false, acknowledged: true });
    expect(contextOf(client).tokens.has('system:config')).toBe(true);
  });

  // verifies: REQ-SYS-039, REQ-API-013
  it.each([
    ['fetch cannot say whether the request went out', new TypeError('Failed to fetch')],
    ['the transport says the request went out', sentError(true)],
  ])('a drop of the login before the start raises HemUnreachableError, sends no start and keeps the cache (%s)', async (_, failure) => {
    // The keymgmt:list login succeeds; the system:config login's challenge drops.
    const fake = loginDevice().on('GET', '/api/auth/token', { body: vectorChallenge }, failure).always('GET', '/api/keymgmt/list', { body: LIST });
    const client = loggedInClient(fake);
    await client.keys.list();
    const error = await errorOf(client.system.defragStart());
    expect(error).toBeInstanceOf(HemUnreachableError);
    expect((error as HemUnreachableError).operation).not.toBe('system.defragStart');
    expect(fake.requestsTo('GET', START)).toHaveLength(0);
    expect(contextOf(client).tokens.has('keymgmt:list')).toBe(true);
  });

  // verifies: REQ-API-013
  it('raises HemUnreachableError when the transport says the request never went out', async () => {
    const error = await errorOf(loggedInClient(device(START, sentError(false))).system.defragStart());
    expect(error).toBeInstanceOf(HemUnreachableError);
    expect((error as HemUnreachableError).requestSent).toBe(false);
  });

  // verifies: REQ-API-013, REQ-SYS-039
  it.each([
    [401, HemUnauthenticatedError],
    [403, HemForbiddenError],
    [500, HemDeviceError],
  ])('still raises on an error status %i', async (status, errorClass) => {
    // A 401 is retried once with a fresh token, as for every operation; the second 401 is the error.
    const error = await errorOf(loggedInClient(device(START, { status }, { status })).system.defragStart());
    expect(error).toBeInstanceOf(errorClass);
  });

  // verifies: REQ-SYS-039, REQ-API-002
  it('raises the remote-lock class for a 503 with a message naming both causes', async () => {
    const error = await errorOf(loggedInClient(device(START, { status: 503 })).system.defragStart());
    expect(error).toBeInstanceOf(HemRemoteLockError);
    expect((error as Error).message).toMatch(/not enough free RAM.*retry later.*remotely locked/);
  });

  // verifies: REQ-SYS-039, REQ-API-006
  it('a 202 with a malformed report raises HemProtocolError after dropping the tokens; a 200 with one raises too', async () => {
    const restarted = loggedInClient(device(START, { status: 202, body: { ...WIRE, keys: undefined } }));
    const error = await errorOf(restarted.system.defragStart());
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain('"keys"');
    expect(contextOf(restarted).tokens.has('system:config')).toBe(false);
    await expect(loggedInClient(device(START, { status: 200, body: { ...NOTHING, reserved: 7 } })).system.defragStart()).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-SYS-039
  it('a success status other than 200 and 202 raises HemProtocolError and drops the tokens', async () => {
    const client = loggedInClient(device(START, { status: 201, body: WIRE }));
    const error = await errorOf(client.system.defragStart());
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as HemError).status).toBe(201);
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
  });
});
