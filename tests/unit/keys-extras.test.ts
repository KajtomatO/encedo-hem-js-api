// Key-management extras of firmware 1.3.1: the listing with public keys, the
// search filters `type` / `mode` and `return_pubkey`, and the record-returning
// create and derive (OAS 4331-4545, 4823-4838, 5225-5239, 11388-11395).
import { describe, expect, it } from 'vitest';
import { HemClient, HemDeviceStateError, HemProtocolError, HemTlsRequiredError, HemValidationError, KEY_MODES, KEY_TYPES, type KeyMode, type KeyType } from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { loginVector as v } from '../support/vectors.js';

const KID = '0123456789abcdef0123456789abcdef';
const NEW_KID = '00112233445566778899aabbccddeeff';
const kid = (n: number): string => n.toString(16).padStart(32, '0');
const P256 = Uint8Array.from([2, ...new Uint8Array(32).fill(0x11)]);
const MLKEM768 = new Uint8Array(1184).fill(0x22);
const b64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const entry = (n: number, type = 'ATT,PKEY,ECDH,ExDSA,SECP256R1', pubkey?: Uint8Array) => ({
  kid: kid(n),
  created: 1794823000 + n,
  updated: 1794823000 + n,
  type,
  label: `k${n}`,
  ...(pubkey === undefined ? {} : { pubkey: b64(pubkey) }),
});
/** A 1.3.1 envelope (OAS 11332-11361); `listed` is the slot count. */
const envelope = (offset: number, total: number, list: unknown[]) => ({ offset, deleted: 0, invalid: 0, total, listed: list.length, list });
const SEARCH = Uint8Array.from([1, 2, 3]);

describe('keys.list with public keys', () => {
  // verifies: REQ-KEY-010
  it('requests /list/{offset}/{limit}/pubkey with scope keymgmt:list: offset 0 and limit 15 by default, the caller’s values when given', async () => {
    const fake = loginDevice().always('GET', /^\/api\/keymgmt\/list/, { body: envelope(0, 0, []) });
    const client = loggedInClient(fake);
    await client.keys.list({ withPubkey: true });
    await client.keys.list({ withPubkey: true, offset: 7 });
    await client.keys.list({ withPubkey: true, offset: 7, count: 5 });
    await client.keys.list({ withPubkey: true, count: 1 });
    await client.keys.list({ withPubkey: true, offset: 999_999_999, count: 15 });
    expect(operationRequests(fake).map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /api/keymgmt/list/0/15/pubkey',
      'GET /api/keymgmt/list/7/15/pubkey',
      'GET /api/keymgmt/list/7/5/pubkey',
      'GET /api/keymgmt/list/0/1/pubkey',
      'GET /api/keymgmt/list/999999999/15/pubkey',
    ]);
    expect(loginScopes(fake)).toEqual(['keymgmt:list']);
    for (const request of operationRequests(fake)) expect(request.body).toBeUndefined();
  });

  // verifies: REQ-KEY-010
  it('keeps the paths of the plain listing without the option or with withPubkey: false', async () => {
    const fake = loginDevice().always('GET', /^\/api\/keymgmt\/list/, { body: envelope(0, 0, []) });
    const client = loggedInClient(fake);
    await client.keys.list();
    await client.keys.list({ withPubkey: false });
    await client.keys.list({ offset: 3, withPubkey: false });
    await client.keys.list({ offset: 3, count: 4, withPubkey: undefined });
    expect(operationRequests(fake).map((r) => r.path)).toEqual(['/api/keymgmt/list', '/api/keymgmt/list', '/api/keymgmt/list/3', '/api/keymgmt/list/3/4']);
  });

  // verifies: REQ-KEY-010
  it('reads each entry’s pubkey as bytes when the reply has one; entries without one have none', async () => {
    const fake = loginDevice().on('GET', '/api/keymgmt/list/0/15/pubkey', {
      body: envelope(0, 4, [entry(1, 'ATT,PKEY,ECDH,ExDSA,SECP256R1', P256), entry(2, 'ATT,AES256'), entry(3, 'ATT,PKEY,PQC,MLKEM768', MLKEM768), entry(4, 'CERT,GENERIC_DER')]),
    });
    const page = await loggedInClient(fake).keys.list({ withPubkey: true });
    expect(page.keys.map((k) => k.pubkey)).toEqual([P256, undefined, MLKEM768, undefined]);
    expect('pubkey' in (page.keys[1] as object)).toBe(false);
    expect(page.keys[0]?.type.algorithm).toBe('SECP256R1');
  });

  // verifies: REQ-KEY-010
  it('takes a reply without public keys (policy pubkey_in_list off) as a normal page', async () => {
    const fake = loginDevice().on('GET', '/api/keymgmt/list/0/15/pubkey', { body: envelope(0, 2, [entry(1), entry(2)]) });
    const page = await loggedInClient(fake).keys.list({ withPubkey: true });
    expect(page.keys.map((k) => k.kid)).toEqual([kid(1), kid(2)]);
    expect(page.keys.every((k) => k.pubkey === undefined)).toBe(true);
  });

  // verifies: REQ-KEY-010
  it('raises HemProtocolError for a pubkey that is not base64', async () => {
    const fake = loginDevice().on('GET', '/api/keymgmt/list/0/15/pubkey', { body: envelope(0, 1, [{ ...entry(1), pubkey: 'not base64!' }]) });
    await expect(loggedInClient(fake).keys.list({ withPubkey: true })).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-KEY-010
  it('refuses a non-boolean withPubkey and the bounds of offset and count with zero fetch calls', async () => {
    const fake = new FakeFetch();
    const client = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, passphrase: v.passphrase });
    for (const params of [{ withPubkey: 'yes' }, { withPubkey: 1 }, { withPubkey: true, count: 16 }, { withPubkey: true, count: 0 }, { withPubkey: true, offset: -1 }, { withPubkey: true, offset: 1_000_000_000 }]) {
      await expect(client.keys.list(params as never), JSON.stringify(params)).rejects.toThrow(HemValidationError);
    }
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-010
  it('is refused over plain HTTP before sending', async () => {
    const fake = new FakeFetch();
    const client = new HemClient({ url: 'http://my.ence.do', fetch: fake.fetch, passphrase: v.passphrase });
    await expect(client.keys.list({ withPubkey: true })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.keys.listAll({ withPubkey: true })).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });
});

describe('keys.listAll with public keys', () => {
  // verifies: REQ-KEY-010
  it('walks /pubkey pages across a page cut short after 3 PQC public keys and returns every record once', async () => {
    // OAS 4349-4351: a page with public keys ends after 3 ML-KEM / ML-DSA keys; continue from offset + listed.
    const pqc = (n: number) => entry(n, 'ATT,PKEY,PQC,MLKEM768', MLKEM768);
    const fake = loginDevice()
      .on('GET', '/api/keymgmt/list/0/15/pubkey', { body: envelope(0, 7, [entry(1, 'ATT,PKEY,ECDH,ExDSA,SECP256R1', P256), pqc(2), pqc(3), pqc(4)]) })
      .on('GET', '/api/keymgmt/list/4/15/pubkey', { body: envelope(4, 7, [pqc(5), entry(6, 'ATT,AES256'), entry(7, 'ATT,PKEY,ExDSA,ED25519', new Uint8Array(32).fill(3))]) });
    const keys = await loggedInClient(fake).keys.listAll({ withPubkey: true });
    expect(keys.map((k) => k.kid)).toEqual([1, 2, 3, 4, 5, 6, 7].map(kid));
    expect(keys.map((k) => k.pubkey?.length)).toEqual([33, 1184, 1184, 1184, 1184, undefined, 32]);
    expect(operationRequests(fake).map((r) => r.path)).toEqual(['/api/keymgmt/list/0/15/pubkey', '/api/keymgmt/list/4/15/pubkey']);
  });

  // verifies: REQ-KEY-010
  it('walks the plain pages without the option, and passes the call options through', async () => {
    const fake = loginDevice().on('GET', '/api/keymgmt/list/0/15', { body: envelope(0, 1, [entry(1)]) });
    const controller = new AbortController();
    const keys = await loggedInClient(fake).keys.listAll({ signal: controller.signal, timeoutMs: 5_000, withPubkey: false });
    expect(keys.map((k) => k.kid)).toEqual([kid(1)]);
    expect(operationRequests(fake).map((r) => r.path)).toEqual(['/api/keymgmt/list/0/15']);
  });

  // verifies: REQ-KEY-010
  it('refuses a non-boolean withPubkey with zero fetch calls', async () => {
    const fake = new FakeFetch();
    const client = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, passphrase: v.passphrase });
    await expect(client.keys.listAll({ withPubkey: 'true' } as never)).rejects.toThrow(HemValidationError);
    expect(fake.requests).toHaveLength(0);
  });
});

describe('keys.search filters', () => {
  // verifies: REQ-KEY-011
  it('sends type and mode only when given, after descr, with offset and limit unchanged', async () => {
    const fake = loginDevice().always('POST', '/api/keymgmt/search', { body: envelope(0, 0, []) });
    const client = loggedInClient(fake);
    await client.keys.search({ descr: SEARCH });
    await client.keys.search({ descr: SEARCH, type: 'SECP256R1' });
    await client.keys.search({ descr: SEARCH, mode: 'ECDH' });
    await client.keys.search({ descr: SEARCH, match: 'suffix', type: 'SECP256R1', mode: 'ECDH', offset: 3, limit: 15 });
    await client.keys.search({ descr: SEARCH, match: 'prefix', offset: 0, limit: 1, type: undefined, mode: undefined });
    expect(operationRequests(fake).map((r) => r.text())).toEqual([
      '{"descr":"AQID"}',
      '{"descr":"AQID","type":"SECP256R1"}',
      '{"descr":"AQID","mode":"ECDH"}',
      '{"descr":"AQID$","type":"SECP256R1","mode":"ECDH","offset":3,"limit":15}',
      '{"descr":"^AQID","offset":0,"limit":1}',
    ]);
    expect(loginScopes(fake)).toEqual(['keymgmt:search']);
  });

  // verifies: REQ-KEY-011
  it.each(KEY_TYPES)('sends the type filter %s', async (type) => {
    const fake = loginDevice().on('POST', '/api/keymgmt/search', { body: envelope(0, 0, []) });
    await loggedInClient(fake).keys.search({ descr: SEARCH, type });
    expect(operationRequests(fake)[0]?.json()).toEqual({ descr: 'AQID', type });
  });

  // verifies: REQ-KEY-011
  it.each(KEY_MODES)('sends the mode filter %s', async (mode) => {
    const fake = loginDevice().on('POST', '/api/keymgmt/search', { body: envelope(0, 0, []) });
    await loggedInClient(fake).keys.search({ descr: SEARCH, mode });
    expect(operationRequests(fake)[0]?.json()).toEqual({ descr: 'AQID', mode });
  });

  // verifies: REQ-KEY-011
  it('refuses a type outside the 24 names (GENERIC_DER included) and a mode outside the six literals with zero fetch calls', async () => {
    expect(KEY_TYPES).toHaveLength(24);
    expect(KEY_MODES).toHaveLength(6);
    const fake = new FakeFetch();
    const client = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, passphrase: v.passphrase });
    for (const type of ['GENERIC_DER', 'secp256r1', 'AES', '', 'MLKEM', 7]) {
      const error = await client.keys.search({ descr: SEARCH, type: type as KeyType }).catch((e: unknown) => e);
      expect(error, String(type)).toBeInstanceOf(HemValidationError);
      expect((error as HemValidationError).parameter).toBe('type');
    }
    for (const mode of ['ExDSA,ECDH', 'ecdh', 'SIGN', '', 'ECDH,ECDH_RAW', 'HPKE,ECDH', null]) {
      const error = await client.keys.search({ descr: SEARCH, mode: mode as KeyMode }).catch((e: unknown) => e);
      expect(error, String(mode)).toBeInstanceOf(HemValidationError);
      expect((error as HemValidationError).parameter).toBe('mode');
    }
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-011
  it('gives the device’s empty page for a filter that fits nothing', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/search', { body: envelope(0, 9, []) });
    const page = await loggedInClient(fake).keys.search({ descr: SEARCH, type: 'ED448' });
    expect(page.keys).toEqual([]);
    expect(page.total).toBe(9);
  });
});

describe('keys.search with public keys', () => {
  // verifies: REQ-KEY-012
  it('sends return_pubkey: true only when asked, as the last member; nothing for false or undefined', async () => {
    const fake = loginDevice().always('POST', '/api/keymgmt/search', { body: envelope(0, 0, []) });
    const client = loggedInClient(fake);
    await client.keys.search({ descr: SEARCH, returnPubkey: true });
    await client.keys.search({ descr: SEARCH, returnPubkey: false });
    await client.keys.search({ descr: SEARCH, returnPubkey: undefined });
    await client.keys.search({ descr: SEARCH, match: 'suffix', type: 'SECP256R1', mode: 'ECDH', offset: 0, limit: 15, returnPubkey: true });
    expect(operationRequests(fake).map((r) => r.text())).toEqual([
      '{"descr":"AQID","return_pubkey":true}',
      '{"descr":"AQID"}',
      '{"descr":"AQID"}',
      // The OAS suffixFiltered example (OAS 4476-4484), member for member.
      '{"descr":"AQID$","type":"SECP256R1","mode":"ECDH","offset":0,"limit":15,"return_pubkey":true}',
    ]);
  });

  // verifies: REQ-KEY-012
  it('reads each match’s pubkey as bytes; a reply without public keys (policy pubkey_in_search off) is a normal page', async () => {
    const fake = loginDevice()
      .on('POST', '/api/keymgmt/search', { body: envelope(0, 5, [entry(1, 'ATT,PKEY,ExDSA,ED25519', new Uint8Array(32).fill(4)), entry(2, 'ATT,SHA2-256')]) })
      .on('POST', '/api/keymgmt/search', { body: envelope(0, 5, [entry(1, 'ATT,PKEY,ExDSA,ED25519'), entry(2, 'ATT,SHA2-256')]) });
    const client = loggedInClient(fake);
    const on = await client.keys.search({ descr: SEARCH, returnPubkey: true });
    expect(on.keys.map((k) => k.pubkey)).toEqual([new Uint8Array(32).fill(4), undefined]);
    const off = await client.keys.search({ descr: SEARCH, returnPubkey: true });
    expect(off.keys.map((k) => k.pubkey)).toEqual([undefined, undefined]);
  });

  // verifies: REQ-KEY-012
  it('findByDescription is not cut short by a short page (the 3-PQC-key cut)', async () => {
    const d = Uint8Array.from([7, 7, 7]);
    const pqc = (n: number) => ({ ...entry(n, 'ATT,PKEY,PQC,MLDSA44'), descr: b64(d) });
    const fake = loginDevice()
      .on('POST', '/api/keymgmt/search', { body: envelope(0, 9, [pqc(1), pqc(2), pqc(3)]) })
      .on('POST', '/api/keymgmt/search', { body: envelope(3, 9, [pqc(4)]) })
      .on('POST', '/api/keymgmt/search', { body: envelope(4, 9, []) });
    const found = await loggedInClient(fake).keys.findByDescription(d);
    expect(found.map((k) => k.kid)).toEqual([1, 2, 3, 4].map(kid));
  });

  // verifies: REQ-KEY-012
  it('refuses a non-boolean returnPubkey with zero fetch calls', async () => {
    const fake = new FakeFetch();
    const client = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, passphrase: v.passphrase });
    for (const value of ['true', 1, null]) {
      const error = await client.keys.search({ descr: SEARCH, returnPubkey: value as never }).catch((e: unknown) => e);
      expect(error, String(value)).toBeInstanceOf(HemValidationError);
      expect((error as HemValidationError).parameter).toBe('returnPubkey');
    }
    expect(fake.requests).toHaveLength(0);
  });
});

/** The OAS create reply example (OAS 4830-4838). */
const CREATE_REPLY = {
  kid: '0C1D2E3F405162738495A6B7C8D9EAF0',
  created: 1794823000,
  type: 'ATT,PKEY,ECDH,ExDSA,SECP256R1',
  label: 'k1',
  descr: 'aGVsbG8=',
  updated: 1794823000,
  pubkey: b64(P256),
};
const CREATE_RECORD = {
  updated: 1794823000,
  created: 1794823000,
  type: { raw: 'ATT,PKEY,ECDH,ExDSA,SECP256R1', flags: ['ATT', 'PKEY', 'ECDH', 'ExDSA'], algorithm: 'SECP256R1', unknown: [] },
  label: 'k1',
  descr: new TextEncoder().encode('hello'),
  pubkey: P256,
};

describe('keys.createWithRecord', () => {
  // verifies: REQ-KEY-013
  it('posts the create body plus return_pubkey: true last, and returns the key id with the record parsed as get parses it', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/create', { body: { ...CREATE_REPLY, future: 1 } });
    const result = await loggedInClient(fake).keys.createWithRecord({ label: 'k1', type: 'SECP256R1', mode: 'ECDH,ExDSA', descr: new TextEncoder().encode('hello'), returnPubkey: true });
    expect(result).toEqual({ kid: '0c1d2e3f405162738495a6b7c8d9eaf0', record: CREATE_RECORD });
    expect(loginScopes(fake)).toEqual(['keymgmt:gen']);
    expect(operationRequests(fake)[0]?.text()).toBe('{"label":"k1","type":"SECP256R1","mode":"ECDH,ExDSA","descr":"aGVsbG8=","return_pubkey":true}');
  });

  // verifies: REQ-KEY-013
  it('sends no return_pubkey without the flag, keeps the SECP mode default, and returns a record without pubkey', async () => {
    const { pubkey: _pubkey, ...reply } = CREATE_REPLY;
    const fake = loginDevice().always('POST', '/api/keymgmt/create', { body: reply });
    const client = loggedInClient(fake);
    const result = await client.keys.createWithRecord({ label: 'k1', type: 'SECP256R1' });
    await client.keys.createWithRecord({ label: 'k1', type: 'AES256', returnPubkey: false });
    expect(result.record?.pubkey).toBeUndefined();
    expect(result.record?.label).toBe('k1');
    expect(operationRequests(fake).map((r) => r.text())).toEqual(['{"label":"k1","type":"SECP256R1","mode":"ECDH"}', '{"label":"k1","type":"AES256"}']);
  });

  // verifies: REQ-KEY-013
  it('gives a result without a record for a kid-only reply (failed read-back): a success, not an error', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/create', { body: { kid: KID, extra: 'ignored' } });
    const result = await loggedInClient(fake).keys.createWithRecord({ label: 'k', type: 'ED25519', returnPubkey: true });
    expect(result).toEqual({ kid: KID });
    expect('record' in result).toBe(false);
  });

  // verifies: REQ-KEY-013
  it('raises HemProtocolError naming the stored key for a record without updated, and for a reply without kid', async () => {
    const fake = loginDevice()
      .on('POST', '/api/keymgmt/create', { body: { kid: KID, label: 'k' } })
      .on('POST', '/api/keymgmt/create', { body: { label: 'k', updated: 1 } });
    const client = loggedInClient(fake);
    const error = await client.keys.createWithRecord({ label: 'k', type: 'AES256' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain('"updated"');
    expect((error as Error).message).toContain(`the key ${KID} is stored`);
    await expect(client.keys.createWithRecord({ label: 'k', type: 'AES256' })).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-KEY-013
  it('applies the validation of keys.create, and refuses a non-boolean returnPubkey, with zero fetch calls', async () => {
    const fake = new FakeFetch();
    const client = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, passphrase: v.passphrase });
    const cases: unknown[] = [
      { label: '', type: 'AES256' },
      { label: 'k', type: 'GENERIC_DER' },
      { label: 'k', type: 'AES256', mode: 'HPKE' },
      { label: 'k', type: 'AES256', descr: new Uint8Array(0) },
      { label: 'k', type: 'AES256', descr: new TextEncoder().encode('EXTAID-x') },
      { label: 'k', type: 'AES256', returnPubkey: 'yes' },
    ];
    for (const params of cases) await expect(client.keys.createWithRecord(params as never), JSON.stringify(params)).rejects.toThrow(HemValidationError);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-013
  it('keys.create still returns the key id string from a full record reply', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/create', { body: CREATE_REPLY });
    await expect(loggedInClient(fake).keys.create({ label: 'k1', type: 'SECP256R1' })).resolves.toBe('0c1d2e3f405162738495a6b7c8d9eaf0');
    expect(operationRequests(fake)[0]?.json()).not.toHaveProperty('return_pubkey');
  });
});

describe('keys.deriveWithRecord', () => {
  const PEER = { extKid: KID.replace('0', 'f') };

  // verifies: REQ-KEY-013
  it('posts the derive body plus return_pubkey: true after hkdf_salt, and returns the key id with the record', async () => {
    const reply = { kid: NEW_KID, created: 1794824000, type: 'PKEY,ECDH,CURVE25519', label: 'derived', updated: 1794824000, pubkey: b64(new Uint8Array(32).fill(9)) };
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { body: reply });
    const result = await loggedInClient(fake).keys.deriveWithRecord({ kid: KID, label: 'derived', type: 'CURVE25519', peer: PEER, hkdfSalt: Uint8Array.from([1]), returnPubkey: true });
    expect(result).toEqual({
      kid: NEW_KID,
      record: {
        created: 1794824000,
        updated: 1794824000,
        label: 'derived',
        type: { raw: 'PKEY,ECDH,CURVE25519', flags: ['PKEY', 'ECDH'], algorithm: 'CURVE25519', unknown: [] },
        pubkey: new Uint8Array(32).fill(9),
      },
    });
    expect(loginScopes(fake)).toEqual(['keymgmt:gen']);
    expect(operationRequests(fake)[0]?.text()).toBe(`{"kid":"${KID}","label":"derived","type":"CURVE25519","ext_kid":"${PEER.extKid}","hkdf_salt":"AQ==","return_pubkey":true}`);
  });

  // verifies: REQ-KEY-013
  it('returns the OAS AES256 record without pubkey and sends no return_pubkey without the flag', async () => {
    // The OAS derive reply example (OAS 5231-5239).
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { body: { kid: '77665544332211000011223344556677', created: 1794824000, type: 'AES256', label: 'session key', updated: 1794824000 } });
    const result = await loggedInClient(fake).keys.deriveWithRecord({ kid: KID, label: 'session key', type: 'AES256' });
    expect(result.kid).toBe('77665544332211000011223344556677');
    expect(result.record).toEqual({ created: 1794824000, updated: 1794824000, label: 'session key', type: { raw: 'AES256', flags: [], algorithm: 'AES256', unknown: [] } });
    expect(operationRequests(fake)[0]?.text()).toBe(`{"kid":"${KID}","label":"session key","type":"AES256"}`);
  });

  // verifies: REQ-KEY-013
  it('gives a result without a record for a kid-only reply', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { body: { kid: NEW_KID } });
    await expect(loggedInClient(fake).keys.deriveWithRecord({ kid: KID, label: 'k', type: 'SHA2-256', returnPubkey: true })).resolves.toEqual({ kid: NEW_KID });
  });

  // verifies: REQ-KEY-013
  it('keeps the error mapping and the echo guard of keys.derive', async () => {
    const fake = loginDevice()
      .on('POST', '/api/keymgmt/derive', { status: 409 })
      .on('POST', '/api/keymgmt/derive', { body: { kid: KID, updated: 1 } });
    const client = loggedInClient(fake);
    const conflict = await client.keys.deriveWithRecord({ kid: KID, label: 'k', type: 'AES256' }).catch((e: unknown) => e);
    expect(conflict).toBeInstanceOf(HemDeviceStateError);
    expect((conflict as Error).message).toContain('already stored');
    await expect(client.keys.deriveWithRecord({ kid: KID, label: 'k', type: 'AES256' })).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-KEY-013
  it('applies the validation of keys.derive, and refuses a non-boolean returnPubkey, with zero fetch calls', async () => {
    const fake = new FakeFetch();
    const client = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, passphrase: v.passphrase });
    const cases: unknown[] = [
      { kid: 'x', label: 'k', type: 'AES256' },
      { kid: KID, label: 'k', type: 'MLKEM768' },
      { kid: KID, label: 'k', type: 'AES256', peer: { extKid: KID, pubkey: P256 } },
      { kid: KID, label: 'k', type: 'AES256', hkdfSalt: new Uint8Array(0) },
      { kid: KID, label: 'k', type: 'AES256', returnPubkey: 1 },
    ];
    for (const params of cases) await expect(client.keys.deriveWithRecord(params as never), JSON.stringify(params)).rejects.toThrow(HemValidationError);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-013
  it('keys.derive still returns the key id string from a full record reply', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/derive', { body: { kid: NEW_KID, created: 1, type: 'AES256', label: 'k', updated: 1 } });
    await expect(loggedInClient(fake).keys.derive({ kid: KID, label: 'k', type: 'AES256' })).resolves.toBe(NEW_KID);
  });
});
