import { describe, expect, it } from 'vitest';
import {
  HPKE_KEY_TYPES,
  HemClient,
  HemDeviceStateError,
  HemForbiddenError,
  HemNotFoundError,
  HemOperationFailedError,
  HemProtocolError,
  HemTlsRequiredError,
  HemValidationError,
  KEY_MODES,
  KEY_TYPES,
  type KeyMode,
  type KeyType,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { loginVector as v } from '../support/vectors.js';

const KID = '0123456789abcdef0123456789abcdef';

describe('keys.create', () => {
  // verifies: REQ-KEY-001
  it('posts {label, type} with scope keymgmt:gen and returns the key id', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/create', { body: { kid: KID } });
    const kid = await loggedInClient(fake).keys.create({ label: 'root key', type: 'AES256' });

    expect(kid).toBe(KID);
    expect(loginScopes(fake)).toEqual(['keymgmt:gen']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('POST');
    expect(request?.url.href).toBe('https://my.ence.do/api/keymgmt/create');
    expect(Object.keys(request?.headers ?? {}).sort()).toEqual(['authorization', 'content-type']);
    expect(request?.headers['content-type']).toBe('application/json');
    expect(request?.text()).toBe('{"label":"root key","type":"AES256"}');
  });

  // verifies: REQ-KEY-001, REQ-API-004
  it('adds mode and descr (standard base64) when given', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/create', { body: { kid: KID.toUpperCase() } });
    const kid = await loggedInClient(fake).keys.create({
      label: 'signer',
      type: 'SECP256R1',
      mode: 'ECDH,ExDSA',
      descr: Uint8Array.from([0xfb, 0xff, 0xbf, 0x00]),
    });
    expect(kid).toBe(KID);
    expect(operationRequests(fake)[0]?.json()).toEqual({ label: 'signer', type: 'SECP256R1', mode: 'ECDH,ExDSA', descr: '+/+/AA==' });
  });

  // verifies: REQ-KEY-001
  it.each(KEY_TYPES)('accepts type %s, with mode ECDH by default for SECP* only', async (type) => {
    const fake = loginDevice().on('POST', '/api/keymgmt/create', { body: { kid: KID } });
    await loggedInClient(fake).keys.create({ label: 'k', type });
    const expected: Record<string, string> = { label: 'k', type };
    if (type.startsWith('SECP')) expected['mode'] = 'ECDH';
    expect(operationRequests(fake)[0]?.json()).toEqual(expected);
  });

  // verifies: REQ-KEY-001
  it('has the 24 type names of the reference, SHA1 included, and the six mode literals', () => {
    // OAS 11417-11420, 11485-11497.
    expect([...KEY_TYPES].sort()).toEqual(
      [
        'SECP256R1', 'SECP384R1', 'SECP521R1', 'SECP256K1', 'CURVE25519', 'CURVE448', 'ED25519', 'ED448', 'MLKEM512', 'MLKEM768', 'MLKEM1024',
        'MLDSA44', 'MLDSA65', 'MLDSA87', 'SHA2-256', 'SHA2-384', 'SHA2-512', 'SHA3-256', 'SHA3-384', 'SHA3-512', 'SHA1', 'AES128', 'AES192', 'AES256',
      ].sort(),
    );
    expect([...KEY_MODES]).toEqual(['ECDH', 'ExDSA', 'ECDH,ExDSA', 'ECDH_RAW', 'ECDH_RAW,ExDSA', 'HPKE']);
    expect([...HPKE_KEY_TYPES]).toEqual(['SECP256R1', 'SECP384R1', 'SECP521R1', 'CURVE25519', 'CURVE448', 'MLKEM512', 'MLKEM768', 'MLKEM1024']);
  });

  // verifies: REQ-KEY-001
  it('sends the caller’s mode for every type it is given for: all 24 types × the six modes (HPKE only for the HPKE types)', async () => {
    const fake = loginDevice().always('POST', '/api/keymgmt/create', { body: { kid: KID } });
    const client = loggedInClient(fake);
    const sent: { type: KeyType; mode: KeyMode }[] = [];
    for (const type of KEY_TYPES) {
      for (const mode of KEY_MODES) {
        if (mode === 'HPKE' && !(HPKE_KEY_TYPES as readonly string[]).includes(type)) continue;
        await client.keys.create({ label: 'k', type, mode });
        sent.push({ type, mode });
      }
    }
    expect(sent).toHaveLength(24 * 5 + 8);
    expect(operationRequests(fake).map((r) => r.json())).toEqual(sent.map(({ type, mode }) => ({ label: 'k', type, mode })));
  });

  // verifies: REQ-KEY-001
  it.each(KEY_TYPES.filter((type) => !(HPKE_KEY_TYPES as readonly string[]).includes(type)))('refuses mode HPKE for %s with HemValidationError and no request', async (type) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).keys.create({ label: 'k', type, mode: 'HPKE' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('mode');
    expect((error as HemValidationError).message).toMatch(/HPKE/);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-001
  it('raises HemDeviceStateError for 409 (the user part of the key storage is full)', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/create', { status: 409 });
    await expect(loggedInClient(fake).keys.create({ label: 'k', type: 'AES256' })).rejects.toThrow(HemDeviceStateError);
  });

  // verifies: REQ-KEY-001
  it('keeps an explicit mode of a SECP* key', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/create', { body: { kid: KID } });
    await loggedInClient(fake).keys.create({ label: 'k', type: 'SECP521R1', mode: 'ExDSA' });
    expect(operationRequests(fake)[0]?.json()).toEqual({ label: 'k', type: 'SECP521R1', mode: 'ExDSA' });
  });

  // verifies: REQ-KEY-001, REQ-API-005, REQ-API-019
  it.each([
    [{ label: 'k', type: 'AES512' }, 'type'],
    [{ label: 'k', type: 'aes256' }, 'type'],
    [{ label: 'k', type: 'SECP256R1', mode: 'ExDSA,ECDH' }, 'mode'],
    [{ label: 'k', type: 'SECP256R1', mode: 'ecdh' }, 'mode'],
    [{ label: 'k', type: 'SECP256R1', mode: 'ECDH,ECDH_RAW' }, 'mode'],
    [{ label: 'k', type: 'SECP256R1', mode: 'ExDSA,ECDH_RAW' }, 'mode'],
    [{ label: 'k', type: 'SECP256R1', mode: '' }, 'mode'],
    [{ label: 'k', type: 'GENERIC_DER' }, 'type'],
    [{ label: '', type: 'AES256' }, 'label'],
    [{ label: 'x'.repeat(65), type: 'AES256' }, 'label'],
    [{ label: 'naïve', type: 'AES256' }, 'label'],
    [{ label: 'k', type: 'AES256', descr: new Uint8Array(129) }, 'descr'],
    [{ label: 'k', type: 'AES256', descr: new Uint8Array(0) }, 'descr'],
  ])('rejects %j with HemValidationError naming %s, without any request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).keys.create(params as { label: string; type: KeyType }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-API-005
  it('accepts a 64-character label and a 128-byte description', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/create', { body: { kid: KID } });
    await loggedInClient(fake).keys.create({ label: 'L'.repeat(64), type: 'AES256', descr: new Uint8Array(128) });
    expect(operationRequests(fake)).toHaveLength(1);
  });

  // verifies: REQ-KEY-014
  it('refuses a description starting with EXTAID, naming descr, with no request', async () => {
    const fake = loginDevice();
    const extaid = new TextEncoder().encode('EXTAID0123');
    const error = await loggedInClient(fake).keys.create({ label: 'k', type: 'CURVE25519', descr: extaid }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('descr');
    expect((error as HemValidationError).message).toMatch(/EXTAID/);
    expect(await loggedInClient(fake).keys.create({ label: 'k', type: 'AES256', descr: new TextEncoder().encode('EXTAID') }).catch((e: unknown) => e)).toBeInstanceOf(HemValidationError);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-014
  it('sends EXTAI and a description with EXTAID after byte 0', async () => {
    const fake = loginDevice().always('POST', '/api/keymgmt/create', { body: { kid: KID } });
    const client = loggedInClient(fake);
    await client.keys.create({ label: 'k', type: 'AES256', descr: new TextEncoder().encode('EXTAI') });
    await client.keys.create({ label: 'k', type: 'AES256', descr: new TextEncoder().encode('xEXTAID') });
    expect(operationRequests(fake).map((r) => (r.json() as { descr: string }).descr)).toEqual(['RVhUQUk=', 'eEVYVEFJRA==']);
  });

  // verifies: REQ-API-019
  it('refuses an empty description naming it, with no request: omitting it is the way to say none', async () => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).keys.create({ label: 'k', type: 'AES256', descr: new Uint8Array(0) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).message).toMatch(/descr.*empty.*omit/);
    expect(fake.requests).toHaveLength(0);
  });

  it('rejects a reply without a valid key id', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/create', { body: { kid: 'xyz' } });
    await expect(loggedInClient(fake).keys.create({ label: 'k', type: 'AES256' })).rejects.toThrow(HemProtocolError);
  });
});

describe('keys.get', () => {
  // verifies: REQ-KEY-002, REQ-AUTH-005, REQ-API-005
  it('uses scope keymgmt:use:<kid> with the key id in lower case, also when given in upper case', async () => {
    const fake = loginDevice().always('GET', `/api/keymgmt/get/${KID}`, { body: { updated: 1700000000 } });
    const client = loggedInClient(fake);
    await client.keys.get(KID.toUpperCase());
    await client.keys.get(KID);
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    const requests = operationRequests(fake);
    expect(requests.map((r) => r.url.href)).toEqual([`https://my.ence.do/api/keymgmt/get/${KID}`, `https://my.ence.do/api/keymgmt/get/${KID}`]);
    expect(requests[0]?.method).toBe('GET');
    expect(Object.keys(requests[0]?.headers ?? {})).toEqual(['authorization']);
    expect(requests[0]?.body).toBeUndefined();
  });

  // verifies: REQ-KEY-002, REQ-KEY-005
  it('returns updated, and created, type, label, descr, pubkey and der (bytes) when present', async () => {
    const fake = loginDevice()
      .on('GET', `/api/keymgmt/get/${KID}`, { body: { updated: 1700000001 } }, { body: { created: 6, updated: 7, type: 'SECP256R1', label: 'l', pubkey: 'AgEC', der: 'MAA=', descr: 'aGk=', extra: true } });
    const client = loggedInClient(fake);
    expect(await client.keys.get(KID)).toEqual({ updated: 1700000001 });
    expect(await client.keys.get(KID)).toEqual({
      created: 6,
      updated: 7,
      type: { raw: 'SECP256R1', flags: [], algorithm: 'SECP256R1', unknown: [] },
      label: 'l',
      pubkey: Uint8Array.from([2, 1, 2]),
      der: Uint8Array.from([0x30, 0]),
      descr: Uint8Array.from([0x68, 0x69]),
    });
  });

  // verifies: REQ-KEY-002, REQ-KEY-005
  it('maps the three reference examples: a P-256 pair, the TLS certificate record and an AES key (OAS 4587-4612)', async () => {
    const pair = { created: 1794823000, type: 'ATT,PKEY,ECDH,ExDSA,SECP256R1', label: 'k1', descr: 'aGVsbG8=', updated: 1794823000, pubkey: 'A3k1Zm9vYmFyYmF6cXV4cXV1eHh5enp5MTIzNDU2Nzg5' };
    const der = 'MIIBlTCCATygAwIBAgIUWIxeARXMuL1zzl7p/2G64FKZtwAw';
    const cert = { created: 1794822410, type: 'CERT,GENERIC_DER', label: 'TLS Certificate', descr: 'RE5TOm15LmVuY2UuZG8=', updated: 1794822410, der };
    const aes = { created: 1794823050, type: 'ATT,AES256', label: 'data key', updated: 1794823050 };
    const fake = loginDevice().on('GET', `/api/keymgmt/get/${KID}`, { body: pair }, { body: cert }, { body: aes });
    const client = loggedInClient(fake);
    const p256 = await client.keys.get(KID);
    expect(p256).toMatchObject({ created: 1794823000, updated: 1794823000, label: 'k1', descr: new TextEncoder().encode('hello') });
    expect(p256.type).toEqual({ raw: 'ATT,PKEY,ECDH,ExDSA,SECP256R1', flags: ['ATT', 'PKEY', 'ECDH', 'ExDSA'], algorithm: 'SECP256R1', unknown: [] });
    expect(p256.pubkey).toHaveLength(33);
    expect(p256.der).toBeUndefined();
    const certificate = await client.keys.get(KID);
    expect(certificate).toMatchObject({ label: 'TLS Certificate', descr: new TextEncoder().encode('DNS:my.ence.do') });
    expect(certificate.type).toEqual({ raw: 'CERT,GENERIC_DER', flags: ['CERT'], algorithm: 'GENERIC_DER', unknown: [] });
    expect(certificate.der?.[0]).toBe(0x30);
    expect(certificate.pubkey).toBeUndefined();
    const key = await client.keys.get(KID);
    expect(key).toEqual({ created: 1794823050, updated: 1794823050, label: 'data key', type: { raw: 'ATT,AES256', flags: ['ATT'], algorithm: 'AES256', unknown: [] } });
  });

  // verifies: REQ-KEY-002, REQ-API-002
  it('raises HemNotFoundError for 404 (no record with this key id)', async () => {
    const fake = loginDevice().on('GET', `/api/keymgmt/get/${KID}`, { status: 404 });
    const error = await loggedInClient(fake).keys.get(KID).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemNotFoundError);
    expect((error as HemNotFoundError).code).toBe('NOT_FOUND');
  });

  // verifies: REQ-KEY-002
  it('raises HemOperationFailedError for 406 with a message naming a storage read error', async () => {
    const fake = loginDevice().on('GET', `/api/keymgmt/get/${KID}`, { status: 406 });
    const error = await loggedInClient(fake).keys.get(KID).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemOperationFailedError);
    expect((error as HemOperationFailedError).status).toBe(406);
    expect((error as HemOperationFailedError).message).toMatch(/storage read error/);
    expect((error as HemOperationFailedError).message).not.toMatch(/not found/);
  });

  // verifies: REQ-API-005
  it.each(['', 'xyz', `${KID}0`, `${KID.slice(0, 31)}g`])('rejects key id %j with HemValidationError and no request', async (kid) => {
    const fake = loginDevice();
    await expect(loggedInClient(fake).keys.get(kid)).rejects.toThrow(HemValidationError);
    expect(fake.requests).toHaveLength(0);
  });
});

describe('key operations and roles', () => {
  // verifies: REQ-AUTH-010
  it('passes a master session’s 403 through as HemForbiddenError', async () => {
    const fake = loginDevice('M').on('POST', '/api/keymgmt/create', { status: 403 }).on('GET', `/api/keymgmt/get/${KID}`, { status: 403 });
    const client = loggedInClient(fake);
    await expect(client.keys.create({ label: 'k', type: 'AES256' })).rejects.toThrow(HemForbiddenError);
    await expect(client.keys.get(KID)).rejects.toThrow(HemForbiddenError);
    expect(client.auth.role).toEqual({ kind: 'master' });
  });
});

describe('key operations over plain HTTP', () => {
  // verifies: REQ-NET-003
  it('raise HemTlsRequiredError with zero fetch calls, not even a login', async () => {
    const fake = new FakeFetch();
    const client = new HemClient({ url: 'http://192.168.7.1', fetch: fake.fetch, passphrase: v.passphrase, checkinRelay: null });
    await expect(client.keys.create({ label: 'k', type: 'AES256' })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.keys.get(KID)).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });
});
