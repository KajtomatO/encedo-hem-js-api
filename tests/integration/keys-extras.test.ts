// Live: the key-management extras of firmware 1.3.1 on EHEMTEST keys only — the
// listing with public keys (policy `pubkey_in_list`, OAS 4331-4351), the search
// filters `type` / `mode` (OAS 4427-4433) and `return_pubkey` (policy
// `pubkey_in_search`, OAS 4455-4460), and the record-returning create and
// derive (OAS 4823-4838, 5225-5239). The policy-gated tests read the module's
// own policy and assert the branch it prescribes, never skip because of it
// (REQ-TEST-014); the two legs of the local live run cover both branches.
// Findings go to the run log (prefix `[keys-extras]`).
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type HemClient, type KeyEntry } from '../../src/index.js';
import { describeDevice, deviceClient } from '../support/integration-env.js';
import { readDevicePolicy } from '../support/policy.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[keys-extras] ${label}: ${JSON.stringify(value)}\n`);
}

const same = (a: Uint8Array | undefined, b: Uint8Array | undefined): boolean => a !== undefined && b !== undefined && a.length === b.length && a.every((byte, i) => byte === b[i]);

/** A run-unique description prefix, so the searches cannot reach another run's or a person's keys. */
function uniquePrefix(): Uint8Array {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  bytes[0] = 0xe7;
  return bytes;
}

const withSuffix = (prefix: Uint8Array, n: number): Uint8Array => Uint8Array.from([...prefix, n]);

const PQC_KEYS = 4;

describeDevice('key-management extras on the device', () => {
  let client: HemClient;
  let keys: TestKeys;
  let policy: readonly string[];
  let listOn: boolean;
  let searchOn: boolean;
  const prefix = uniquePrefix();
  /** The test's keys by role. */
  const kid: Record<string, string> = {};
  const pqcKids: string[] = [];

  beforeAll(async () => {
    policy = await readDevicePolicy();
    listOn = policy.includes('pubkey_in_list');
    searchOn = policy.includes('pubkey_in_search');
    log('device policy', { policy, pubkeyInList: listOn, pubkeyInSearch: searchOn });
    client = deviceClient();
    keys = new TestKeys(client);
    kid['ed25519'] = await keys.create({ type: 'ED25519', descr: withSuffix(prefix, 1) });
    kid['p256'] = await keys.create({ type: 'SECP256R1', mode: 'ECDH,ExDSA', descr: withSuffix(prefix, 2) });
    const local = (await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair;
    const localPub = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
    kid['x25519Imported'] = await client.keys.import({ label: keys.label(), pubkey: localPub, type: 'CURVE25519', descr: withSuffix(prefix, 3) });
    keys.track(kid['x25519Imported']);
    kid['aes'] = await keys.create({ type: 'AES256', descr: withSuffix(prefix, 4) });
    kid['x25519Raw'] = await keys.create({ type: 'CURVE25519', mode: 'ECDH_RAW', descr: withSuffix(prefix, 5) });
    kid['x25519'] = await keys.create({ type: 'CURVE25519', descr: withSuffix(prefix, 6) });
    // Created last and one after the other, so they hold consecutive slots at the end of the storage.
    for (let i = 0; i < PQC_KEYS; i += 1) pqcKids.push(await keys.create({ type: 'MLKEM768', descr: withSuffix(prefix, 7) }));
  }, 240_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  // verifies: REQ-KEY-010, REQ-TEST-014
  it('lists every record with withPubkey; public keys equal get’s with pubkey_in_list, none without it', async () => {
    const plain = await client.keys.listAll();
    const withPub = await client.keys.listAll({ withPubkey: true });
    // Each record once, across the 3-PQC-key page cut too.
    expect(withPub.map((k) => k.kid)).toEqual(plain.map((k) => k.kid));
    expect(plain.every((k) => k.pubkey === undefined)).toBe(true);
    const byKid = new Map(withPub.map((k) => [k.kid, k]));
    const ours = (name: string): KeyEntry => byKid.get(kid[name] as string) as KeyEntry;
    for (const entry of withPub.filter((k) => k.type.algorithm === 'GENERIC_DER')) expect(entry.pubkey, `${entry.label}: GENERIC_DER`).toBeUndefined();
    const pqc = pqcKids.map((k) => byKid.get(k) as KeyEntry);
    expect(pqc.every((k) => k !== undefined)).toBe(true);
    if (listOn) {
      for (const name of ['ed25519', 'p256', 'x25519Imported']) {
        const got = await client.keys.get(kid[name] as string);
        expect(same(ours(name).pubkey, got.pubkey), `${name}: listed pubkey equals get's`).toBe(true);
      }
      expect(ours('aes').pubkey).toBeUndefined();
      for (const entry of pqc) expect(entry.pubkey).toHaveLength(1184);
      const get0 = await client.keys.get(pqcKids[0] as string);
      expect(same(pqc[0]?.pubkey, get0.pubkey)).toBe(true);
      log('policy on', { ed25519: ours('ed25519').pubkey?.length, p256: ours('p256').pubkey?.length, x25519Imported: ours('x25519Imported').pubkey?.length, mlkem768: pqc.map((k) => k.pubkey?.length), records: withPub.length });
    } else {
      expect(withPub.every((k) => k.pubkey === undefined)).toBe(true);
      log('policy off', { records: withPub.length, withPubkey: withPub.filter((k) => k.pubkey !== undefined).length });
    }
  }, 120_000);

  // verifies: REQ-KEY-010, REQ-TEST-014
  it('cuts a /pubkey page after 3 ML-KEM public keys with pubkey_in_list; without it the page is the plain one', async () => {
    const plain = await client.keys.listAll();
    const start = plain.findIndex((k) => k.kid === pqcKids[0]);
    // No unreadable record on the module: an entry's index is its slot.
    expect(plain.slice(start, start + PQC_KEYS).map((k) => k.kid)).toEqual(pqcKids);
    const page = await client.keys.list({ offset: start, count: 15, withPubkey: true });
    log('page from the first ML-KEM key', { offset: start, total: page.total, listed: page.listed, entries: page.keys.length, pubkeys: page.keys.filter((k) => k.pubkey !== undefined).length });
    if (listOn) {
      expect(page.listed).toBe(3);
      expect(page.keys.map((k) => k.kid)).toEqual(pqcKids.slice(0, 3));
      expect(page.keys.every((k) => k.pubkey?.length === 1184)).toBe(true);
    } else {
      expect(page.listed).toBe(Math.min(15, page.total - start));
      expect(page.keys.slice(0, PQC_KEYS).map((k) => k.kid)).toEqual(pqcKids);
      expect(page.keys.every((k) => k.pubkey === undefined)).toBe(true);
    }
  }, 60_000);

  // verifies: REQ-KEY-011
  it('filters a search by type and by mode: ECDH also matches an ECDH_RAW key, ECDH_RAW only that one; no fit is an empty page', async () => {
    const find = async (filter: { type?: 'SECP256R1' | 'CURVE25519' | 'ED448' | 'MLKEM768'; mode?: 'ECDH' | 'ECDH_RAW' | 'ExDSA' }): Promise<string[]> => {
      const page = await client.keys.search({ descr: prefix, match: 'prefix', ...filter });
      return page.keys.map((k) => k.kid).sort();
    };
    const sorted = (...names: string[]): string[] => names.map((n) => kid[n] as string).sort();
    const bySecp = await find({ type: 'SECP256R1' });
    const byCurve = await find({ type: 'CURVE25519' });
    const byMlkem = await find({ type: 'MLKEM768' });
    const ecdh = await find({ mode: 'ECDH' });
    const raw = await find({ mode: 'ECDH_RAW' });
    const exdsa = await find({ mode: 'ExDSA' });
    const curveRaw = await find({ type: 'CURVE25519', mode: 'ECDH_RAW' });
    const none = await client.keys.search({ descr: prefix, match: 'prefix', type: 'ED448' });
    log('filters', { bySecp: bySecp.length, byCurve: byCurve.length, byMlkem: byMlkem.length, ecdh: ecdh.length, raw: raw.length, exdsa: exdsa.length, curveRaw: curveRaw.length, none: none.keys.length });
    expect(bySecp).toEqual(sorted('p256'));
    expect(byCurve).toEqual(sorted('x25519Imported', 'x25519Raw', 'x25519'));
    expect(byMlkem).toEqual([...pqcKids].sort());
    expect(ecdh).toContain(kid['x25519Raw']);
    expect(ecdh).toEqual(expect.arrayContaining(sorted('p256', 'x25519', 'x25519Imported')));
    expect(ecdh).not.toContain(kid['aes']);
    expect(ecdh).not.toContain(kid['ed25519']);
    expect(raw).toEqual(sorted('x25519Raw'));
    expect(raw).not.toContain(kid['x25519']);
    expect(exdsa).toEqual(sorted('ed25519', 'p256'));
    expect(curveRaw).toEqual(sorted('x25519Raw'));
    expect(none.keys).toEqual([]);
    expect(none.listed).toBe(0);
  }, 60_000);

  // verifies: REQ-KEY-012, REQ-TEST-014
  it('returns the ED25519 public key get returns from a search with returnPubkey under pubkey_in_search, none without it', async () => {
    const page = await client.keys.search({ descr: prefix, match: 'prefix', type: 'ED25519', returnPubkey: true });
    expect(page.keys.map((k) => k.kid)).toEqual([kid['ed25519']]);
    const got = await client.keys.get(kid['ed25519'] as string);
    const plain = await client.keys.search({ descr: prefix, match: 'prefix', type: 'ED25519' });
    expect(plain.keys[0]?.pubkey).toBeUndefined();
    const aes = await client.keys.search({ descr: prefix, match: 'prefix', type: 'AES256', returnPubkey: true });
    expect(aes.keys.map((k) => k.kid)).toEqual([kid['aes']]);
    expect(aes.keys[0]?.pubkey).toBeUndefined();
    log(searchOn ? 'search policy on' : 'search policy off', { pubkeyBytes: page.keys[0]?.pubkey?.length ?? 0, equalsGet: same(page.keys[0]?.pubkey, got.pubkey) });
    if (searchOn) expect(same(page.keys[0]?.pubkey, got.pubkey)).toBe(true);
    else expect(page.keys[0]?.pubkey).toBeUndefined();
  }, 60_000);

  // verifies: REQ-KEY-013
  it('createWithRecord: a SECP256R1 record equals its list entry and its public key equals get’s; without the flag no public key', async () => {
    const descr = withSuffix(prefix, 8);
    const label = keys.label();
    const created = await client.keys.createWithRecord({ label, type: 'SECP256R1', mode: 'ECDH,ExDSA', descr, returnPubkey: true });
    keys.track(created.kid);
    const entry = (await client.keys.listAll()).find((k) => k.kid === created.kid) as KeyEntry;
    const got = await client.keys.get(created.kid);
    log('createWithRecord SECP256R1', { record: created.record !== undefined, type: created.record?.type?.raw, pubkeyBytes: created.record?.pubkey?.length });
    expect(entry).toBeDefined();
    expect(created.record).toBeDefined();
    expect(created.record?.type).toEqual(entry.type);
    expect(created.record?.label).toBe(label);
    expect(created.record?.label).toBe(entry.label);
    expect(same(created.record?.descr, entry.descr)).toBe(true);
    expect(created.record?.created).toBe(entry.created);
    expect(created.record?.updated).toBe(entry.updated);
    expect(created.record?.pubkey).toHaveLength(33);
    expect(same(created.record?.pubkey, got.pubkey)).toBe(true);

    const without = await client.keys.createWithRecord({ label: keys.label(), type: 'SECP256R1' });
    keys.track(without.kid);
    // The library's SECP mode default (ECDH) shows in the record.
    expect(without.record?.type?.algorithm).toBe('SECP256R1');
    expect(without.record?.type?.flags).toContain('ECDH');
    expect(without.record?.type?.flags).not.toContain('ExDSA');
    expect(without.record?.pubkey).toBeUndefined();
  }, 60_000);

  // verifies: REQ-KEY-013
  it('deriveWithRecord: a derived AES256 key returns its record without a public key; a CURVE25519 target with one equal to get’s', async () => {
    const parent = await keys.create({ type: 'SHA2-256' });
    const label = keys.label();
    const aes = await client.keys.deriveWithRecord({ kid: parent, label, type: 'AES256', hkdfSalt: withSuffix(prefix, 9), returnPubkey: true });
    keys.track(aes.kid);
    const entry = (await client.keys.listAll()).find((k) => k.kid === aes.kid) as KeyEntry;
    log('deriveWithRecord AES256', { record: aes.record !== undefined, type: aes.record?.type?.raw, pubkey: aes.record?.pubkey !== undefined });
    expect(aes.record).toBeDefined();
    expect(aes.record?.type?.algorithm).toBe('AES256');
    expect(aes.record?.type).toEqual(entry.type);
    expect(aes.record?.label).toBe(label);
    expect(aes.record?.pubkey).toBeUndefined();

    const curve = await client.keys.deriveWithRecord({ kid: parent, label: keys.label(), type: 'CURVE25519', returnPubkey: true });
    keys.track(curve.kid);
    const got = await client.keys.get(curve.kid);
    log('deriveWithRecord CURVE25519', { type: curve.record?.type?.raw, pubkeyBytes: curve.record?.pubkey?.length, equalsGet: same(curve.record?.pubkey, got.pubkey) });
    expect(curve.record?.pubkey).toHaveLength(32);
    expect(same(curve.record?.pubkey, got.pubkey)).toBe(true);
  }, 60_000);
});
