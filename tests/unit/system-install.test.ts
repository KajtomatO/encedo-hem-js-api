// Firmware install, dashboard activation and USB mode (M3, statuses of firmware
// 1.3.1 since M4): the two restart calls share the restart semantics;
// activation answers normally.
import { describe, expect, it } from 'vitest';
import { HemDeviceStateError, HemOperationFailedError, HemUnsupportedError } from '../../src/index.js';
import { contextOf } from '../../src/client.js';
import { loggedInClient, loginDevice, loginScopes } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
const device = (): FakeFetch => loginDevice().always('GET', '/api/system/status', { body: STATUS });
const FW = '/api/system/upgrade/install_fw';
const UI = '/api/system/upgrade/install_ui';
const USB = '/api/system/upgrade/usbmode';

describe('system.installFirmware', () => {
  // verifies: REQ-SYS-022, REQ-AUTH-005
  it('sends GET install_fw with scope system:upgrade and resolves acknowledged on a 200', async () => {
    const fake = device().on('GET', FW, { status: 200 });
    expect(await loggedInClient(fake).system.installFirmware()).toEqual({ acknowledged: true });
    expect(loginScopes(fake)).toEqual(['system:upgrade']);
    expect(fake.requestsTo('GET', FW)[0]?.url.href).toBe(`https://my.ence.do${FW}`);
    expect(Object.keys(fake.requestsTo('GET', FW)[0]?.headers ?? {})).toEqual(['authorization']);
  });

  // verifies: REQ-SYS-022, REQ-API-013
  it('resolves when the connection drops after the request, and empties the token cache', async () => {
    const fake = device().on('GET', FW, new Error('socket hang up'));
    const client = loggedInClient(fake);
    expect(await client.system.installFirmware()).toEqual({ acknowledged: false });
    expect(contextOf(client).tokens.has('system:upgrade')).toBe(false);
  });

  // verifies: REQ-SYS-022
  it.each([
    // Every refusal of firmware 1.3.1 is 409 (OAS 3258-3259); the 1.2.2 406 is gone.
    [409, HemDeviceStateError],
    [404, HemUnsupportedError],
  ])('maps a %i', async (status, errorClass) => {
    const fake = device().on('GET', FW, { status });
    await expect(loggedInClient(fake).system.installFirmware()).rejects.toThrow(errorClass);
  });

  // verifies: REQ-SYS-022
  it('is never triggered by an upload or a check', async () => {
    const fake = device().always('POST', '/api/system/upgrade/upload_fw', { status: 200 }).always('GET', '/api/system/upgrade/check_fw', { status: 200 });
    const client = loggedInClient(fake);
    await client.system.uploadFirmware(Uint8Array.from([1]));
    await client.system.checkFirmware();
    expect(fake.requestsTo('GET', FW)).toHaveLength(0);
  });

  // verifies: REQ-SYS-022, REQ-SYS-017
  it('goes without a token on a factory-fresh device', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: { ...STATUS, inited: false } }).on('GET', FW, { status: 200 });
    await loggedInClient(fake).system.installFirmware();
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.requestsTo('GET', FW)[0]?.headers['authorization']).toBeUndefined();
  });
});

describe('system.activateDashboard', () => {
  // verifies: REQ-SYS-025, REQ-AUTH-005
  it('sends GET install_ui with scope system:upgrade and resolves on a 200, keeping the token cache', async () => {
    const fake = device().on('GET', UI, { status: 200 });
    const client = loggedInClient(fake);
    await expect(client.system.activateDashboard()).resolves.toBeUndefined();
    expect(loginScopes(fake)).toEqual(['system:upgrade']);
    expect(fake.requestsTo('GET', UI)[0]?.url.href).toBe(`https://my.ence.do${UI}`);
    expect(contextOf(client).tokens.has('system:upgrade')).toBe(true);
  });

  // verifies: REQ-SYS-025
  it.each([
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
    [404, HemUnsupportedError],
  ])('maps a %i', async (status, errorClass) => {
    const fake = device().on('GET', UI, { status });
    await expect(loggedInClient(fake).system.activateDashboard()).rejects.toThrow(errorClass);
  });

  // verifies: REQ-SYS-025
  it('does not treat a dropped connection as success', async () => {
    const fake = device().on('GET', UI, new Error('socket hang up'));
    await expect(loggedInClient(fake).system.activateDashboard()).rejects.toThrow();
  });
});

describe('system.rebootIntoUsbMode', () => {
  // verifies: REQ-SYS-026, REQ-AUTH-005
  it('sends GET usbmode with scope system:upgrade and resolves acknowledged on a 200', async () => {
    const fake = device().on('GET', USB, { status: 200 });
    expect(await loggedInClient(fake).system.rebootIntoUsbMode()).toEqual({ acknowledged: true });
    expect(loginScopes(fake)).toEqual(['system:upgrade']);
    expect(fake.requestsTo('GET', USB)[0]?.url.href).toBe(`https://my.ence.do${USB}`);
  });

  // verifies: REQ-SYS-026, REQ-API-013
  it('resolves when the connection drops after the request, and empties the token cache', async () => {
    const fake = device().on('GET', USB, new Error('socket hang up'));
    const client = loggedInClient(fake);
    expect(await client.system.rebootIntoUsbMode()).toEqual({ acknowledged: false });
    expect(contextOf(client).tokens.has('system:upgrade')).toBe(false);
  });

  // verifies: REQ-SYS-026
  it.each([
    // The only refusal on firmware 1.3.1 (install or disk format, OAS 3132-3133); the 1.2.2 406 is gone.
    [409, HemDeviceStateError],
  ])('maps a %i', async (status, errorClass) => {
    const fake = device().on('GET', USB, { status });
    await expect(loggedInClient(fake).system.rebootIntoUsbMode()).rejects.toThrow(errorClass);
  });

  // verifies: REQ-SYS-026, REQ-SYS-017
  it('goes without a token on a factory-fresh device', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: { ...STATUS, inited: false } }).on('GET', USB, { status: 200 });
    await loggedInClient(fake).system.rebootIntoUsbMode();
    expect(loginScopes(fake)).toEqual([]);
  });
});
