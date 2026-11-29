// Mobile-app pairing device calls (M3): pairing request, pairing reply and the
// identity proof, each with scope auth:ext:pair; a mobile-mode client cannot pair.
import { describe, expect, it } from 'vitest';
import { HemBadRequestError, HemDeviceError, HemDeviceStateError, HemForbiddenError, HemOperationFailedError, HemUnauthenticatedError, HemUnsupportedError, HemValidationError } from '../../src/index.js';
import { hmacSha256, importX25519PrivateKey, x25519, x25519PublicKey } from '../../src/crypto/webcrypto.js';
import { base64ToBytes, bytesToBase64 } from '../../src/codec/base64.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const EPK = new Uint8Array(32).fill(7);
const EPK_B64 = bytesToBase64(EPK);
const KID = '00112233445566778899aabbccddeeff';

describe('auth.pairingRequest', () => {
  // verifies: REQ-AUTH-023, REQ-AUTH-005
  it('posts {epk} with scope auth:ext:pair and returns the request and the identity key as bytes', async () => {
    const fake = loginDevice().on('POST', '/api/auth/ext/init', { body: { request: 'h.c.s', eid: 'AQID' } });
    expect(await loggedInClient(fake).auth.pairingRequest(EPK)).toEqual({ request: 'h.c.s', eid: Uint8Array.from([1, 2, 3]) });
    expect(loginScopes(fake)).toEqual(['auth:ext:pair']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('POST');
    expect(request?.url.href).toBe('https://my.ence.do/api/auth/ext/init');
    expect(request?.headers['authorization']).toMatch(/^Bearer /);
    expect(request?.json()).toEqual({ epk: EPK_B64 });
  });

  // verifies: REQ-AUTH-023, REQ-API-005
  it.each([new Uint8Array(31), new Uint8Array(33), EPK_B64, undefined])('refuses epk %j with zero fetch calls', async (epk) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).auth.pairingRequest(epk as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('epk');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-AUTH-023, REQ-API-002
  it.each([
    [400, HemBadRequestError, 'low-order'],
    [409, HemDeviceStateError, 'self-test failure state'],
  ] as const)('gives a %i the 1.3.1 meaning', async (status, ErrorClass, phrase) => {
    const fake = loginDevice().on('POST', '/api/auth/ext/init', { status });
    const error = await loggedInClient(fake).auth.pairingRequest(EPK).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorClass);
    expect((error as HemDeviceError).status).toBe(status);
    expect((error as Error).message).toContain(phrase);
  });

  // verifies: REQ-AUTH-023
  it('fails on a mobile-mode client before any device or relay request', async () => {
    const fake = new FakeFetch();
    const client = loggedInClient(fake, { passphrase: undefined, mobileApproval: true });
    const error = await client.auth.pairingRequest(EPK).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as HemUnsupportedError).message).toContain('user role');
    expect(fake.requests).toHaveLength(0);
  });
});

describe('auth.pairingReply', () => {
  // verifies: REQ-AUTH-024, REQ-AUTH-005
  it('posts {pid, reply} with scope auth:ext:pair and returns the key id and the code as bytes', async () => {
    const fake = loginDevice().on('POST', '/api/auth/ext/validate', { body: { kid: KID.toUpperCase(), code: 'AQID' } });
    expect(await loggedInClient(fake).auth.pairingReply({ pid: EPK, reply: 'r.e.p' })).toEqual({ kid: KID, code: Uint8Array.from([1, 2, 3]) });
    expect(loginScopes(fake)).toEqual(['auth:ext:pair']);
    const [request] = operationRequests(fake);
    expect(request?.url.href).toBe('https://my.ence.do/api/auth/ext/validate');
    expect(request?.json()).toEqual({ pid: EPK_B64, reply: 'r.e.p' });
  });

  // verifies: REQ-AUTH-024, REQ-API-002
  it.each([
    [409, HemDeviceStateError, ['already paired', 'key storage is full or not ready', 'busy', 'uninitialised', 'self-test failure state']],
    [406, HemOperationFailedError, ["storing the app's key failed"]],
    [400, HemBadRequestError, ['may already be stored', 'EXTAID']],
    [500, HemDeviceError, ['may already be stored', 'EXTAID']],
    [403, HemForbiddenError, ['auth:ext:pair', 'user role']],
  ] as const)('gives a %i the 1.3.1 meaning, keeping the status class', async (status, ErrorClass, phrases) => {
    const fake = loginDevice().on('POST', '/api/auth/ext/validate', { status });
    const error = await loggedInClient(fake).auth.pairingReply({ pid: EPK, reply: 'r' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorClass);
    expect((error as HemDeviceError).status).toBe(status);
    for (const phrase of phrases) expect((error as Error).message).toContain(phrase);
    // The 1.2.2 meanings are gone: no table of 8, and 406 no longer means "already paired".
    expect((error as Error).message).not.toMatch(/table is full|8 apps/);
    if (status === 406) expect((error as Error).message).not.toContain('already paired');
  });

  // verifies: REQ-AUTH-024
  it('leaves a 401 (bad reply, nonce replay) as HemUnauthenticatedError after the single re-authentication', async () => {
    const fake = loginDevice().on('POST', '/api/auth/ext/validate', { status: 401 }, { status: 401 });
    await expect(loggedInClient(fake).auth.pairingReply({ pid: EPK, reply: 'r' })).rejects.toThrow(HemUnauthenticatedError);
  });

  // verifies: REQ-AUTH-024, REQ-API-005
  it.each([
    [{ pid: new Uint8Array(16), reply: 'r' }, 'pid'],
    [{ pid: EPK_B64, reply: 'r' }, 'pid'],
    [{ pid: EPK, reply: '' }, 'reply'],
    [{ pid: EPK }, 'reply'],
  ])('refuses %j naming %s with zero fetch calls', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).auth.pairingReply(params as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-AUTH-023
  it('fails on a mobile-mode client before any request', async () => {
    const fake = new FakeFetch();
    const client = loggedInClient(fake, { passphrase: undefined, mobileApproval: true });
    await expect(client.auth.pairingReply({ pid: EPK, reply: 'r' })).rejects.toThrow(HemUnsupportedError);
    expect(fake.requests).toHaveLength(0);
  });
});

describe('auth.identityProof', () => {
  // verifies: REQ-AUTH-025, REQ-AUTH-005, REQ-API-004
  it('posts {epk} with scope auth:ext:pair and returns nonce, mac and eid as bytes', async () => {
    const fake = loginDevice().on('POST', '/api/auth/ext/mac', { body: { nonce: 'AQ==', mac: 'Ag==', eid: 'Aw==' } });
    expect(await loggedInClient(fake).auth.identityProof(EPK)).toEqual({ nonce: Uint8Array.from([1]), mac: Uint8Array.from([2]), eid: Uint8Array.from([3]) });
    expect(loginScopes(fake)).toEqual(['auth:ext:pair']);
    const [request] = operationRequests(fake);
    expect(request?.url.href).toBe('https://my.ence.do/api/auth/ext/mac');
    expect(request?.json()).toEqual({ epk: EPK_B64 });
  });

  // verifies: REQ-AUTH-025
  it("the documented check verifies a fake device's reply with the caller's private key", async () => {
    // A fake device with its own identity key computes the MAC the reference describes.
    const devicePrivate = await importX25519PrivateKey(new Uint8Array(32).fill(0x42));
    const eid = await x25519PublicKey(devicePrivate);
    const nonce = new Uint8Array(32).fill(0x99);
    const fake = loginDevice().on('POST', '/api/auth/ext/mac', async (request) => {
      const epk = base64ToBytes((request.json() as { epk: string }).epk);
      const mac = await hmacSha256(await x25519(devicePrivate, epk), nonce);
      return { body: { nonce: bytesToBase64(nonce), mac: bytesToBase64(mac), eid: bytesToBase64(eid) } };
    });
    // The caller: an ephemeral key pair, the public half sent to the device.
    const callerPrivate = await importX25519PrivateKey(new Uint8Array(32).fill(0x11));
    const proof = await loggedInClient(fake).auth.identityProof(await x25519PublicKey(callerPrivate));
    const expected = await hmacSha256(await x25519(callerPrivate, proof.eid), proof.nonce);
    expect(proof.mac).toEqual(expected);
    expect(proof.eid).toEqual(eid);
  });

  // verifies: REQ-AUTH-025, REQ-API-002
  it.each([
    [500, HemDeviceError, 'low-order'],
    [409, HemDeviceStateError, 'self-test failure state'],
  ] as const)('gives a %i the 1.3.1 meaning', async (status, ErrorClass, phrase) => {
    const fake = loginDevice().on('POST', '/api/auth/ext/mac', { status });
    const error = await loggedInClient(fake).auth.identityProof(EPK).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorClass);
    expect((error as HemDeviceError).status).toBe(status);
    expect((error as Error).message).toContain(phrase);
  });

  // verifies: REQ-AUTH-025, REQ-API-005
  it.each([new Uint8Array(0), new Uint8Array(64), 'AQ=='])('refuses epk %j with zero fetch calls', async (epk) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).auth.identityProof(epk as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('epk');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-AUTH-023
  it('fails on a mobile-mode client before any request', async () => {
    const fake = new FakeFetch();
    const client = loggedInClient(fake, { passphrase: undefined, mobileApproval: true });
    await expect(client.auth.identityProof(EPK)).rejects.toThrow(HemUnsupportedError);
    expect(fake.requests).toHaveLength(0);
  });
});
