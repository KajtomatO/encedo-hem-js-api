// Firmware 1.3.1 statuses at the bindings (STEP-M4A-020): a device 404 is
// HemNotFoundError unless the operation exists only on mass-storage hardware,
// a 503 is HemRemoteLockError, the EPA upload 400 is HemUnsupportedError, and
// the per-binding 404 / 406 / 409 / 500 readings of OAS 346-357.
import { describe, expect, it } from 'vitest';
import {
  HemBadRequestError,
  HemDeviceError,
  HemDeviceStateError,
  HemError,
  HemNotFoundError,
  HemOperationFailedError,
  HemPayloadTooLargeError,
  HemRemoteLockError,
  HemTlsRequiredError,
  HemUnsupportedError,
} from '../../src/index.js';
import { type OperationSpec, unsupportedOn404, unsupportedUpload } from '../../src/api/core.js';
import { LOGGER_FILE } from '../../src/api/logger.js';
import { SYSTEM_UPLOAD_FIRMWARE } from '../../src/api/system.js';
import { loggedInClient, loginDevice, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
const KID = '0123456789abcdef0123456789abcdef';
const IMAGE = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);
const device = (): FakeFetch => loginDevice().always('GET', '/api/system/status', { body: STATUS });
const failure = (promise: Promise<unknown>): Promise<unknown> => promise.then(() => undefined, (e: unknown) => e);

const ANY_BUILD: OperationSpec = { name: 'test.op', group: 'system', method: 'GET', path: '/api/x', scope: null, tlsOnly: false, required: [] };

describe('the 404 conversion helpers with the 1.3.1 not-found class', () => {
  // verifies: REQ-API-011, REQ-API-002
  it('unsupportedOn404 turns a HemNotFoundError of a mass-storage-only operation into HemUnsupportedError, keeping it as the cause', () => {
    const notFound = new HemNotFoundError('logger.download: HTTP 404 (not found)', { status: 404, operation: LOGGER_FILE.name });
    const error = unsupportedOn404(LOGGER_FILE, notFound, 'there is no log file with this id');
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as HemUnsupportedError).status).toBe(404);
    expect((error as HemUnsupportedError).cause).toBe(notFound);
    expect((error as HemUnsupportedError).message).toMatch(/mass-storage hardware.*no log file with this id/);
  });

  // verifies: REQ-API-011, REQ-API-002
  it('unsupportedOn404 leaves a 404 of an operation of every build, and every other status, as they are', () => {
    const notFound = new HemNotFoundError('x', { status: 404 });
    expect(unsupportedOn404(ANY_BUILD, notFound)).toBe(notFound);
    const state = new HemDeviceStateError('x', { status: 409 });
    expect(unsupportedOn404(LOGGER_FILE, state)).toBe(state);
  });

  // verifies: REQ-API-002
  it('a key that does not exist is HemNotFoundError on an operation of every build (keys.get, keys.delete)', async () => {
    const fake = device().on('GET', `/api/keymgmt/get/${KID}`, { status: 404 }).on('DELETE', `/api/keymgmt/delete/${KID}`, { status: 404 });
    const client = loggedInClient(fake);
    for (const error of [await failure(client.keys.get(KID)), await failure(client.keys.delete(KID))]) {
      expect(error).toBeInstanceOf(HemNotFoundError);
      expect(error).toBeInstanceOf(HemDeviceError);
      expect((error as HemNotFoundError).code).toBe('NOT_FOUND');
      expect((error as HemNotFoundError).status).toBe(404);
    }
  });

  // verifies: REQ-API-011
  it('checkFirmware: a 404 names both readings — nothing uploaded, or no mass storage — with the HemNotFoundError as the cause', async () => {
    const fake = device().on('GET', '/api/system/upgrade/check_fw', { status: 404 });
    const error = await failure(loggedInClient(fake).system.checkFirmware());
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as HemUnsupportedError).message).toContain('nothing uploaded');
    expect((error as HemUnsupportedError).message).toContain('mass-storage hardware');
    expect((error as HemUnsupportedError).cause).toBeInstanceOf(HemNotFoundError);
  });

  // verifies: REQ-API-011, REQ-SYS-011
  it('logger.download: a 404 names both readings, with the HemNotFoundError as the cause', async () => {
    const fake = loginDevice().on('GET', '/api/logger/0000a1b2', { status: 404 });
    const error = await failure(loggedInClient(fake).logger.download('0000a1b2'));
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as HemUnsupportedError).message).toMatch(/mass-storage hardware.*no log file with this id/);
    expect((error as HemUnsupportedError).cause).toBeInstanceOf(HemNotFoundError);
  });
});

describe('a 404 from each PPA-only operation (OAS 78, 346)', () => {
  type Call = (client: ReturnType<typeof loggedInClient>) => Promise<unknown>;
  const cases: readonly (readonly [string, 'GET' | 'POST', string, Call])[] = [
    ['system.writeAttestationCertificate', 'POST', '/api/system/config/provisioning', (c) => c.system.writeAttestationCertificate({ genuine: 'tok', crt: Uint8Array.from([1]) })],
    ['system.checkFirmware', 'GET', '/api/system/upgrade/check_fw', (c) => c.system.checkFirmware()],
    ['system.checkDashboard', 'GET', '/api/system/upgrade/check_ui', (c) => c.system.checkDashboard()],
    ['system.installFirmware', 'GET', '/api/system/upgrade/install_fw', (c) => c.system.installFirmware()],
    ['system.activateDashboard', 'GET', '/api/system/upgrade/install_ui', (c) => c.system.activateDashboard()],
    ['storage.lock', 'GET', '/api/storage/lock', (c) => c.storage.lock(0)],
    ['storage.unlock ro', 'GET', '/api/storage/unlock/ro', (c) => c.storage.unlock(0, 'ro')],
    ['storage.unlock rw', 'GET', '/api/storage/unlock/rw', (c) => c.storage.unlock(1, 'rw')],
    ['logger.list', 'GET', '/api/logger/list', (c) => c.logger.list()],
    ['logger.list from an offset', 'GET', '/api/logger/list/2', (c) => c.logger.list({ offset: 2 })],
    ['logger.download', 'GET', '/api/logger/0000a1b2', (c) => c.logger.download('0000a1b2')],
  ];

  // verifies: REQ-API-011
  it.each(cases)('%s raises HemUnsupportedError with status 404 and the HemNotFoundError as the cause', async (_name, method, path, call) => {
    const fake = device().on(method, path, { status: 404 });
    const error = await failure(call(loggedInClient(fake)));
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as HemUnsupportedError).status).toBe(404);
    expect((error as HemUnsupportedError).message).toContain('mass-storage hardware');
    expect((error as HemUnsupportedError).cause).toBeInstanceOf(HemNotFoundError);
  });
});

describe('a remotely locked device (503)', () => {
  // verifies: REQ-API-002
  it('raises HemRemoteLockError from any operation', async () => {
    const fake = device().on('GET', '/api/keymgmt/list', { status: 503 }).on('GET', '/api/system/version', { status: 503 });
    const client = loggedInClient(fake);
    for (const error of [await failure(client.keys.list()), await failure(client.system.version())]) {
      expect(error).toBeInstanceOf(HemRemoteLockError);
      expect(error).toBeInstanceOf(HemDeviceStateError);
      expect((error as HemRemoteLockError).code).toBe('REMOTE_LOCK');
      expect((error as HemRemoteLockError).status).toBe(503);
    }
  });
});

describe('the EPA upload 400', () => {
  // verifies: REQ-API-011, REQ-SYS-020
  it('uploadFirmware: a 400 after the local name and size checks is HemUnsupportedError naming both causes', async () => {
    const fake = device().on('POST', '/api/system/upgrade/upload_fw', { status: 400 });
    const error = await failure(loggedInClient(fake).system.uploadFirmware(IMAGE));
    expect(error).toBeInstanceOf(HemUnsupportedError);
    const unsupported = error as HemUnsupportedError;
    expect(unsupported.status).toBe(400);
    expect(unsupported.operation).toBe('system.uploadFirmware');
    expect(unsupported.message).toContain('EPA');
    expect(unsupported.message).toContain('without mass storage');
    expect(unsupported.message).toContain('refused the request as malformed');
    expect(unsupported.cause).toBeInstanceOf(HemBadRequestError);
    expect(fake.requestsTo('POST', '/api/system/upgrade/upload_fw')).toHaveLength(1);
  });

  // verifies: REQ-API-011, REQ-SYS-023
  it('uploadDashboard: the same', async () => {
    const fake = device().on('POST', '/api/system/upgrade/upload_ui', { status: 400 });
    const error = await failure(loggedInClient(fake).system.uploadDashboard(IMAGE));
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as HemUnsupportedError).status).toBe(400);
    expect((error as HemUnsupportedError).message).toContain('EPA');
    expect((error as HemUnsupportedError).cause).toBeInstanceOf(HemBadRequestError);
  });

  // verifies: REQ-API-011
  it('leaves a 400 of an operation of every build, and the other upload statuses, as they are', () => {
    const bad = new HemBadRequestError('x', { status: 400 });
    expect(unsupportedUpload(ANY_BUILD, bad)).toBe(bad);
    const tooLarge = new HemPayloadTooLargeError('x', { status: 413 });
    expect(unsupportedUpload(SYSTEM_UPLOAD_FIRMWARE, tooLarge)).toBe(tooLarge);
    expect(unsupportedUpload(SYSTEM_UPLOAD_FIRMWARE, 'not an error')).toBe('not an error');
  });

  // verifies: REQ-SYS-020
  it.each([
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
    [413, HemPayloadTooLargeError],
  ])('uploadFirmware maps a %i to its class', async (status, ErrorClass) => {
    const fake = device().on('POST', '/api/system/upgrade/upload_fw', { status });
    const error = await failure(loggedInClient(fake).system.uploadFirmware(IMAGE));
    expect((error as HemError).constructor).toBe(ErrorClass);
  });
});

describe('wrap and unwrap statuses', () => {
  // verifies: REQ-OPS-002
  it('wrap: an unknown key is HemNotFoundError (404), a wrong KEK size HemBadRequestError (400)', async () => {
    const fake = device().on('POST', '/api/crypto/cipher/wrap', { status: 404 }, { status: 400 });
    const client = loggedInClient(fake);
    expect(await failure(client.crypto.wrap({ kid: KID, msg: new Uint8Array(32) }))).toBeInstanceOf(HemNotFoundError);
    const bad = await failure(client.crypto.wrap({ kid: KID, msg: new Uint8Array(32) }));
    expect((bad as HemError).constructor).toBe(HemBadRequestError);
  });

  // verifies: REQ-OPS-003
  it('unwrap: a failed integrity check is HemOperationFailedError (406), an unknown key HemNotFoundError (404)', async () => {
    const fake = device().on('POST', '/api/crypto/cipher/unwrap', { status: 406 }, { status: 404 });
    const client = loggedInClient(fake);
    expect(await failure(client.crypto.unwrap({ kid: KID, msg: new Uint8Array(40) }))).toBeInstanceOf(HemOperationFailedError);
    expect(await failure(client.crypto.unwrap({ kid: KID, msg: new Uint8Array(40) }))).toBeInstanceOf(HemNotFoundError);
  });
});

describe('log download and attestation statuses', () => {
  // verifies: REQ-SYS-011
  it('logger.download: the file of the current session (409) is HemDeviceStateError', async () => {
    const fake = loginDevice().on('GET', '/api/logger/0000a1b2', { status: 409 });
    const error = await failure(loggedInClient(fake).logger.download('0000a1b2'));
    expect((error as HemError).constructor).toBe(HemDeviceStateError);
    expect((error as HemError).status).toBe(409);
  });

  // verifies: REQ-SYS-018, REQ-API-003
  it('attestation: a 409 is HemDeviceStateError; a 500 keeps its bare atecc tag as the body', async () => {
    const fake = device()
      .on('GET', '/api/system/config/attestation', { status: 409 })
      .on('GET', '/api/system/config/attestation', { status: 500, body: 'atecc_5', headers: { 'content-type': 'application/json; charset=utf-8' } });
    const client = loggedInClient(fake);
    expect(await failure(client.system.attestation())).toBeInstanceOf(HemDeviceStateError);
    const error = await failure(client.system.attestation());
    expect((error as HemError).constructor).toBe(HemDeviceError);
    expect((error as HemDeviceError).body).toBe('atecc_5');
    expect((error as HemDeviceError).bodyText).toBe('atecc_5');
  });
});

describe('plain HTTP (the 418 path)', () => {
  // verifies: REQ-API-002
  it('a key-management call on an http: client is refused with HemTlsRequiredError before anything is sent', async () => {
    const fake = new FakeFetch();
    const client = loggedInClient(fake, { url: 'http://hem.test' });
    const error = await failure(client.keys.get(KID));
    expect(error).toBeInstanceOf(HemTlsRequiredError);
    expect((error as HemTlsRequiredError).status).toBeUndefined();
    expect(operationRequests(fake)).toEqual([]);
    expect(fake.requests).toEqual([]);
  });
});
