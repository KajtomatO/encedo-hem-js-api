import { describe, expect, it } from 'vitest';
import { HemClient, HemNotFoundError, HemProtocolError, HemTlsRequiredError, HemValidationError } from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { loginVector as v } from '../support/vectors.js';

const kid = (n: number): string => n.toString(16).padStart(32, '0');
const record = (n: number, descr?: string) => ({
  kid: kid(n),
  created: 1700000000 + n,
  type: 'PKEY,ECDH,ExDSA,SECP256R1',
  label: `key ${n}`,
  updated: 1700000100 + n,
  ...(descr === undefined ? {} : { descr }),
});
/** A 1.3.1 envelope (OAS 11338): a listing's `listed` counts the entries plus the unreadable records. */
const envelope = (offset: number, total: number, list: unknown[], deleted = 0, invalid = 0) => ({ offset, deleted, invalid, total, listed: list.length + invalid, list });
/** A 1.3.1 search envelope: unreadable records take no slot, so `listed` is the entry count (OAS 11347-11361). */
const searchEnvelope = (offset: number, total: number, list: unknown[], invalid = 0) => ({ offset, deleted: 0, invalid, total, listed: list.length, list });

describe('keys.list', () => {
  // verifies: REQ-KEY-004
  it('maps a page: offset, total, listed and each key with kid, type, label, created, updated and descr (bytes)', async () => {
    const fake = loginDevice().on('GET', '/api/keymgmt/list', { body: { ...envelope(0, 2, [record(1, 'AQID'), record(2)], 1), future: 1 } });
    const page = await loggedInClient(fake).keys.list();
    expect(page).toEqual({
      offset: 0,
      total: 2,
      listed: 2,
      deleted: 1,
      invalid: 0,
      keys: [
        {
          kid: kid(1),
          type: { raw: 'PKEY,ECDH,ExDSA,SECP256R1', flags: ['PKEY', 'ECDH', 'ExDSA'], algorithm: 'SECP256R1', unknown: [] },
          label: 'key 1',
          created: 1700000001,
          updated: 1700000101,
          descr: Uint8Array.from([1, 2, 3]),
        },
        {
          kid: kid(2),
          type: { raw: 'PKEY,ECDH,ExDSA,SECP256R1', flags: ['PKEY', 'ECDH', 'ExDSA'], algorithm: 'SECP256R1', unknown: [] },
          label: 'key 2',
          created: 1700000002,
          updated: 1700000102,
        },
      ],
    });
    expect(loginScopes(fake)).toEqual(['keymgmt:list']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('GET');
    expect(Object.keys(request?.headers ?? {})).toEqual(['authorization']);
    expect(request?.body).toBeUndefined();
  });

  // verifies: REQ-KEY-004
  it('reads the 1.3.1 counters: invalid when present, 0 when the reply omits it; listed is the slot count', async () => {
    // OAS 11347-11361: two unreadable records took slots on this page and are absent from list.
    const fake = loginDevice()
      .on('GET', '/api/keymgmt/list', { body: envelope(0, 5, [record(1), record(2), record(3)], 4, 2) })
      .on('GET', '/api/keymgmt/list', { body: { offset: 0, deleted: 0, total: 1, listed: 1, list: [record(1)] } });
    const client = loggedInClient(fake);
    const page = await client.keys.list();
    expect({ offset: page.offset, total: page.total, listed: page.listed, deleted: page.deleted, invalid: page.invalid, keys: page.keys.length }).toEqual({
      offset: 0,
      total: 5,
      listed: 5,
      deleted: 4,
      invalid: 2,
      keys: 3,
    });
    expect((await client.keys.list()).invalid).toBe(0);
  });

  // verifies: REQ-KEY-004
  it('chooses the path from the parameters, for any offset up to 999999999 and any count from 1 to 15', async () => {
    const fake = loginDevice().always('GET', /^\/api\/keymgmt\/list/, { body: envelope(0, 0, []) });
    const client = loggedInClient(fake);
    await client.keys.list();
    await client.keys.list({ offset: 0 });
    await client.keys.list({ offset: 30 });
    for (let count = 1; count <= 15; count += 1) await client.keys.list({ offset: 7, count });
    await client.keys.list({ count: 5 });
    await client.keys.list({ offset: 999_999_999 });
    await client.keys.list({ offset: 999_999_999, count: 15 });
    const paths = operationRequests(fake).map((r) => r.path);
    expect(paths.slice(0, 3)).toEqual(['/api/keymgmt/list', '/api/keymgmt/list/0', '/api/keymgmt/list/30']);
    expect(paths.slice(3, 18)).toEqual(Array.from({ length: 15 }, (_, i) => `/api/keymgmt/list/7/${i + 1}`));
    expect(paths.slice(18)).toEqual(['/api/keymgmt/list/0/5', '/api/keymgmt/list/999999999', '/api/keymgmt/list/999999999/15']);
    expect(loginScopes(fake)).toEqual(['keymgmt:list']);
  });

  // verifies: REQ-KEY-004
  it.each([{ count: 16 }, { count: 0 }, { count: 2.5 }, { offset: -1 }, { offset: 1.5 }, { offset: Number.NaN }, { offset: 1_000_000_000 }, { offset: 1_000_000_000, count: 5 }, { offset: '3' }])(
    'rejects %j with HemValidationError and no request',
    async (params) => {
      const fake = loginDevice();
      await expect(loggedInClient(fake).keys.list(params as never)).rejects.toThrow(HemValidationError);
      expect(fake.requests).toHaveLength(0);
    },
  );

  it('rejects a page whose entry lacks a required field', async () => {
    const { label: _, ...noLabel } = record(1);
    const fake = loginDevice().on('GET', '/api/keymgmt/list', { body: envelope(0, 1, [noLabel]) });
    await expect(loggedInClient(fake).keys.list()).rejects.toThrow(/list\[0\]\.label/);
    expect(HemProtocolError).toBeDefined();
  });
});

describe('keys.listAll', () => {
  // verifies: REQ-KEY-004
  it('walks the pages until the offset reaches total, continuing past a short page', async () => {
    const fake = loginDevice()
      .on('GET', '/api/keymgmt/list/0/15', { body: envelope(0, 20, Array.from({ length: 15 }, (_, i) => record(i))) })
      // A short page (deleted records skipped) that does not end the walk.
      .on('GET', '/api/keymgmt/list/15/15', { body: envelope(15, 20, [record(15), record(16)], 3) })
      .on('GET', '/api/keymgmt/list/17/15', { body: envelope(17, 20, [record(17), record(18), record(19)]) });
    const keys = await loggedInClient(fake).keys.listAll();
    expect(keys.map((key) => key.kid)).toEqual(Array.from({ length: 20 }, (_, i) => kid(i)));
    expect(operationRequests(fake).map((r) => r.path)).toEqual(['/api/keymgmt/list/0/15', '/api/keymgmt/list/15/15', '/api/keymgmt/list/17/15']);
  });

  // verifies: REQ-KEY-004
  it('stops at a page that uses no slot even when total says more', async () => {
    const fake = loginDevice()
      .on('GET', '/api/keymgmt/list/0/15', { body: envelope(0, 9, [record(1)]) })
      .on('GET', '/api/keymgmt/list/1/15', { body: envelope(1, 9, []) });
    expect((await loggedInClient(fake).keys.listAll()).map((k) => k.kid)).toEqual([kid(1)]);
  });

  // verifies: REQ-KEY-004
  it('advances by listed over a page holding unreadable records: no record is read twice', async () => {
    // OAS 4149-4152: two CRC-failed records take slots 13 and 14 of the first page; the next page starts at 0 + 15.
    const fake = loginDevice()
      .on('GET', '/api/keymgmt/list/0/15', { body: envelope(0, 20, Array.from({ length: 13 }, (_, i) => record(i)), 0, 2) })
      .on('GET', '/api/keymgmt/list/15/15', { body: envelope(15, 20, Array.from({ length: 5 }, (_, i) => record(15 + i))) });
    const keys = await loggedInClient(fake).keys.listAll();
    expect(keys.map((key) => key.kid)).toEqual([...Array.from({ length: 13 }, (_, i) => kid(i)), ...Array.from({ length: 5 }, (_, i) => kid(15 + i))]);
    expect(new Set(keys.map((key) => key.kid)).size).toBe(keys.length);
    expect(operationRequests(fake).map((r) => r.path)).toEqual(['/api/keymgmt/list/0/15', '/api/keymgmt/list/15/15']);
  });

  // verifies: REQ-KEY-004
  it('does not stop at a page of only unreadable records (empty list, listed > 0)', async () => {
    const fake = loginDevice()
      .on('GET', '/api/keymgmt/list/0/15', { body: envelope(0, 21, Array.from({ length: 15 }, (_, i) => record(i))) })
      .on('GET', '/api/keymgmt/list/15/15', { body: envelope(15, 21, [], 0, 3) })
      .on('GET', '/api/keymgmt/list/18/15', { body: envelope(18, 21, [record(18), record(19), record(20)]) });
    const keys = await loggedInClient(fake).keys.listAll();
    expect(keys.map((key) => key.kid)).toEqual([...Array.from({ length: 15 }, (_, i) => kid(i)), kid(18), kid(19), kid(20)]);
    expect(operationRequests(fake).map((r) => r.path)).toEqual(['/api/keymgmt/list/0/15', '/api/keymgmt/list/15/15', '/api/keymgmt/list/18/15']);
  });

  it('makes one request for an empty repository', async () => {
    const fake = loginDevice().on('GET', '/api/keymgmt/list/0/15', { body: envelope(0, 0, []) });
    expect(await loggedInClient(fake).keys.listAll()).toEqual([]);
  });
});

describe('keys.search', () => {
  // verifies: REQ-KEY-003
  it('posts {descr} with scope keymgmt:search and maps the page', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/search', { body: envelope(0, 1, [record(4, 'AQIDBA==')]) });
    const page = await loggedInClient(fake).keys.search({ descr: Uint8Array.from([1, 2, 3, 4]) });
    expect(page.total).toBe(1);
    expect(page.keys.map((k) => [k.kid, k.label])).toEqual([[kid(4), 'key 4']]);
    expect(loginScopes(fake)).toEqual(['keymgmt:search']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('POST');
    expect(request?.path).toBe('/api/keymgmt/search');
    expect(Object.keys(request?.headers ?? {}).sort()).toEqual(['authorization', 'content-type']);
    expect(request?.text()).toBe('{"descr":"AQIDBA=="}');
  });

  // verifies: REQ-KEY-003
  it('sends prefix, suffix and contains needles as base64 with ^, $ or neither, plus offset and limit when given', async () => {
    const fake = loginDevice().always('POST', '/api/keymgmt/search', { body: envelope(0, 0, []) });
    const client = loggedInClient(fake);
    const descr = Uint8Array.from([0xfb, 0xff]);
    await client.keys.search({ descr, match: 'prefix' });
    await client.keys.search({ descr, match: 'suffix', offset: 15, limit: 5 });
    await client.keys.search({ descr, match: 'contains', offset: 0 });
    expect(operationRequests(fake).map((r) => r.json())).toEqual([
      { descr: '^+/8=' },
      { descr: '+/8=$', offset: 15, limit: 5 },
      { descr: '+/8=', offset: 0 },
    ]);
  });

  // verifies: REQ-KEY-003, REQ-API-005
  it.each([
    [{ descr: new Uint8Array(129) }, 'descr'],
    [{ descr: new Uint8Array(0) }, 'descr'],
    [{ descr: 'text' }, 'descr'],
    [{ descr: new Uint8Array(1), limit: 16 }, 'limit'],
    [{ descr: new Uint8Array(1), limit: 0 }, 'limit'],
    [{ descr: new Uint8Array(1), offset: -1 }, 'offset'],
    [{ descr: new Uint8Array(1), offset: 65_536 }, 'offset'],
    [{ descr: new Uint8Array(1), offset: 2.5 }, 'offset'],
    [{ descr: new Uint8Array(1), match: 'exact' }, 'match'],
  ])('rejects %j with HemValidationError naming %s and no request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).keys.search(params as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-KEY-003, REQ-API-005, REQ-KEY-014
  it('sends a 128-byte pattern, an offset of 65535 and a pattern starting with EXTAID (not a description: the way to find pairing records)', async () => {
    const fake = loginDevice().always('POST', '/api/keymgmt/search', { body: searchEnvelope(0, 0, []) });
    const client = loggedInClient(fake);
    await client.keys.search({ descr: new Uint8Array(128) });
    await client.keys.search({ descr: new TextEncoder().encode('EXTAID'), match: 'prefix', offset: 65_535 });
    const [long, pairing] = operationRequests(fake).map((r) => r.json() as { descr: string; offset?: number });
    expect(long?.descr).toBe(`${'A'.repeat(171)}=`);
    expect(pairing).toEqual({ descr: '^RVhUQUlE', offset: 65_535 });
  });

  // verifies: REQ-KEY-003
  it('gives the device’s empty page for no match: total is the storage size, not the number of matches', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/search', { body: searchEnvelope(0, 7, []) });
    expect(await loggedInClient(fake).keys.search({ descr: Uint8Array.from([1]) })).toEqual({ offset: 0, total: 7, listed: 0, deleted: 0, invalid: 0, keys: [] });
  });

  // verifies: REQ-KEY-003, REQ-API-002
  it('does not remap a 404 (a route mismatch on 1.3.1) to an empty result: it raises HemNotFoundError', async () => {
    const fake = loginDevice().on('POST', '/api/keymgmt/search', { status: 404 });
    const client = loggedInClient(fake);
    const error = await client.keys.search({ descr: Uint8Array.from([1]) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemNotFoundError);
    expect((error as HemNotFoundError).status).toBe(404);
    const fake2 = loginDevice().on('POST', '/api/keymgmt/search', { status: 404 });
    await expect(loggedInClient(fake2).keys.findByDescription(Uint8Array.from([1]))).rejects.toThrow(HemNotFoundError);
  });

  // verifies: REQ-KEY-003
  it('reads invalid of a search page (counted from the start of the storage, no slot) and tolerates its absence', async () => {
    const fake = loginDevice()
      .on('POST', '/api/keymgmt/search', { body: searchEnvelope(0, 9, [record(1, 'AQ==')], 2) })
      .on('POST', '/api/keymgmt/search', { body: { offset: 0, deleted: 0, total: 9, listed: 1, list: [record(1, 'AQ==')] } });
    const client = loggedInClient(fake);
    expect(await client.keys.search({ descr: Uint8Array.from([1]) })).toMatchObject({ listed: 1, invalid: 2 });
    expect(await client.keys.search({ descr: Uint8Array.from([1]) })).toMatchObject({ listed: 1, invalid: 0 });
  });

  it('does not map a 404 of another operation to an empty result', async () => {
    const fake = loginDevice().on('GET', '/api/keymgmt/list', { status: 404 });
    await expect(loggedInClient(fake).keys.list()).rejects.toMatchObject({ status: 404 });
  });
});

describe('keys.findByDescription', () => {
  // verifies: REQ-KEY-003
  it('searches by prefix across pages and keeps only exact matches', async () => {
    const wanted = Uint8Array.from([0x6f, 0x6d, 0x3a, 0x72, 0x6f, 0x6f, 0x74]); // "om:root"
    const exact = 'b206cm9vdA=='; // base64 of "om:root"
    const longer = 'b206cm9vdDI='; // "om:root2"
    const fake = loginDevice()
      .on('POST', '/api/keymgmt/search', { body: searchEnvelope(0, 17, [...Array.from({ length: 14 }, (_, i) => record(i, longer)), record(14, exact)]) })
      .on('POST', '/api/keymgmt/search', { body: searchEnvelope(15, 17, [record(15, longer), record(16, exact)]) });
    const found = await loggedInClient(fake).keys.findByDescription(wanted);
    expect(found.map((k) => k.kid)).toEqual([kid(14), kid(16)]);
    expect(operationRequests(fake).map((r) => r.json())).toEqual([
      { descr: '^b206cm9vdA==', offset: 0, limit: 15 },
      { descr: '^b206cm9vdA==', offset: 15, limit: 15 },
    ]);
  });

  // verifies: REQ-KEY-003
  it('continues past a short page and stops only on an empty page or when the offset reaches total', async () => {
    const wanted = Uint8Array.from([7]);
    const fake = loginDevice()
      // A short page (3 of 15) with total 40: not the end.
      .on('POST', '/api/keymgmt/search', { body: searchEnvelope(0, 40, [record(1, 'Bw=='), record(2, 'Bw=='), record(3, 'Bwg=')], 1) })
      .on('POST', '/api/keymgmt/search', { body: searchEnvelope(3, 40, [record(4, 'Bw==')]) })
      .on('POST', '/api/keymgmt/search', { body: searchEnvelope(4, 40, []) });
    const found = await loggedInClient(fake).keys.findByDescription(wanted);
    expect(found.map((k) => k.kid)).toEqual([kid(1), kid(2), kid(4)]);
    expect(operationRequests(fake).map((r) => (r.json() as { offset: number }).offset)).toEqual([0, 3, 4]);

    const ends = loginDevice().on('POST', '/api/keymgmt/search', { body: searchEnvelope(0, 2, [record(1, 'Bw=='), record(2, 'Bw==')]) });
    expect((await loggedInClient(ends).keys.findByDescription(wanted)).map((k) => k.kid)).toEqual([kid(1), kid(2)]);
    expect(operationRequests(ends)).toHaveLength(1);
  });
});

describe('list and search over plain HTTP', () => {
  // verifies: REQ-NET-003
  it('raise HemTlsRequiredError with zero fetch calls', async () => {
    const fake = new FakeFetch();
    const client = new HemClient({ url: 'http://192.168.7.1', fetch: fake.fetch, passphrase: v.passphrase, checkinRelay: null });
    await expect(client.keys.list()).rejects.toThrow(HemTlsRequiredError);
    await expect(client.keys.listAll()).rejects.toThrow(HemTlsRequiredError);
    await expect(client.keys.search({ descr: Uint8Array.from([1]) })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.keys.findByDescription(Uint8Array.from([1]))).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });
});
