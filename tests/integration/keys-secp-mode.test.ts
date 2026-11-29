// Live: the key-create vocabulary of firmware 1.3.1 — the 24 types and the flags
// each gets (OAS 4742-4761), the modes `ECDH_RAW` and `HPKE`, the `SHA1` OTP
// seed — and the library's `mode: ECDH` default for SECP keys on create and
// import (ARCHITECTURE.md §6 quirk 11), on EHEMTEST keys only. Findings go to
// the run log (prefix `[secp-mode]`). The agreement asks for the raw secret only
// with the device policy `raw_ecdh_enabled`, and for its SHA2-256 digest
// otherwise (OAS 6590-6598; REQ-TEST-014): both show that the key agrees.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { KEY_CREATE } from '../../src/api/keymgmt.js';
import { invoke } from '../../src/api/core.js';
import { contextOf } from '../../src/client.js';
import { type HemClient, KEY_TYPES, type KeyEntry, type KeyType } from '../../src/index.js';
import { describeDevice, deviceClient, itLater } from '../support/integration-env.js';
import { readDevicePolicy } from '../support/policy.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[secp-mode] ${label}: ${JSON.stringify(value)}\n`);
}

const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i]);

/** A local P-256 public key in compressed X9.63 form, as the device takes SECP keys. */
async function localP256Compressed(): Promise<Uint8Array> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])) as CryptoKeyPair;
  const uncompressed = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)); // 0x04 || x || y, 65 bytes
  const yIsOdd = ((uncompressed[64] as number) & 1) === 1;
  return Uint8Array.from([yIsOdd ? 3 : 2, ...uncompressed.slice(1, 33)]);
}

/**
 * The type string a key created by the library without a mode gets (OAS 4742-4761):
 * `SECP*` with the library's default `ECDH`.
 */
function expectedType(type: KeyType): string {
  if (type.startsWith('SECP')) return `ATT,PKEY,ECDH,${type}`;
  if (type === 'CURVE25519' || type === 'CURVE448') return `ATT,PKEY,ECDH,${type}`;
  if (type === 'ED25519' || type === 'ED448') return `ATT,PKEY,ExDSA,${type}`;
  if (type.startsWith('MLKEM') || type.startsWith('MLDSA')) return `ATT,PKEY,PQC,${type}`;
  return `ATT,${type}`;
}

describeDevice('key create vocabulary, and SECP keys get mode ECDH by default', () => {
  let client: HemClient;
  let keys: TestKeys;
  let peerPub: Uint8Array;
  let p256Kid: string;
  let listed: (kid: string) => Promise<KeyEntry | undefined>;
  /** No `alg` (the raw secret) with `raw_ecdh_enabled`, its SHA2-256 digest without. */
  let output: { alg?: 'SHA2-256' };

  beforeAll(async () => {
    output = (await readDevicePolicy()).includes('raw_ecdh_enabled') ? {} : { alg: 'SHA2-256' };
    log('agreement output', output.alg ?? 'raw');
    client = deviceClient();
    keys = new TestKeys(client);
    peerPub = await localP256Compressed();
    p256Kid = await keys.create({ type: 'SECP256R1' });
    listed = async (kid) => (await client.keys.listAll()).find((key) => key.kid === kid);
  }, 120_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  // verifies: REQ-KEY-001
  it('a SECP256R1 key created without a mode is listed ATT,PKEY,ECDH,SECP256R1 and completes an ECDH', async () => {
    const entry = await listed(p256Kid);
    const secret = await client.crypto.ecdh({ kid: p256Kid, peer: { pubkey: peerPub }, ...output });
    log('created without mode', { type: entry?.type.raw, secretBytes: secret.length });
    expect(entry?.type.raw).toBe('ATT,PKEY,ECDH,SECP256R1');
    expect(secret).toHaveLength(32);
  }, 60_000);

  // verifies: REQ-KEY-001
  it('records why the library supplies ECDH: a SECP256R1 key the device creates without a mode has no usage flag', async () => {
    // Sent through the binding core, past the library's default (OAS 4742-4746).
    const label = keys.label();
    const r = await invoke(contextOf(client), KEY_CREATE, { body: { label, type: 'SECP256R1' } });
    const kid = String(r['kid']).toLowerCase();
    keys.track(kid);
    const entry = await listed(kid);
    log('device create without mode', { type: entry?.type.raw });
    expect(entry?.type.raw).toBe('ATT,PKEY,SECP256R1');
  }, 60_000);

  // verifies: REQ-KEY-001
  it('mode ECDH_RAW gives ATT,PKEY,ECDH,ECDH_RAW,SECP256R1, whose raw secret comes back without the policy', async () => {
    const kid = await keys.create({ type: 'SECP256R1', mode: 'ECDH_RAW' });
    const entry = await listed(kid);
    // OAS 474-477, 4762-4765: a key with the ECDH_RAW flag returns the raw secret (no `alg`) on both policy legs.
    const secret = await client.crypto.ecdh({ kid, peer: { pubkey: peerPub } });
    log('created with mode ECDH_RAW', { type: entry?.type.raw, rawSecretBytes: secret.length });
    expect(entry?.type.raw).toBe('ATT,PKEY,ECDH,ECDH_RAW,SECP256R1');
    expect(entry?.type.flags).toEqual(['ATT', 'PKEY', 'ECDH', 'ECDH_RAW']);
    expect(secret).toHaveLength(32);
  }, 60_000);

  // verifies: REQ-KEY-001, REQ-KEY-005
  it('mode HPKE gives an HPKE-only CURVE25519 key; a SHA1 key is ATT,SHA1', async () => {
    const hpke = await keys.create({ type: 'CURVE25519', mode: 'HPKE' });
    const sha1 = await keys.create({ type: 'SHA1' });
    const hpkeEntry = await listed(hpke);
    const sha1Entry = await listed(sha1);
    log('HPKE and SHA1 keys', { hpke: hpkeEntry?.type.raw, sha1: sha1Entry?.type.raw });
    expect(hpkeEntry?.type.raw).toBe('ATT,PKEY,HPKE,CURVE25519');
    expect(hpkeEntry?.type.flags).toEqual(['ATT', 'PKEY', 'HPKE']);
    expect(sha1Entry?.type.raw).toBe('ATT,SHA1');
    expect(sha1Entry?.type.unknown).toEqual([]);
  }, 60_000);

  // verifies: REQ-KEY-001, REQ-KEY-005
  it('creates each of the 24 types and lists it with the flags of the reference; every key is deleted again', async () => {
    const created: { type: KeyType; kid: string }[] = [];
    const scoped = new TestKeys(client);
    try {
      for (const type of KEY_TYPES) created.push({ type, kid: await scoped.create({ type }) });
      const all = await client.keys.listAll();
      const seen = created.map(({ type, kid }) => ({ type, raw: all.find((key) => key.kid === kid)?.type.raw ?? null }));
      log('the 24 types as listed', seen);
      expect(seen).toEqual(KEY_TYPES.map((type) => ({ type, raw: expectedType(type) })));
    } finally {
      await scoped.cleanup();
    }
    const after = await client.keys.listAll();
    expect(created.filter(({ kid }) => after.some((key) => key.kid === kid))).toEqual([]);
  }, 600_000);

  // verifies: REQ-KEY-008
  it('a P-256 public key imported without a mode serves as the stored ECDH peer', async () => {
    const imported = await client.keys.import({ label: keys.label(), pubkey: peerPub, type: 'SECP256R1' });
    keys.track(imported);
    const entry = await listed(imported);
    const viaStored = await client.crypto.ecdh({ kid: p256Kid, peer: { extKid: imported }, ...output });
    const viaRaw = await client.crypto.ecdh({ kid: p256Kid, peer: { pubkey: peerPub }, ...output });
    log('imported without mode', { type: entry?.type.raw, sameSecret: same(viaStored, viaRaw) });
    expect(entry?.type.raw).toBe('ECDH,SECP256R1'); // imported keys carry neither PKEY nor ATT (OAS 5015-5016)
    expect(same(viaStored, viaRaw)).toBe(true);
  }, 60_000);

  // (todo: the step that turns this back into it() restores the tag for REQ-KEY-009 — STEP-M4A-120)
  // A firmware 1.2.2 record (REQ-TEST-011): the virtual HEM on 1.3.1 derives this target. The derive
  // redesign of STEP-M4A-120 replaces the expectation with the 1.3.1 contract's.
  itLater('STEP-M4A-120', 'records that the old firmware refused a SECP256R1 derive target (the library still sends mode ECDH for it)', async () => {
    // Probed on 2026-10-27 with no mode, ECDH and ECDH,ExDSA, from X25519 and
    // P-256 sources: always 406, while CURVE25519, ED25519, AES and SHA targets
    // derive. A second derivation from the same material is a 406 duplicate
    // (quirk 12), so each case below uses fresh material.
    const refused = await client.keys.derive({ kid: p256Kid, label: keys.label(), type: 'SECP256R1', peer: { pubkey: peerPub } }).then(
      (kid) => { keys.track(kid); return { kind: 'derived' as const, kid }; },
      (error: unknown) => ({ kind: 'error' as const, name: (error as Error).name, status: (error as { status?: number }).status }),
    );
    const control = await client.keys.derive({ kid: p256Kid, label: keys.label(), type: 'CURVE25519', peer: { pubkey: peerPub } });
    keys.track(control);
    const entry = await listed(control);
    log('derive SECP256R1 target without mode', refused);
    log('derive CURVE25519 target from the same source', { type: entry?.type.raw });
    expect(refused).toEqual({ kind: 'error', name: 'HemOperationFailedError', status: 406 });
    expect(entry?.type.flags).toContain('ECDH');
  }, 60_000);

  // verifies: REQ-KEY-001
  it('an explicit mode is kept: ExDSA gives a key without the ECDH flag', async () => {
    const signer = await keys.create({ type: 'SECP256R1', mode: 'ExDSA' });
    const entry = await listed(signer);
    log('created with mode ExDSA', { type: entry?.type.raw });
    expect(entry?.type.raw).toBe('ATT,PKEY,ExDSA,SECP256R1');
  }, 60_000);
});
