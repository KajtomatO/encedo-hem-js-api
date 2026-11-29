import { describe, expect, it } from 'vitest';
import * as hem from '../../src/index.js';
import { redact } from '../../src/api/core.js';
import { copyError } from '../../src/errors.js';
import { Transport } from '../../src/transport/transport.js';
import { FakeFetch } from '../support/fake-fetch.js';

const {
  HemAbortError,
  HemApprovalRejectedError,
  HemApprovalTimeoutError,
  HemBadRequestError,
  HemDeviceError,
  HemDeviceStateError,
  HemError,
  HemForbiddenError,
  HemNotFoundError,
  HemOperationFailedError,
  HemOriginRejectedError,
  HemPayloadTooLargeError,
  HemProtocolError,
  HemRelayError,
  HemRemoteLockError,
  HemTimeoutError,
  HemTlsRequiredError,
  HemUnauthenticatedError,
  HemUnreachableError,
  HemUnsupportedError,
  HemValidationError,
} = hem;

/** Send one request through the transport to a fake device scripted with `reply`; return the error the transport raised. */
async function mapReply(reply: Parameters<FakeFetch['on']>[2]): Promise<hem.HemError> {
  const fake = new FakeFetch().on('POST', '/api/x', reply);
  const transport = new Transport({ url: 'https://hem.test', fetch: fake.fetch });
  const error: unknown = await transport.send({ operation: 'test.op', method: 'POST', path: '/api/x' }).then(() => undefined, (e: unknown) => e);
  if (!(error instanceof hem.HemError)) throw new Error(`expected the transport to raise a HemError, got ${String(error)}`);
  return error;
}

/** A response body whose stream fails before any byte arrives. */
const brokenBody = (): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.error(new Error('connection reset'));
    },
  });

const statusTable = [
  [400, HemBadRequestError, 'BAD_REQUEST'],
  [401, HemUnauthenticatedError, 'UNAUTHENTICATED'],
  [403, HemForbiddenError, 'FORBIDDEN'],
  [404, HemNotFoundError, 'NOT_FOUND'],
  [406, HemOperationFailedError, 'OPERATION_FAILED'],
  [409, HemDeviceStateError, 'DEVICE_STATE'],
  [412, HemOriginRejectedError, 'ORIGIN_REJECTED'],
  [413, HemPayloadTooLargeError, 'PAYLOAD_TOO_LARGE'],
  [418, HemTlsRequiredError, 'TLS_REQUIRED'],
  [500, HemDeviceError, 'DEVICE_ERROR'],
  [503, HemRemoteLockError, 'REMOTE_LOCK'],
] as const;

describe('error classes', () => {
  // verifies: REQ-API-002
  it('are all exported from the package root, extend HemError and carry a fixed code and name', () => {
    const classes = [
      [HemBadRequestError, 'BAD_REQUEST'],
      [HemUnauthenticatedError, 'UNAUTHENTICATED'],
      [HemForbiddenError, 'FORBIDDEN'],
      [HemNotFoundError, 'NOT_FOUND'],
      [HemOperationFailedError, 'OPERATION_FAILED'],
      [HemDeviceStateError, 'DEVICE_STATE'],
      [HemRemoteLockError, 'REMOTE_LOCK'],
      [HemOriginRejectedError, 'ORIGIN_REJECTED'],
      [HemPayloadTooLargeError, 'PAYLOAD_TOO_LARGE'],
      [HemTlsRequiredError, 'TLS_REQUIRED'],
      [HemDeviceError, 'DEVICE_ERROR'],
      [HemTimeoutError, 'TIMEOUT'],
      [HemUnreachableError, 'UNREACHABLE'],
      [HemAbortError, 'ABORTED'],
      [HemValidationError, 'VALIDATION'],
      [HemProtocolError, 'PROTOCOL'],
      [HemUnsupportedError, 'UNSUPPORTED'],
      [HemApprovalRejectedError, 'APPROVAL_REJECTED'],
      [HemApprovalTimeoutError, 'APPROVAL_TIMEOUT'],
      [HemRelayError, 'RELAY'],
    ] as const;
    const codes = new Set<string>();
    for (const [ErrorClass, code] of classes) {
      const error = new ErrorClass('boom', { operation: 'keys.create' });
      expect(error).toBeInstanceOf(ErrorClass);
      expect(error).toBeInstanceOf(HemError);
      expect(error).toBeInstanceOf(Error);
      expect(error.code).toBe(code);
      expect(error.name).toBe(ErrorClass.name);
      expect(error.message).toBe('boom');
      expect(error.operation).toBe('keys.create');
      expect(error.status).toBeUndefined();
      codes.add(code);
    }
    expect(codes.size).toBe(classes.length);
  });

  // verifies: REQ-API-002
  it('make the not-found class a HemDeviceError and the remote-lock class a HemDeviceStateError, each with its own code', () => {
    const notFound = new HemNotFoundError('gone', { status: 404, operation: 'keys.get' });
    expect(notFound).toBeInstanceOf(HemDeviceError);
    expect(notFound).not.toBeInstanceOf(HemDeviceStateError);
    expect(notFound.code).toBe('NOT_FOUND');
    expect(new HemDeviceError('x').code).toBe('DEVICE_ERROR');
    const locked = new HemRemoteLockError('locked', { status: 503, operation: 'keys.list' });
    expect(locked).toBeInstanceOf(HemDeviceStateError);
    expect(locked).not.toBeInstanceOf(HemDeviceError);
    expect(locked.code).toBe('REMOTE_LOCK');
    expect(new HemDeviceStateError('x').code).toBe('DEVICE_STATE');
    expect(JSON.parse(JSON.stringify(notFound))).toMatchObject({ name: 'HemNotFoundError', code: 'NOT_FOUND', status: 404 });
    expect(JSON.parse(JSON.stringify(locked))).toMatchObject({ name: 'HemRemoteLockError', code: 'REMOTE_LOCK', status: 503 });
  });

  // verifies: REQ-API-002
  it('keep their class and code when copied or redacted', () => {
    for (const error of [new HemNotFoundError('gone', { status: 404, body: 'x' }), new HemRemoteLockError('locked', { status: 503, body: 'x' })]) {
      for (const copy of [copyError(error, { operation: 'keys.get' }), redact(error) as hem.HemError]) {
        expect(copy.constructor).toBe(error.constructor);
        expect(copy.code).toBe(error.code);
        expect(copy.status).toBe(error.status);
      }
    }
  });

  // verifies: REQ-API-002
  it('keep the cause and serialise to JSON without the cause', () => {
    const cause = new TypeError('network down');
    const error = new HemUnreachableError('unreachable', { operation: 'system.status', cause });
    expect(error.cause).toBe(cause);
    expect(JSON.parse(JSON.stringify(error))).toEqual({
      name: 'HemUnreachableError',
      code: 'UNREACHABLE',
      message: 'unreachable',
      operation: 'system.status',
    });
  });
});

describe('status mapping', () => {
  // verifies: REQ-API-002
  it.each(statusTable)('maps HTTP %i to its own class', async (status, ErrorClass, code) => {
    const error = await mapReply({ status });
    expect(error).toBeInstanceOf(ErrorClass);
    expect(error.code).toBe(code);
    expect(error.status).toBe(status);
    expect(error.operation).toBe('test.op');
    expect(error.message).toContain(`HTTP ${status}`);
  });

  // verifies: REQ-API-002
  it('gives every listed status a different class', () => {
    expect(new Set(statusTable.map(([, ErrorClass]) => ErrorClass)).size).toBe(statusTable.length);
  });

  // verifies: REQ-API-002
  it.each([405, 410, 411, 414, 501, 402, 502, 504, 302])('maps unlisted HTTP %i to HemDeviceError with the raw status', async (status) => {
    const error = await mapReply({ status });
    expect(error.constructor).toBe(HemDeviceError);
    expect(error.code).toBe('DEVICE_ERROR');
    expect(error.status).toBe(status);
    // A redirect has a message of its own (it is never followed).
    if (status !== 302) expect(error.message).toContain(`HTTP ${status} (unexpected status)`);
  });

  // verifies: REQ-API-002
  it('maps a 404 to HemNotFoundError, still caught by an instanceof HemDeviceError check written for 0.2.1', async () => {
    const error = await mapReply({ status: 404 });
    expect(error).toBeInstanceOf(HemNotFoundError);
    expect(error instanceof HemDeviceError && error.status === 404).toBe(true);
    expect(error.message).toBe('test.op: HTTP 404 (not found)');
  });

  // verifies: REQ-API-002
  it('maps a 503 to HemRemoteLockError, still caught by an instanceof HemDeviceStateError check', async () => {
    const error = await mapReply({ status: 503 });
    expect(error).toBeInstanceOf(HemRemoteLockError);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect(error.message).toBe('test.op: HTTP 503 (device remotely locked)');
  });

  // verifies: REQ-API-002
  it('names the narrowed 406 and the widened 409 in the message', async () => {
    expect((await mapReply({ status: 406 })).message).toBe('test.op: HTTP 406 (operation failed)');
    expect((await mapReply({ status: 409 })).message).toBe('test.op: HTTP 409 (device busy or in a conflicting state)');
  });
});

describe('status mapping and the response body', () => {
  // verifies: REQ-API-003
  it.each(statusTable)('maps HTTP %i with an empty body labelled application/json', async (status, ErrorClass) => {
    const error = await mapReply({ status, headers: { 'content-type': 'application/json' } });
    expect(error).toBeInstanceOf(ErrorClass);
    expect(error.body).toBeUndefined();
    expect(error.bodyText).toBeUndefined();
  });

  // verifies: REQ-API-003
  it('maps a whitespace-only JSON-labelled body as empty', async () => {
    const error = await mapReply({ status: 409, body: ' \n', headers: { 'content-type': 'application/json' } });
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect(error.body).toBeUndefined();
  });

  // verifies: REQ-API-003
  it('keeps a non-JSON body as raw text, even when labelled JSON', async () => {
    const error = await mapReply({ status: 406, body: 'not {json', headers: { 'content-type': 'application/json' } });
    expect(error).toBeInstanceOf(HemOperationFailedError);
    expect(error.body).toBe('not {json');
    expect(error.bodyText).toBe('not {json');
  });

  // verifies: REQ-API-003
  it('exposes a JSON body parsed', async () => {
    const error = await mapReply({ status: 400, body: { reason: 'bad kid' } });
    expect(error).toBeInstanceOf(HemBadRequestError);
    expect(error.body).toEqual({ reason: 'bad kid' });
    expect(error.bodyText).toBe('{"reason":"bad kid"}');
  });

  // verifies: REQ-API-003, REQ-NET-006
  it('maps an error status by the status alone when its body cannot be read (the device closes the connection after a 413)', async () => {
    const error = await mapReply(new Response(brokenBody(), { status: 413 }));
    expect(error).toBeInstanceOf(HemPayloadTooLargeError);
    expect(error.status).toBe(413);
    expect(error.body).toBeUndefined();
    expect(error.bodyText).toBeUndefined();
  });

  // verifies: REQ-API-003, REQ-SYS-018
  it('keeps the bare attestation tag of a 500 as the body (labelled JSON, not JSON)', async () => {
    for (const tag of ['atecc_1', 'atecc_2', 'atecc_3', 'atecc_4', 'atecc_5']) {
      const error = await mapReply({ status: 500, body: tag, headers: { 'content-type': 'application/json; charset=utf-8' } });
      expect(error.constructor).toBe(HemDeviceError);
      expect(error.body).toBe(tag);
      expect(error.bodyText).toBe(tag);
    }
  });

  // verifies: REQ-API-003
  it('exposes the JSON bodies firmware 1.3.1 sends with a few error statuses, the class decided by the status alone', async () => {
    const report = { reclaimable: 3, invalid: 1 };
    const defrag = await mapReply({ status: 409, body: report });
    expect(defrag).toBeInstanceOf(HemDeviceStateError);
    expect(defrag.body).toEqual(report);
    for (const [status, ErrorClass] of [
      [400, HemBadRequestError],
      [406, HemOperationFailedError],
      [409, HemDeviceStateError],
    ] as const) {
      const error = await mapReply({ status, body: { updated: false } });
      expect(error.constructor).toBe(ErrorClass);
      expect(error.body).toEqual({ updated: false });
    }
  });

  // verifies: REQ-NET-006
  it('reports a success response whose body cannot be read as HemUnreachableError with the cause', async () => {
    const error = await mapReply(new Response(brokenBody(), { status: 200 }));
    expect(error).toBeInstanceOf(HemUnreachableError);
    // Node surfaces the stream's error; browsers wrap it in their own "Failed to fetch" TypeError.
    expect(error.cause).toBeInstanceOf(Error);
  });
});
