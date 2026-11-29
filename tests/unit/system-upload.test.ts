// Firmware and dashboard upload (M3): raw octet-stream bodies from bytes, a
// Blob or a stream, the Content-Disposition the device requires, and the
// limits checked before sending.
import { describe, expect, it } from 'vitest';
import {
  FIRMWARE_FILENAMES,
  HemOperationFailedError,
  HemPayloadTooLargeError,
  HemUnsupportedError,
  HemValidationError,
  MAX_DASHBOARD_BYTES,
  MAX_FIRMWARE_BYTES,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
const IMAGE = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);
const device = (): FakeFetch =>
  loginDevice().always('GET', '/api/system/status', { body: STATUS }).always('POST', '/api/system/upgrade/upload_fw', { status: 200 }).always('POST', '/api/system/upgrade/upload_ui', { status: 200 });

function stream(bytes: Uint8Array, chunk = 300): ReadableStream<Uint8Array> {
  let offset = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) {
        controller.close();
        return;
      }
      controller.enqueue(bytes.slice(offset, offset + chunk));
      offset += chunk;
    },
  });
}

describe('system.uploadFirmware', () => {
  // verifies: REQ-SYS-020, REQ-AUTH-005, REQ-NET-009
  it('posts the raw image as application/octet-stream with Content-Disposition naming firmware.bin and scope system:upgrade', async () => {
    const fake = device();
    await expect(loggedInClient(fake).system.uploadFirmware(IMAGE)).resolves.toBeUndefined();
    expect(loginScopes(fake)).toEqual(['system:upgrade']);
    const request = fake.requestsTo('POST', '/api/system/upgrade/upload_fw')[0];
    expect(request?.url.href).toBe('https://my.ence.do/api/system/upgrade/upload_fw');
    expect(Object.keys(request?.headers ?? {}).sort()).toEqual(['authorization', 'content-disposition', 'content-type']);
    expect(request?.headers['content-type']).toBe('application/octet-stream');
    expect(request?.headers['content-disposition']).toBe('attachment; filename="firmware.bin"');
    expect(request?.body).toEqual(IMAGE);
  });

  // verifies: REQ-SYS-020
  it('names firmware.hex when asked', async () => {
    const fake = device();
    await loggedInClient(fake).system.uploadFirmware(IMAGE, { filename: 'firmware.hex' });
    expect(fake.requestsTo('POST', '/api/system/upgrade/upload_fw')[0]?.headers['content-disposition']).toBe('attachment; filename="firmware.hex"');
    expect(FIRMWARE_FILENAMES).toEqual(['firmware.bin', 'firmware.hex']);
  });

  // verifies: REQ-SYS-020
  it('sends a Blob and a stream as the same bytes', async () => {
    const fake = device();
    const client = loggedInClient(fake);
    await client.system.uploadFirmware(new Blob([IMAGE]));
    await client.system.uploadFirmware(stream(IMAGE));
    const bodies = fake.requestsTo('POST', '/api/system/upgrade/upload_fw').map((r) => r.body);
    expect(bodies).toEqual([IMAGE, IMAGE]);
  });

  // verifies: REQ-SYS-020
  it('limits the image to 3 145 727 bytes: the device refuses 3 MiB or more (OAS 108)', () => {
    expect(MAX_FIRMWARE_BYTES).toBe(3_145_727);
    expect(MAX_FIRMWARE_BYTES).toBe(3 * 1024 * 1024 - 1);
  });

  // verifies: REQ-SYS-020
  it('sends an image of exactly 3 145 727 bytes', async () => {
    const fake = device();
    await loggedInClient(fake).system.uploadFirmware(new Uint8Array(MAX_FIRMWARE_BYTES));
    const [request] = fake.requestsTo('POST', '/api/system/upgrade/upload_fw');
    expect((request?.body as Uint8Array | undefined)?.byteLength).toBe(3_145_727);
  });

  // verifies: REQ-SYS-020, REQ-API-005
  it('refuses an image of 3 MiB or more, an empty image and a wrong file name before sending', async () => {
    const fake = device();
    const client = loggedInClient(fake);
    for (const [run, parameter] of [
      [() => client.system.uploadFirmware(new Uint8Array(3 * 1024 * 1024)), 'image'],
      [() => client.system.uploadFirmware(stream(new Uint8Array(3 * 1024 * 1024), 1 << 20)), 'image'],
      [() => client.system.uploadFirmware(new Uint8Array(MAX_FIRMWARE_BYTES + 2)), 'image'],
      [() => client.system.uploadFirmware(new Uint8Array(0)), 'image'],
      [() => client.system.uploadFirmware(IMAGE, { filename: 'firmware.elf' as never }), 'filename'],
      [() => client.system.uploadFirmware('bytes' as never), 'image'],
    ] as const) {
      const error = await run().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HemValidationError);
      expect((error as HemValidationError).parameter).toBe(parameter);
    }
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-020
  it.each([
    [406, HemOperationFailedError],
    [413, HemPayloadTooLargeError],
    [404, HemUnsupportedError],
  ])('maps a %i', async (status, errorClass) => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: STATUS }).on('POST', '/api/system/upgrade/upload_fw', { status });
    await expect(loggedInClient(fake).system.uploadFirmware(IMAGE)).rejects.toThrow(errorClass);
  });

  // verifies: REQ-SYS-020, REQ-SYS-017
  it('goes without a token on a factory-fresh device', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: { ...STATUS, inited: false } }).on('POST', '/api/system/upgrade/upload_fw', { status: 200 });
    await loggedInClient(fake).system.uploadFirmware(IMAGE);
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.requestsTo('POST', '/api/system/upgrade/upload_fw')[0]?.headers['authorization']).toBeUndefined();
  });
});

describe('system.uploadDashboard', () => {
  // verifies: REQ-SYS-023, REQ-AUTH-005
  it('posts the raw archive with Content-Disposition naming webroot.tar and scope system:upgrade', async () => {
    const fake = device();
    await expect(loggedInClient(fake).system.uploadDashboard(IMAGE)).resolves.toBeUndefined();
    expect(loginScopes(fake)).toEqual(['system:upgrade']);
    const request = fake.requestsTo('POST', '/api/system/upgrade/upload_ui')[0];
    expect(request?.url.href).toBe('https://my.ence.do/api/system/upgrade/upload_ui');
    expect(request?.headers['content-type']).toBe('application/octet-stream');
    expect(request?.headers['content-disposition']).toBe('attachment; filename="webroot.tar"');
    expect(request?.body).toEqual(IMAGE);
  });

  // verifies: REQ-SYS-023
  it('sends a Blob and a stream as the same bytes', async () => {
    const fake = device();
    const client = loggedInClient(fake);
    await client.system.uploadDashboard(new Blob([IMAGE]));
    await client.system.uploadDashboard(stream(IMAGE));
    expect(fake.requestsTo('POST', '/api/system/upgrade/upload_ui').map((r) => r.body)).toEqual([IMAGE, IMAGE]);
  });

  // verifies: REQ-SYS-023, REQ-API-005
  it('refuses an archive over 16 MiB before sending', async () => {
    const fake = device();
    const error = await loggedInClient(fake).system.uploadDashboard(new Uint8Array(MAX_DASHBOARD_BYTES + 1)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('archive');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-023
  it.each([
    [406, HemOperationFailedError],
    [413, HemPayloadTooLargeError],
    [404, HemUnsupportedError],
  ])('maps a %i', async (status, errorClass) => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: STATUS }).on('POST', '/api/system/upgrade/upload_ui', { status });
    await expect(loggedInClient(fake).system.uploadDashboard(IMAGE)).rejects.toThrow(errorClass);
  });
});
