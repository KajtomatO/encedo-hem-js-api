// Key update, import and derive (M2; derive redesigned for firmware 1.3.1 in M4): bodies, scopes, validation before sending, error mapping.
import { describe, expect, it } from 'vitest';
import {
  DERIVABLE_KEY_TYPES,
  type DeriveKeyParams,
  HemBadRequestError,
  HemDeviceStateError,
  HemNotFoundError,
  HemOperationFailedError,
  HemProtocolError,
  HemRemoteLockError,
  HemTlsRequiredError,
  HemValidationError,
  IMPORTABLE_KEY_TYPES,
  IMPORT_KEY_MODES,
  IMPORT_PUBKEY_BYTES,
  type ImportKeyParams,
  type ImportableKeyType,
  KEY_TYPES,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';

const KID = '0123456789abcdef0123456789abcdef';
const PEER_KID = 'fedcba9876543210fedcba9876543210';
const NEW_KID = '00112233445566778899aabbccddeeff';
const PUBKEY = Uint8Array.from([0x02, 0xaa, 0xbb]);
/** A compressed P-256 point: the exact length the import takes for SECP256R1 (OAS 5021-5031). */
const P256 = Uint8Array.from([0x02, ...new Uint8Array(32).fill(0xaa)]);
const P256_B64 = 'Aqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq';
/** A public key of the exact length of `type`, filled with 0x02. */
const keyFor = (type: ImportableKeyType): Uint8Array => new Uint8Array(IMPORT_PUBKEY_BYTES[type]).fill(2);
const EXTAID = new TextEncoder().encode('EXTAID-pairing');

describe('keys.update', () => {
  // verifies: REQ-KEY-006
  it('posts {kid, label, descr} with scope keymgmt:upd and resolves on the empty 200', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/update', { status: 200 });
    await expect(loggedInClient(fake).keys.update({ kid: KID.toUpperCase(), label: 'renamed', descr: Uint8Array.from([1, 2]) })).resolves.toBeUndefined();
    expect(loginScopes(fake)).toEqual(['keymgmt:upd']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('POST');
    expect(request?.url.href).toBe('https://my.ence.do/api/keymgmt/update');
    expect(request?.headers['content-type']).toBe('application/json');
    expect(request?.json()).toEqual({ kid: KID, label: 'renamed', descr: 'AQI=' });
  });

  // verifies: REQ-KEY-006
  it.each([
    ['a label only (the description is kept)', { kid: KID, label: 'renamed' }, { kid: KID, label: 'renamed' }],
    ['a description only (the label is kept)', { kid: KID, descr: Uint8Array.from([1, 2]) }, { kid: KID, descr: 'AQI=' }],
    ['an empty description (removed, sent as "")', { kid: KID, descr: new Uint8Array(0) }, { kid: KID, descr: '' }],
    ['a label and an empty description', { kid: KID, label: 'k', descr: new Uint8Array(0) }, { kid: KID, label: 'k', descr: '' }],
    ['undefined fields as absent ones', { kid: KID, label: undefined, descr: Uint8Array.from([1]) }, { kid: KID, descr: 'AQ==' }],
  ])('sends %s as only the fields given', async (_name, params, body) => {
    const fake = loginDevice().on('POST', '/api/keymgmt/update', { status: 200 });
    await loggedInClient(fake).keys.update(params);
    expect(loginScopes(fake)).toEqual(['keymgmt:upd']);
    const [request] = operationRequests(fake);
    expect(request?.json()).toEqual(body);
    expect(Object.keys(request?.json() as object)).toEqual(Object.keys(body));
  });

  // verifies: REQ-KEY-006
  it.each([{ kid: KID }, { kid: KID, label: undefined, descr: undefined }])('refuses %j (neither label nor descr) naming params without any request', async (params) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).keys.update(params).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('params');
    expect((error as HemValidationError).message).toMatch(/label, descr or both/);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-006, REQ-API-005
  it.each([
    [{ kid: KID, label: 'k', descr: 'text' }, 'descr'],
    [{ kid: KID, descr: null }, 'descr'],
    [{ kid: KID, label: 'k', descr: new Uint8Array(129) }, 'descr'],
    [{ kid: KID, label: '', descr: new Uint8Array(0) }, 'label'],
    [{ kid: KID, label: '' }, 'label'],
    [{ kid: KID, label: null, descr: new Uint8Array(1) }, 'label'],
    [{ kid: 'nope', label: 'k', descr: new Uint8Array(0) }, 'kid'],
    [{ label: 'k' }, 'kid'],
  ])('refuses %j naming %s without any request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).keys.update(params as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-014
  it.each([{ label: 'k' }, {}])('refuses a new description starting with EXTAID (with %j), naming descr, without any request', async (extra) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).keys.update({ kid: KID, ...extra, descr: EXTAID }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('descr');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-014
  it('sends a description EXTAI or one with EXTAID after byte 0', async () => {
    const fake = loginDevice().always('POST', '/api/keymgmt/update', { status: 200 });
    const client = loggedInClient(fake);
    await client.keys.update({ kid: KID, descr: new TextEncoder().encode('EXTAI') });
    await client.keys.update({ kid: KID, descr: new TextEncoder().encode('xEXTAID') });
    expect(operationRequests(fake).map((request) => request.json())).toEqual([
      { kid: KID, descr: 'RVhUQUk=' },
      { kid: KID, descr: 'eEVYVEFJRA==' },
    ]);
  });

  // verifies: REQ-KEY-006, REQ-API-002
  it('raises HemNotFoundError for 404 (no record with this key id)', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/update', { status: 404 });
    const error = await loggedInClient(fake).keys.update({ kid: KID, label: 'k' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemNotFoundError);
    expect((error as HemNotFoundError).status).toBe(404);
  });

  // verifies: REQ-KEY-006, REQ-API-002
  it('raises HemDeviceStateError for 409 naming a read-only system record and a pairing record among the causes', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/update', { status: 409 });
    const error = await loggedInClient(fake).keys.update({ kid: KID, descr: new Uint8Array(0) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as HemDeviceStateError).code).toBe('DEVICE_STATE');
    expect((error as HemDeviceStateError).status).toBe(409);
    expect((error as HemDeviceStateError).message).toMatch(/read-only system record \(GENERIC_DER\)/);
    expect((error as HemDeviceStateError).message).toMatch(/paired authenticator record/);
    expect((error as HemDeviceStateError).message).toMatch(/keys\.delete/);
    expect((error as HemDeviceStateError).message).toMatch(/FLS is active/);
    expect((error as HemDeviceStateError).message).toMatch(/key repository is not ready/);
  });

  // verifies: REQ-KEY-006
  it('keeps the remote-lock message of a 503 (HemRemoteLockError)', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/update', { status: 503 });
    const error = await loggedInClient(fake).keys.update({ kid: KID, label: 'k' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemRemoteLockError);
    expect((error as HemRemoteLockError).status).toBe(503);
    expect((error as HemRemoteLockError).message).not.toMatch(/GENERIC_DER|paired authenticator/);
  });

  // verifies: REQ-KEY-006
  it('raises HemOperationFailedError for 406 as a storage error', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/update', { status: 406 });
    const error = await loggedInClient(fake).keys.update({ kid: KID, label: 'k' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemOperationFailedError);
    expect((error as HemOperationFailedError).status).toBe(406);
    expect((error as HemOperationFailedError).message).toMatch(/storage error/);
    expect((error as HemOperationFailedError).message).toMatch(/cleanup of a leftover copy/);
  });
});

describe('keys.import', () => {
  // verifies: REQ-KEY-008
  it('posts {label, pubkey, type} with scope keymgmt:imp and returns the key id in lower case', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/import', { body: { kid: NEW_KID.toUpperCase() } });
    const kid = await loggedInClient(fake).keys.import({ label: 'peer', pubkey: P256, type: 'SECP256R1' });
    expect(kid).toBe(NEW_KID);
    expect(loginScopes(fake)).toEqual(['keymgmt:imp']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('POST');
    expect(request?.url.href).toBe('https://my.ence.do/api/keymgmt/import');
    expect(request?.json()).toEqual({ label: 'peer', pubkey: P256_B64, type: 'SECP256R1', mode: 'ECDH' });
  });

  // verifies: REQ-KEY-008
  it('adds mode and descr when given', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/import', { body: { kid: NEW_KID } });
    await loggedInClient(fake).keys.import({ label: 'peer', pubkey: P256, type: 'SECP256K1', mode: 'ECDH,ExDSA', descr: Uint8Array.from([7]) });
    expect(operationRequests(fake)[0]?.json()).toEqual({ label: 'peer', pubkey: P256_B64, type: 'SECP256K1', mode: 'ECDH,ExDSA', descr: 'Bw==' });
  });

  // verifies: REQ-KEY-008
  it.each(IMPORTABLE_KEY_TYPES)('accepts type %s with a key of its exact length, with mode ECDH by default for SECP* only', async (type) => {
    const fake = loginDevice().on('POST', '/api/keymgmt/import', { body: { kid: NEW_KID } });
    await loggedInClient(fake).keys.import({ label: 'k', pubkey: keyFor(type), type });
    const request = operationRequests(fake)[0];
    const expected: Record<string, unknown> = { label: 'k', pubkey: expect.any(String), type };
    if (type.startsWith('SECP')) expected['mode'] = 'ECDH';
    expect(request?.json()).toEqual(expected);
    expect(atob((request?.json() as { pubkey: string }).pubkey)).toHaveLength(IMPORT_PUBKEY_BYTES[type]);
  });

  // verifies: REQ-KEY-008
  it('takes the exact lengths of the reference (OAS 5021-5031) and sends a 2592-byte MLDSA87 key', async () => {
    expect(IMPORT_PUBKEY_BYTES).toEqual({
      SECP256R1: 33, SECP384R1: 49, SECP521R1: 67, SECP256K1: 33, CURVE25519: 32, CURVE448: 56, ED25519: 32, ED448: 57,
      MLKEM512: 800, MLKEM768: 1184, MLKEM1024: 1568, MLDSA44: 1312, MLDSA65: 1952, MLDSA87: 2592,
    });
    expect(Object.keys(IMPORT_PUBKEY_BYTES).sort()).toEqual([...IMPORTABLE_KEY_TYPES].sort());
    const fake = loginDevice().on('POST', '/api/keymgmt/import', { body: { kid: NEW_KID } });
    await loggedInClient(fake).keys.import({ label: 'k', pubkey: new Uint8Array(2592), type: 'MLDSA87' });
    expect(operationRequests(fake)).toHaveLength(1);
  });

  // verifies: REQ-KEY-008
  it.each(IMPORTABLE_KEY_TYPES)('refuses a %s key one byte short or one byte long, naming pubkey, without any request', async (type) => {
    const fake = loginDevice();
    const client = loggedInClient(fake);
    for (const length of [IMPORT_PUBKEY_BYTES[type] - 1, IMPORT_PUBKEY_BYTES[type] + 1]) {
      const error = await client.keys.import({ label: 'k', pubkey: new Uint8Array(length), type }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HemValidationError);
      expect((error as HemValidationError).parameter).toBe('pubkey');
    }
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-008
  it('sends the caller’s mode for any type (ED25519 gains ECDH); the import modes are the three literals', async () => {
    expect([...IMPORT_KEY_MODES]).toEqual(['ECDH', 'ExDSA', 'ECDH,ExDSA']);
    const fake = loginDevice().always('POST', '/api/keymgmt/import', { body: { kid: NEW_KID } });
    const client = loggedInClient(fake);
    await client.keys.import({ label: 'k', pubkey: keyFor('ED25519'), type: 'ED25519', mode: 'ECDH' });
    await client.keys.import({ label: 'k', pubkey: keyFor('MLKEM768'), type: 'MLKEM768', mode: 'ExDSA' });
    expect(operationRequests(fake).map((r) => (r.json() as { mode?: string }).mode)).toEqual(['ECDH', 'ExDSA']);
  });

  // verifies: REQ-KEY-008, REQ-KEY-014
  it.each(['HPKE', 'ECDH_RAW', 'ECDH_RAW,ExDSA', 'ExDSA,ECDH'])('refuses mode %s, naming mode, without any request', async (mode) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).keys.import({ label: 'k', pubkey: P256, type: 'SECP256R1', mode } as unknown as ImportKeyParams).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('mode');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-014
  it('refuses a description starting with EXTAID and sends one with EXTAID later', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/import', { body: { kid: NEW_KID } });
    const client = loggedInClient(fake);
    const error = await client.keys.import({ label: 'k', pubkey: keyFor('CURVE25519'), type: 'CURVE25519', descr: EXTAID }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('descr');
    expect(fake.requests).toHaveLength(0);
    await client.keys.import({ label: 'k', pubkey: keyFor('CURVE25519'), type: 'CURVE25519', descr: new TextEncoder().encode('xEXTAID') });
    expect(operationRequests(fake)).toHaveLength(1);
  });

  // verifies: REQ-KEY-008
  it('lists exactly the asymmetric creatable types as importable', () => {
    const symmetric = KEY_TYPES.filter((type) => type.startsWith('SHA') || type.startsWith('AES'));
    expect([...IMPORTABLE_KEY_TYPES].sort()).toEqual(KEY_TYPES.filter((type) => !symmetric.includes(type)).sort());
  });

  // verifies: REQ-KEY-008, REQ-API-005, REQ-API-019
  it.each([
    [{ label: 'k', pubkey: PUBKEY, type: 'AES256' }, 'type'],
    [{ label: 'k', pubkey: PUBKEY, type: 'SHA2-256' }, 'type'],
    [{ label: 'k', pubkey: PUBKEY, type: 'SHA1' }, 'type'],
    [{ label: 'k', pubkey: PUBKEY, type: 'secp256r1' }, 'type'],
    [{ label: 'k', pubkey: new Uint8Array(0), type: 'ED25519' }, 'pubkey'],
    [{ label: 'k', pubkey: 'AQID', type: 'ED25519' }, 'pubkey'],
    [{ label: 'k', pubkey: PUBKEY, type: 'SECP256R1' }, 'pubkey'],
    [{ label: 'k', pubkey: P256, type: 'SECP256R1', mode: 'ExDSA,ECDH' }, 'mode'],
    [{ label: 'x'.repeat(65), pubkey: P256, type: 'ED25519' }, 'label'],
    [{ label: 'k', pubkey: keyFor('ED25519'), type: 'ED25519', descr: new Uint8Array(129) }, 'descr'],
    [{ label: 'k', pubkey: keyFor('ED25519'), type: 'ED25519', descr: new Uint8Array(0) }, 'descr'],
  ])('refuses %j naming %s without any request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).keys.import(params as unknown as ImportKeyParams).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-008, REQ-API-002
  it('raises HemDeviceStateError for 409 with a message naming a key already stored among the causes (OAS 5114-5118)', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/import', { status: 409 });
    const error = await loggedInClient(fake).keys.import({ label: 'k', pubkey: keyFor('ED25519'), type: 'ED25519' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as HemDeviceStateError).message).toMatch(/already stored/);
    expect((error as HemDeviceStateError).status).toBe(409);
    expect((error as HemDeviceStateError).operation).toBe('keys.import');
  });

  // verifies: REQ-KEY-008, REQ-API-002
  it('keeps the plain remote-lock message for a 503 (OAS 5129, 9118-9119), not the 409 causes', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/import', { status: 503 });
    const error = await loggedInClient(fake).keys.import({ label: 'k', pubkey: keyFor('ED25519'), type: 'ED25519' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemRemoteLockError);
    expect((error as HemRemoteLockError).code).toBe('REMOTE_LOCK');
    expect((error as HemRemoteLockError).status).toBe(503);
    expect((error as HemRemoteLockError).message).not.toMatch(/already stored|storage is full/);
  });

  // verifies: REQ-KEY-008
  it('raises HemBadRequestError for 400 (a key the device refuses) and a plain HemOperationFailedError for 406', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/import', { status: 400 }, { status: 406 });
    const client = loggedInClient(fake);
    const refused = await client.keys.import({ label: 'k', pubkey: new Uint8Array(32), type: 'CURVE25519' }).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(HemBadRequestError);
    expect((refused as HemBadRequestError).message).toMatch(/public-key check/);
    const failed = await client.keys.import({ label: 'k', pubkey: keyFor('CURVE25519'), type: 'CURVE25519' }).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(HemOperationFailedError);
    // The 1.2.2 re-message of a 406 (duplicate, wrong length, unknown type) is gone.
    expect((failed as HemOperationFailedError).message).not.toMatch(/duplicate|wrong key length|unknown type/);
  });

  it('rejects a reply without a valid key id', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/import', { body: { kid: 'xyz' } });
    await expect(loggedInClient(fake).keys.import({ label: 'k', pubkey: keyFor('ED25519'), type: 'ED25519' })).rejects.toThrow(HemProtocolError);
  });
});

describe('keys.derive', () => {
  // verifies: REQ-KEY-009
  it('posts {kid, label, type, ext_kid} with scope keymgmt:gen and returns the new key id', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { body: { kid: NEW_KID } });
    const kid = await loggedInClient(fake).keys.derive({ kid: KID.toUpperCase(), label: 'shared', type: 'AES256', peer: { extKid: PEER_KID.toUpperCase() } });
    expect(kid).toBe(NEW_KID);
    expect(loginScopes(fake)).toEqual(['keymgmt:gen']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('POST');
    expect(request?.url.href).toBe('https://my.ence.do/api/keymgmt/derive');
    expect(request?.json()).toEqual({ kid: KID, label: 'shared', type: 'AES256', ext_kid: PEER_KID });
  });

  // verifies: REQ-KEY-009
  it('sends a raw peer as pubkey (base64), plus mode and descr when given', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { body: { kid: NEW_KID } });
    await loggedInClient(fake).keys.derive({ kid: KID, label: 's', type: 'SECP256R1', peer: { pubkey: PUBKEY }, mode: 'ExDSA', descr: Uint8Array.from([9]) });
    expect(operationRequests(fake)[0]?.json()).toEqual({ kid: KID, label: 's', type: 'SECP256R1', pubkey: 'Aqq7', mode: 'ExDSA', descr: 'CQ==' });
  });

  // verifies: REQ-KEY-009
  it.each(DERIVABLE_KEY_TYPES)('accepts target type %s, with mode ECDH by default for SECP* only', async (type) => {
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { body: { kid: NEW_KID } });
    await loggedInClient(fake).keys.derive({ kid: KID, label: 'k', type, peer: { extKid: PEER_KID } });
    const expected: Record<string, string> = { kid: KID, label: 'k', type, ext_kid: PEER_KID };
    if (type.startsWith('SECP')) expected['mode'] = 'ECDH';
    expect(operationRequests(fake)[0]?.json()).toEqual(expected);
  });

  // verifies: REQ-KEY-009
  it('lists exactly the 18 creatable types without MLKEM* and MLDSA* as derivable, SHA1 included', () => {
    expect([...DERIVABLE_KEY_TYPES]).toEqual(KEY_TYPES.filter((type) => !type.startsWith('MLKEM') && !type.startsWith('MLDSA')));
    expect(DERIVABLE_KEY_TYPES).toHaveLength(18);
    expect(DERIVABLE_KEY_TYPES).toContain('SHA1');
  });

  // verifies: REQ-KEY-009
  it.each(DERIVABLE_KEY_TYPES)('derives target %s from an HMAC parent with no peer member, mode ECDH by default for SECP* only', async (type) => {
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { body: { kid: NEW_KID } });
    const kid = await loggedInClient(fake).keys.derive({ kid: KID, label: 'child', type });
    expect(kid).toBe(NEW_KID);
    expect(loginScopes(fake)).toEqual(['keymgmt:gen']);
    const expected: Record<string, string> = { kid: KID, label: 'child', type };
    if (type.startsWith('SECP')) expected['mode'] = 'ECDH';
    const body = operationRequests(fake)[0]?.json() as Record<string, unknown>;
    expect(body).toEqual(expected);
    expect('ext_kid' in body || 'pubkey' in body).toBe(false);
  });

  // verifies: REQ-KEY-009, REQ-API-019
  it('sends hkdf_salt (base64) last, with a peer and without; a peer given as undefined is no peer', async () => {
    const fake = loginDevice().always('POST', '/api/keymgmt/derive', { body: { kid: NEW_KID } });
    const client = loggedInClient(fake);
    await client.keys.derive({ kid: KID, label: 's', type: 'AES256', peer: { pubkey: PUBKEY }, mode: 'ECDH', descr: Uint8Array.from([9]), hkdfSalt: new TextEncoder().encode('salt') });
    await client.keys.derive({ kid: KID, label: 'tenant-42', type: 'SHA2-256', peer: undefined, hkdfSalt: new TextEncoder().encode('tenant-42') });
    const [first, second] = operationRequests(fake);
    expect(first?.json()).toEqual({ kid: KID, label: 's', type: 'AES256', pubkey: 'Aqq7', mode: 'ECDH', descr: 'CQ==', hkdf_salt: 'c2FsdA==' });
    expect(Object.keys(first?.json() as object).at(-1)).toBe('hkdf_salt');
    // The OAS hmacParent example (OAS 5214-5220).
    expect(second?.json()).toEqual({ kid: KID, label: 'tenant-42', type: 'SHA2-256', hkdf_salt: 'dGVuYW50LTQy' });
  });

  // verifies: REQ-KEY-009, REQ-API-005
  it('sends the bounds: a 67-byte peer, a 1-byte and a 128-byte salt', async () => {
    const fake = loginDevice().always('POST', '/api/keymgmt/derive', { body: { kid: NEW_KID } });
    const client = loggedInClient(fake);
    const p521 = Uint8Array.from([0x02, ...new Uint8Array(66).fill(1)]);
    await client.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { pubkey: p521 }, hkdfSalt: new Uint8Array(128).fill(7) });
    await client.keys.derive({ kid: KID, label: 'k', type: 'SHA1', hkdfSalt: Uint8Array.from([1]) });
    const [first, second] = operationRequests(fake).map((r) => r.json() as { pubkey?: string; hkdf_salt: string });
    expect(atob(first?.pubkey ?? '')).toHaveLength(67);
    expect(atob(first?.hkdf_salt ?? '')).toHaveLength(128);
    expect(second?.hkdf_salt).toBe('AQ==');
  });

  // verifies: REQ-KEY-014
  it('refuses a description starting with EXTAID, naming descr, without any request', async () => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: PEER_KID }, descr: EXTAID }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('descr');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-009
  it('takes the six create modes; HPKE only for a NIST or X25519 / X448 target', async () => {
    const fake = loginDevice().always('POST', '/api/keymgmt/derive', { body: { kid: NEW_KID } });
    const client = loggedInClient(fake);
    await client.keys.derive({ kid: KID, label: 'k', type: 'CURVE25519', peer: { extKid: PEER_KID }, mode: 'HPKE' });
    await client.keys.derive({ kid: KID, label: 'k', type: 'SECP256R1', peer: { extKid: PEER_KID }, mode: 'ECDH_RAW,ExDSA' });
    expect(operationRequests(fake).map((r) => (r.json() as { mode: string }).mode)).toEqual(['HPKE', 'ECDH_RAW,ExDSA']);
    const error = await client.keys.derive({ kid: KID, label: 'k', type: 'SECP256K1', peer: { extKid: PEER_KID }, mode: 'HPKE' }).catch((e: unknown) => e);
    expect((error as HemValidationError).parameter).toBe('mode');
    expect(operationRequests(fake)).toHaveLength(2);
  });

  // verifies: REQ-KEY-009, REQ-API-005, REQ-API-019
  it.each([
    [{ kid: KID, label: 'k', type: 'AES256', peer: { extKid: PEER_KID, pubkey: PUBKEY } }, 'peer'],
    [{ kid: KID, label: 'k', type: 'AES256', peer: {} }, 'peer'],
    [{ kid: KID, label: 'k', type: 'AES256', peer: null }, 'peer'],
    [{ kid: KID, label: 'k', type: 'AES256', peer: { extKid: 'short' } }, 'peer.extKid'],
    [{ kid: KID, label: 'k', type: 'AES256', peer: { pubkey: new Uint8Array(0) } }, 'peer.pubkey'],
    [{ kid: KID, label: 'k', type: 'AES256', peer: { pubkey: new Uint8Array(68).fill(2) } }, 'peer.pubkey'],
    [{ kid: KID, label: 'k', type: 'AES256', peer: { pubkey: 'Aqq7' } }, 'peer.pubkey'],
    [{ kid: KID, label: 'k', type: 'AES256', hkdfSalt: new Uint8Array(0) }, 'hkdfSalt'],
    [{ kid: KID, label: 'k', type: 'AES256', hkdfSalt: new Uint8Array(129) }, 'hkdfSalt'],
    [{ kid: KID, label: 'k', type: 'AES256', hkdfSalt: 'c2FsdA==' }, 'hkdfSalt'],
    [{ kid: KID, label: 'k', type: 'AES256', hkdfSalt: null }, 'hkdfSalt'],
    [{ kid: KID, label: 'k', type: 'MLKEM512' }, 'type'],
    [{ kid: KID, label: 'k', type: 'CURVE25519', mode: 'HPKE ' }, 'mode'],
    [{ kid: KID, label: 'k', type: 'AES256', mode: 'HPKE' }, 'mode'],
    [{ kid: KID, label: 'k', type: 'SHA1', mode: 'HPKE' }, 'mode'],
    [{ kid: KID, label: 'k', type: 'ED25519', mode: 'HPKE' }, 'mode'],
    [{ kid: KID, label: 'k', type: 'MLKEM768', peer: { extKid: PEER_KID } }, 'type'],
    [{ kid: KID, label: 'k', type: 'MLDSA44', peer: { extKid: PEER_KID } }, 'type'],
    [{ kid: KID, label: 'k', type: 'aes256', peer: { extKid: PEER_KID } }, 'type'],
    [{ kid: KID, label: 'k', type: 'AES256', peer: { extKid: PEER_KID }, mode: 'ecdh' }, 'mode'],
    [{ kid: 'x', label: 'k', type: 'AES256', peer: { extKid: PEER_KID } }, 'kid'],
    [{ kid: KID, label: '', type: 'AES256', peer: { extKid: PEER_KID } }, 'label'],
    [{ kid: KID, label: 'k', type: 'AES256', peer: { extKid: PEER_KID }, descr: new Uint8Array(0) }, 'descr'],
    [{ kid: KID, label: 'k', type: 'AES256', peer: { extKid: PEER_KID }, descr: new Uint8Array(129) }, 'descr'],
  ])('refuses %j naming %s without any request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).keys.derive(params as unknown as DeriveKeyParams).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-009
  it('raises HemProtocolError when the device echoes the source key id (nothing was derived)', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { body: { kid: KID.toUpperCase() } });
    const error = await loggedInClient(fake).keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: PEER_KID } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as HemProtocolError).message).toMatch(/source key id/);
  });

  // verifies: REQ-KEY-009, REQ-API-002
  it('raises HemOperationFailedError for 406, naming an unknown or unsuitable parent or peer', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { status: 406 });
    const error = await loggedInClient(fake).keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: PEER_KID } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemOperationFailedError);
    expect((error as HemOperationFailedError).status).toBe(406);
    expect((error as HemOperationFailedError).message).toMatch(/parent or the peer is unknown or unsuitable/);
    expect((error as HemOperationFailedError).message).toMatch(/HPKE-only/);
    expect((error as HemOperationFailedError).message).toMatch(/not an HMAC SHA2/);
  });

  // verifies: REQ-KEY-009, REQ-API-002
  it('raises HemDeviceStateError for 409, naming a key already derived among the causes', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { status: 409 });
    const error = await loggedInClient(fake).keys.derive({ kid: KID, label: 'k', type: 'SHA2-256' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as HemDeviceStateError).status).toBe(409);
    expect((error as HemDeviceStateError).message).toMatch(/derived key is already stored/);
    expect((error as HemDeviceStateError).message).toMatch(/storage is full/);
    expect((error as HemDeviceStateError).message).toMatch(/FLS is active/);
    expect(operationRequests(fake)).toHaveLength(1);
  });

  // verifies: REQ-KEY-009
  it('keeps the message of a 503 remote lock and of a 400', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { status: 503 }).on('POST', '/api/keymgmt/derive', { status: 400 });
    const client = loggedInClient(fake);
    const locked = await client.keys.derive({ kid: KID, label: 'k', type: 'AES256' }).catch((e: unknown) => e);
    expect(locked).toBeInstanceOf(HemRemoteLockError);
    expect((locked as HemRemoteLockError).message).not.toMatch(/already stored/);
    const refused = await client.keys.derive({ kid: KID, label: 'k', type: 'AES256' }).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(HemBadRequestError);
    expect((refused as HemBadRequestError).message).not.toMatch(/already stored|unsuitable/);
  });
});

describe('update, import and derive over plain HTTP', () => {
  // verifies: REQ-NET-003
  it('are refused before any request', async () => {
    const fake = loginDevice();
    const client = loggedInClient(fake, { url: 'http://192.168.7.1' });
    await expect(client.keys.update({ kid: KID, label: 'k' })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.keys.import({ label: 'k', pubkey: keyFor('ED25519'), type: 'ED25519' })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: PEER_KID } })).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });
});
