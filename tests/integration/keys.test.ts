// Live: every M1 key operation, plus delete, on EHEMTEST keys only, against the
// firmware 1.3.1 contract: the stored record from get, the four list counters
// and paging by `listed`, search without a 404 remap, 404 for a missing key, the
// reserved `EXTAID` prefix. Creates just enough keys for a two-page listing and
// deletes all of them afterwards. Findings go to the run log (prefix `[keys]`).
import { afterAll, beforeAll, expect, it } from 'vitest';
import { KEY_LIST_PAGE, KEY_SEARCH } from '../../src/api/keymgmt.js';
import { invoke } from '../../src/api/core.js';
import { contextOf } from '../../src/client.js';
import { type HemClient, HemNotFoundError, type KeyEntry } from '../../src/index.js';
import { describeDevice, deviceClient } from '../support/integration-env.js';
import { TestKeys, isTestKey } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[keys] ${label}: ${JSON.stringify(value)}\n`);
}

const hex = (bytes: Uint8Array | undefined): string | undefined => (bytes === undefined ? undefined : [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(''));
const same = (a: Uint8Array | undefined, b: Uint8Array): boolean => a !== undefined && a.length === b.length && a.every((byte, i) => byte === b[i]);

/** Every key matching a search, across all result pages (next page from offset + listed, OAS 4453-4454). */
async function searchAll(client: HemClient, descr: Uint8Array, match: 'prefix' | 'suffix' | 'contains'): Promise<KeyEntry[]> {
  const found: KeyEntry[] = [];
  for (let offset = 0; ; ) {
    const page = await client.keys.search({ descr, match, offset, limit: 15 });
    found.push(...page.keys);
    offset += page.listed;
    if (page.listed === 0 || offset >= page.total) return found;
  }
}

/** Run-unique bytes, so searches cannot hit another run's or a person's keys. */
function uniqueBytes(length: number, tag: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  bytes[0] = tag;
  return bytes;
}

const PAGE = 15;

describeDevice('keys on the device', () => {
  let client: HemClient;
  let keys: TestKeys;
  let aesKid: string;
  let hmacKid: string;
  let edKid: string;
  // The 1.3.1 limits: a 128-byte description (OAS 11406-11415) and a 64-character label (OAS 11397-11404).
  const aesDescr = uniqueBytes(128, 0xe1);
  const hmacDescr = uniqueBytes(12, 0xe2);
  const edDescr = uniqueBytes(16, 0xe5);
  let existing = 0;

  beforeAll(async () => {
    client = deviceClient();
    keys = new TestKeys(client);
    existing = (await client.keys.listAll()).length;
    aesKid = await keys.create({ type: 'AES256', descr: aesDescr, labelLength: 64 });
    hmacKid = await keys.create({ type: 'SHA2-256', descr: hmacDescr });
    edKid = await keys.create({ type: 'ED25519', descr: edDescr });
    // Fillers: enough records on the device for a second list page.
    const fillers = Math.max(0, PAGE + 1 - existing - 3);
    for (let i = 0; i < fillers; i += 1) await keys.create({ type: 'AES128' });
    log('setup', { existingRecords: existing, created: keys.created.length, fillers });
  }, 300_000);

  afterAll(async () => {
    await keys?.cleanup();
    const left = (await client.keys.listAll()).filter(isTestKey);
    log('after cleanup, EHEMTEST keys left', left.length);
    expect(left).toEqual([]);
  }, 300_000);

  // verifies: REQ-KEY-001, REQ-API-005
  it('creates an AES256 and a SHA2-256 key that appear in the list; a 64-character label and a 128-byte description come back unchanged', async () => {
    const all = await client.keys.listAll();
    const aes = all.find((key) => key.kid === aesKid);
    const hmac = all.find((key) => key.kid === hmacKid);
    log('created keys as listed', [aes, hmac].map((key) => ({ kid: key?.kid, type: key?.type.raw, labelLength: key?.label.length, descrBytes: key?.descr?.length })));
    expect(aes?.type.raw).toBe('ATT,AES256');
    expect(hmac?.type.raw).toBe('ATT,SHA2-256');
    expect(aes?.label).toHaveLength(64);
    expect(aes?.label.startsWith('EHEMTEST')).toBe(true);
    expect(same(aes?.descr, aesDescr)).toBe(true);
    expect(same(hmac?.descr, hmacDescr)).toBe(true);
  });

  // verifies: REQ-KEY-002, REQ-KEY-005
  it('reads the stored record back: label, description and the type of the listing; an Ed25519 key returns its 32-byte public key', async () => {
    const all = await client.keys.listAll();
    for (const kid of [aesKid, hmacKid, edKid]) {
      const listed = all.find((key) => key.kid === kid);
      const details = await client.keys.get(kid);
      log('get', { fields: Object.keys(details).sort(), type: details.type?.raw, labelMatches: details.label === listed?.label, pubkeyBytes: details.pubkey?.length ?? null });
      expect(details.label).toBe(listed?.label);
      expect(details.type?.raw).toBe(listed?.type.raw);
      expect(details.created).toBe(listed?.created);
      expect(details.updated).toBe(listed?.updated);
      expect(same(details.descr, listed?.descr ?? new Uint8Array(0))).toBe(true);
      expect(details.der).toBeUndefined();
    }
    expect(same((await client.keys.get(aesKid)).descr, aesDescr)).toBe(true);
    expect((await client.keys.get(aesKid)).pubkey).toBeUndefined(); // symmetric: metadata only (OAS 4560)
    const ed = await client.keys.get(edKid);
    expect(ed.type?.raw).toBe('ATT,PKEY,ExDSA,ED25519');
    expect(ed.pubkey).toHaveLength(32);
  });

  // verifies: REQ-KEY-002
  it('reads the TLS records: the private key gives a 33-byte compressed point and no DER, the certificate its DER', async () => {
    // The init creates `TLS PrivateKey` / `TLS Certificate` records (docs/FW-1.3.1-DIFFERENCES.md D-01, OAS 4127-4132).
    const all = await client.keys.listAll();
    const tlsKey = all.find((key) => key.type.algorithm === 'GENERIC_DER' && key.type.flags.includes('PKEY'));
    const tlsCert = all.find((key) => key.type.algorithm === 'GENERIC_DER' && key.type.flags.includes('CERT'));
    log('TLS records as listed', [tlsKey, tlsCert].map((key) => (key === undefined ? null : { type: key.type.raw, label: key.label })));
    expect(tlsKey).toBeDefined();
    expect(tlsCert).toBeDefined();
    const key = await client.keys.get(tlsKey?.kid ?? '');
    const cert = await client.keys.get(tlsCert?.kid ?? '');
    log('TLS records read', { key: { pubkeyBytes: key.pubkey?.length ?? null, firstByte: key.pubkey?.[0] ?? null, der: key.der !== undefined }, cert: { derBytes: cert.der?.length ?? null, pubkey: cert.pubkey !== undefined } });
    expect(key.pubkey).toHaveLength(33);
    expect([2, 3]).toContain(key.pubkey?.[0]);
    expect(key.der).toBeUndefined();
    expect(cert.der?.[0]).toBe(0x30); // a DER SEQUENCE
    expect(cert.pubkey).toBeUndefined();
  });

  // verifies: REQ-KEY-002, REQ-API-002
  it('raises HemNotFoundError for the get of an unknown key id', async () => {
    const error = await client.keys.get('ffffffffffffffffffffffffffffff01').catch((e: unknown) => e);
    log('get of an unknown key id', { name: (error as Error).name, status: (error as HemNotFoundError).status });
    expect(error).toBeInstanceOf(HemNotFoundError);
    expect((error as HemNotFoundError).status).toBe(404);
  });

  // verifies: REQ-KEY-003
  it('finds a key with a 128-byte description by a prefix, a suffix and a substring pattern and by findByDescription', async () => {
    const exact = await client.keys.findByDescription(aesDescr);
    expect(exact.map((key) => key.kid)).toEqual([aesKid]);
    const found = {
      'prefix (all 128 bytes)': (await searchAll(client, aesDescr, 'prefix')).some((key) => key.kid === aesKid),
      'suffix (last 5 bytes)': (await searchAll(client, aesDescr.slice(-5), 'suffix')).some((key) => key.kid === aesKid),
      'contains (7 bytes at offset 61)': (await searchAll(client, aesDescr.slice(61, 68), 'contains')).some((key) => key.kid === aesKid),
    };
    log('128-byte description', found);
    expect(found).toEqual({ 'prefix (all 128 bytes)': true, 'suffix (last 5 bytes)': true, 'contains (7 bytes at offset 61)': true });
    expect((await client.keys.findByDescription(hmacDescr)).map((key) => key.kid)).toEqual([hmacKid]);
  });

  // verifies: REQ-KEY-003
  it('answers a pattern that matches nothing with an empty page whose total is the record count', async () => {
    const none = await client.keys.search({ descr: uniqueBytes(9, 0xe3), match: 'prefix' });
    const listing = await client.keys.list({ offset: 0, count: 1 });
    // The simulator leaves `invalid` out of the search envelope (docs/FW-1.3.1-DIFFERENCES.md D-18); the library reads it as 0.
    const raw = await invoke(contextOf(client), KEY_SEARCH, { body: { descr: '^4w==' } });
    log('search without match', { total: none.total, listed: none.listed, deleted: none.deleted, invalid: none.invalid, recordCount: listing.total, rawFields: Object.keys(raw).sort() });
    expect(none.keys).toEqual([]);
    expect(none.listed).toBe(0);
    expect(none.total).toBe(listing.total);
  });

  // verifies: REQ-KEY-003 — ARCHITECTURE.md §11 risk 10: text or byte comparison? Chosen so the two disagree.
  it('probes whether search compares base64 text or bytes', async () => {
    // base64 of the stored bytes starts "4v//…"; the 1-byte needle e2 is "4g==", which shares no
    // text prefix with it beyond "4"; e2 ff is "4v8=" — "4v8" ≠ "4v/". A text comparison misses these.
    const stored = Uint8Array.from([0xe2, 0xff, 0xff, 0xfe, 0x10, 0x20, ...uniqueBytes(6, 0xe4)]);
    const kid = await keys.create({ type: 'AES128', descr: stored });
    const probe = async (needle: Uint8Array, match: 'prefix' | 'contains'): Promise<boolean> => (await searchAll(client, needle, match)).some((key) => key.kid === kid);
    const result = {
      'prefix e2 (text "^4g==")': await probe(stored.slice(0, 1), 'prefix'),
      'prefix e2 ff (text "^4v8=")': await probe(stored.slice(0, 2), 'prefix'),
      'prefix e2 ff ff (text "^4v//")': await probe(stored.slice(0, 3), 'prefix'),
      'contains ff fe 10 at byte offset 2 (unaligned)': await probe(stored.slice(2, 5), 'contains'),
      'contains fe 10 20 at byte offset 3 (aligned)': await probe(stored.slice(3, 6), 'contains'),
    };
    log('text-or-bytes probe', { stored: hex(stored), ...result });
    expect(Object.values(result).every(Boolean)).toBe(true);
  });

  // verifies: REQ-KEY-004
  it('lists every record once across at least two pages; each reply carries the four counters', async () => {
    const first = await client.keys.list({ offset: 0, count: PAGE });
    const second = await client.keys.list({ offset: first.offset + first.listed, count: PAGE });
    const all = await client.keys.listAll();
    // The unreadable records of every page (OAS 11347-11354), walked by hand as listAll does.
    let unreadable = 0;
    for (let offset = 0; ; ) {
      const page = await client.keys.list({ offset, count: PAGE });
      unreadable += page.invalid;
      offset += page.listed;
      if (page.listed === 0 || offset >= page.total) break;
    }
    const raw = await invoke(contextOf(client), KEY_LIST_PAGE, { params: { offset: '0', limit: String(PAGE) } });
    log('pages', { total: first.total, first: first.listed, second: second.listed, deleted: first.deleted, invalid: first.invalid, listAll: all.length, unreadable, rawFields: Object.keys(raw).sort() });
    for (const field of ['offset', 'total', 'listed', 'deleted', 'invalid']) expect(raw[field], field).toBeTypeOf('number');
    expect(first.total).toBeGreaterThan(PAGE);
    expect(first.keys).toHaveLength(PAGE);
    expect(first.listed).toBe(first.keys.length + first.invalid);
    expect(second.keys.length).toBeGreaterThan(0);
    expect(all).toHaveLength(first.total - unreadable);
    expect(new Set(all.map((key) => key.kid)).size).toBe(all.length);
  });

  // verifies: REQ-KEY-005
  it('parses the type string of every record the run creates or finds, the TLS records included, with no unknown token (a pairing record: STEP-M4A-200)', async () => {
    const all = await client.keys.listAll();
    const types = [...new Set(all.map((key) => key.type.raw))].sort();
    const unknown = [...new Set(all.flatMap((key) => key.type.unknown))].sort();
    log('type strings on the device', types);
    log('tokens not in the reference', unknown);
    expect(unknown).toEqual([]);
    for (const key of all) expect(key.type.algorithm, key.type.raw).toBeDefined();
  });

  // verifies: REQ-KEY-014
  it('keeps a description with EXTAID after the first byte: xEXTAID is listed unchanged', async () => {
    const descr = new TextEncoder().encode('xEXTAID');
    const kid = await keys.create({ type: 'AES128', descr });
    const entry = (await client.keys.listAll()).find((key) => key.kid === kid);
    log('xEXTAID description', { listed: entry !== undefined, descr: entry?.descr === undefined ? null : new TextDecoder().decode(entry.descr) });
    expect(same(entry?.descr, descr)).toBe(true);
  });

  // verifies: REQ-KEY-007, REQ-API-002
  it('deletes a key: it is gone from the list, and a second delete and a get of it raise HemNotFoundError', async () => {
    const kid = await keys.create({ type: 'AES128' });
    await client.keys.delete(kid);
    const all = await client.keys.listAll();
    expect(all.some((key) => key.kid === kid)).toBe(false);
    const again = await client.keys.delete(kid).catch((e: unknown) => e);
    const get = await client.keys.get(kid).catch((e: unknown) => e);
    log('after the delete', { secondDelete: { name: (again as Error).name, status: (again as HemNotFoundError).status }, get: { name: (get as Error).name, status: (get as HemNotFoundError).status } });
    expect(again).toBeInstanceOf(HemNotFoundError);
    expect(get).toBeInstanceOf(HemNotFoundError);
  });
});
