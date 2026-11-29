// Live: ML-KEM encaps/decaps for the three parameter sets, ML-DSA sign/verify in
// its five modes and for every parameter set, and X-Wing encaps/decaps on one
// token for both key scopes, on EHEMTEST keys only. The raw reply of a failed
// ML-DSA verification is checked too (ARCHITECTURE.md §6 quirk 3, fixed in
// 1.3.1: 200 verified: false). Findings go to the run log (prefix `[pqc]`).
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { invokeRaw } from '../../src/api/core.js';
import { CRYPTO_MLDSA_VERIFY } from '../../src/api/crypto.js';
import { contextOf } from '../../src/client.js';
import {
  HemBadRequestError,
  type HemClient,
  HemError,
  HemNotFoundError,
  HemOperationFailedError,
  MLDSA_MODES,
  type MldsaMode,
  XWING_CIPHERTEXT_BYTES,
  XWING_PUBLIC_KEY_BYTES,
} from '../../src/index.js';
import type { FetchFunction } from '../../src/transport/transport.js';
import { describeDevice, deviceClient, deviceTransport } from '../support/integration-env.js';
import { claimsOf } from '../support/login.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[pqc] ${label}: ${JSON.stringify(value)}\n`);
}

const b64 = (data: Uint8Array): string => btoa(String.fromCharCode(...data));
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i]);
const enc = (text: string): Uint8Array => new TextEncoder().encode(text);
const MSG = enc('EHEMTEST post-quantum 2026-10-27');
const KEYGEN_TIMEOUT = 180_000;
const randomKid = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** SHAKE256 with a 64-byte output (FIPS 202), from node:crypto. */
const shake256 = (...parts: Uint8Array[]): Uint8Array => {
  const hash = createHash('shake256', { outputLength: 64 });
  for (const part of parts) hash.update(part);
  return new Uint8Array(hash.digest());
};

/** External mu of FIPS 204 for the empty context: SHAKE256(SHAKE256(pk, 64) || 0x00 || 0x00 || message, 64) (OAS 7606-7610). */
const mu = (pk: Uint8Array, message: Uint8Array): Uint8Array => shake256(shake256(pk), Uint8Array.from([0, 0]), message);

/** The input of each ML-DSA mode for one message: the message, its digest or its mu. */
function modeInput(mode: MldsaMode, pk: Uint8Array, message: Uint8Array): Uint8Array {
  if (mode === 'ML-DSA') return message;
  if (mode === 'ML-DSA-mu') return mu(pk, message);
  const hash = { 'HashML-DSA-SHA256': 'sha256', 'HashML-DSA-SHA384': 'sha384', 'HashML-DSA-SHA512': 'sha512' }[mode];
  return new Uint8Array(createHash(hash as string).update(message).digest());
}

/** Wraps the Node transport: counts the login proofs and keeps the bearer of every other request. */
class Recorder {
  proofs = 0;
  readonly bearers: string[] = [];
  readonly fetch: FetchFunction;

  constructor(inner: FetchFunction = deviceTransport()) {
    this.fetch = async (input, init) => {
      const auth = (init.headers as Record<string, string> | undefined)?.['Authorization'];
      if (auth?.startsWith('Bearer ')) this.bearers.push(auth.slice('Bearer '.length));
      if (init.method === 'POST' && new URL(input).pathname === '/api/auth/token') this.proofs += 1;
      return inner(input, init);
    };
  }
}

describeDevice('ML-KEM, ML-DSA and X-Wing on the device', () => {
  let client: HemClient;
  let keys: TestKeys;
  let kemKid: string;
  let dsaKid: string;

  beforeAll(async () => {
    client = deviceClient();
    keys = new TestKeys(client);
    const t0 = Date.now();
    kemKid = await client.keys.create({ label: keys.label(), type: 'MLKEM768' }, { timeoutMs: KEYGEN_TIMEOUT });
    keys.track(kemKid);
    const t1 = Date.now();
    dsaKid = await client.keys.create({ label: keys.label(), type: 'MLDSA65' }, { timeoutMs: KEYGEN_TIMEOUT });
    keys.track(dsaKid);
    const t2 = Date.now();
    log('key generation ms', { MLKEM768: t1 - t0, MLDSA65: t2 - t1 });
  }, KEYGEN_TIMEOUT * 2 + 10_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  /** A created test key of `type` (and `mode`), tracked for cleanup. */
  async function createKey(type: Parameters<HemClient['keys']['create']>[0]['type'], mode?: Parameters<HemClient['keys']['create']>[0]['mode']): Promise<string> {
    const kid = await client.keys.create({ label: keys.label(), type, ...(mode === undefined ? {} : { mode }) }, { timeoutMs: KEYGEN_TIMEOUT });
    keys.track(kid);
    return kid;
  }

  // verifies: REQ-OPS-011, REQ-OPS-012
  it.each([
    ['MLKEM512', 768],
    ['MLKEM768', 1088],
    ['MLKEM1024', 1568],
  ] as const)('%s: encapsulation gives a %i-byte ciphertext and a 32-byte secret; decapsulation recovers it and names the set', async (type, ctBytes) => {
    const kid = type === 'MLKEM768' ? kemKid : await createKey(type);
    const encapsulated = await client.crypto.mlkemEncaps({ kid });
    const decapsulated = await client.crypto.mlkemDecaps({ kid, ct: encapsulated.ciphertext });
    log(`ML-KEM ${type}`, { alg: encapsulated.alg, ssBytes: encapsulated.sharedSecret.length, ctBytes: encapsulated.ciphertext.length, decapsAlg: decapsulated.alg, equal: same(decapsulated.sharedSecret, encapsulated.sharedSecret) });
    expect(encapsulated.alg).toBe(type);
    expect(encapsulated.sharedSecret).toHaveLength(32);
    expect(encapsulated.ciphertext).toHaveLength(ctBytes);
    expect(decapsulated.alg).toBe(type);
    expect(same(decapsulated.sharedSecret, encapsulated.sharedSecret)).toBe(true);
  }, KEYGEN_TIMEOUT + 60_000);

  // verifies: REQ-OPS-012
  it('a tampered ciphertext decapsulates without error to another secret (implicit rejection); a 768-byte one on an MLKEM768 key is 400', async () => {
    const encapsulated = await client.crypto.mlkemEncaps({ kid: kemKid });
    const tampered = Uint8Array.from(encapsulated.ciphertext);
    tampered[0] = (tampered[0] as number) ^ 0xff;
    const other = await client.crypto.mlkemDecaps({ kid: kemKid, ct: tampered });
    log('ML-KEM decaps of a tampered ciphertext', { alg: other.alg, ssBytes: other.sharedSecret.length, equal: same(other.sharedSecret, encapsulated.sharedSecret) });
    expect(other.alg).toBe('MLKEM768');
    expect(other.sharedSecret).toHaveLength(32);
    expect(same(other.sharedSecret, encapsulated.sharedSecret)).toBe(false);
    await expect(client.crypto.mlkemDecaps({ kid: kemKid, ct: new Uint8Array(768).fill(1) })).rejects.toThrow(HemBadRequestError);
  }, 60_000);

  // verifies: REQ-OPS-011
  it('encapsulation to an ML-DSA key is HemBadRequestError, to an unknown KID HemNotFoundError', async () => {
    const dsa44 = await createKey('MLDSA44');
    await expect(client.crypto.mlkemEncaps({ kid: dsa44 })).rejects.toThrow(HemBadRequestError);
    await expect(client.crypto.mlkemEncaps({ kid: randomKid() })).rejects.toThrow(HemNotFoundError);
  }, KEYGEN_TIMEOUT + 30_000);

  // verifies: REQ-OPS-013, REQ-OPS-014
  it('signs with ML-DSA-65 in each of the five modes; each signature is 3309 bytes and verifies in its mode', async () => {
    const pk = (await client.keys.get(dsaKid)).pubkey as Uint8Array;
    expect(pk).toHaveLength(1952);
    const outcome: Record<string, unknown> = {};
    for (const mode of MLDSA_MODES) {
      const msg = modeInput(mode, pk, MSG);
      const signed = await client.crypto.mldsaSign({ kid: dsaKid, msg, mode });
      const verified = await client.crypto.mldsaVerify({ kid: dsaKid, msg, sign: signed.signature, mode });
      outcome[mode] = { alg: signed.alg, signatureBytes: signed.signature.length, verified };
      expect(signed.alg).toBe('MLDSA65');
      expect(signed.signature).toHaveLength(3309);
      expect(verified, mode).toBe(true);
      if (mode === 'ML-DSA-mu') {
        // External mu gives an ordinary pure signature of the message (OAS 7606-7610).
        const asPure = await client.crypto.mldsaVerify({ kid: dsaKid, msg: MSG, sign: signed.signature });
        outcome['ML-DSA-mu as pure'] = asPure;
        expect(asPure).toBe(true);
      }
      if (mode === 'HashML-DSA-SHA256') {
        // A HashML-DSA signature verifies only as HashML-DSA with the same hash.
        const asPure = await client.crypto.mldsaVerify({ kid: dsaKid, msg, sign: signed.signature });
        outcome['HashML-DSA-SHA256 as pure'] = asPure;
        expect(asPure).toBe(false);
      }
    }
    log('ML-DSA modes', outcome);
  }, 120_000);

  // verifies: REQ-OPS-013, REQ-OPS-014
  it('a context changes the validity: a signature with a context verifies only with the same context', async () => {
    const ctx = enc('EHEMTEST');
    const withCtx = await client.crypto.mldsaSign({ kid: dsaKid, msg: MSG, ctx });
    const outcome = {
      sameCtx: await client.crypto.mldsaVerify({ kid: dsaKid, msg: MSG, sign: withCtx.signature, ctx }),
      noCtx: await client.crypto.mldsaVerify({ kid: dsaKid, msg: MSG, sign: withCtx.signature }),
      otherCtx: await client.crypto.mldsaVerify({ kid: dsaKid, msg: MSG, sign: withCtx.signature, ctx: enc('EHEMTESU') }),
    };
    log('ML-DSA with context', { signatureBytes: withCtx.signature.length, ...outcome });
    expect(withCtx.signature).toHaveLength(3309);
    expect(outcome).toEqual({ sameCtx: true, noCtx: false, otherCtx: false });
  }, 60_000);

  // verifies: REQ-OPS-004, REQ-OPS-014
  it('a bad signature: the device answers 200 verified: false, and the library returns false', async () => {
    const signed = await client.crypto.mldsaSign({ kid: dsaKid, msg: MSG });
    const bad = Uint8Array.from(signed.signature);
    bad[100] = (bad[100] as number) ^ 0x01;
    const t0 = Date.now();
    // The raw reply, below the verdict reader: firmware 1.2.2 put an internal code into the status line here (quirk 3).
    const raw = await invokeRaw(contextOf(client), CRYPTO_MLDSA_VERIFY, { params: { kid: dsaKid }, body: { kid: dsaKid, msg: b64(MSG), sign: b64(bad) } }).then(
      (response) => ({ kind: 'reply' as const, status: response.status, body: response.text() }),
      (error: unknown) => ({ kind: 'error' as const, name: (error as Error).name, status: error instanceof HemError ? error.status : undefined }),
    );
    log('bad ML-DSA signature, raw reply', { ...raw, ms: Date.now() - t0 });
    expect(raw).toMatchObject({ kind: 'reply', status: 200 });
    expect(JSON.parse((raw as { body: string }).body)).toEqual({ verified: false });
    const wrongMessage = await client.crypto.mldsaVerify({ kid: dsaKid, msg: enc('EHEMTEST other'), sign: signed.signature });
    const result = await client.crypto.mldsaVerify({ kid: dsaKid, msg: MSG, sign: bad });
    log('library mldsaVerify', { badSignature: result, wrongMessage });
    expect(result).toBe(false);
    expect(wrongMessage).toBe(false);
  }, 120_000);

  // verifies: REQ-OPS-004, REQ-OPS-014
  it.each([
    ['MLDSA44', 2420, 4627],
    ['MLDSA65', 3309, 2420],
    ['MLDSA87', 4627, 3309],
  ] as const)('%s: good true, bad and wrong message false, another parameter set size false', async (type, size, otherSize) => {
    const kid = type === 'MLDSA65' ? dsaKid : await createKey(type);
    const short = enc('EHEMTEST ml-dsa');
    const { signature } = await client.crypto.mldsaSign({ kid, msg: short });
    expect(signature).toHaveLength(size);
    const bad = Uint8Array.from(signature);
    bad[0] = (bad[0] as number) ^ 0x01;
    const outcome = {
      good: await client.crypto.mldsaVerify({ kid, msg: short, sign: signature }),
      bad: await client.crypto.mldsaVerify({ kid, msg: short, sign: bad }),
      wrongMessage: await client.crypto.mldsaVerify({ kid, msg: MSG, sign: signature }),
      // OAS 7722-7728: a signature of another size is verified: false, not an error.
      otherSize: await client.crypto.mldsaVerify({ kid, msg: short, sign: new Uint8Array(otherSize).fill(1) }),
    };
    log(`ML-DSA verify ${type}`, outcome);
    expect(outcome).toEqual({ good: true, bad: false, wrongMessage: false, otherSize: false });
  }, KEYGEN_TIMEOUT + 60_000);

  // verifies: REQ-OPS-004, REQ-OPS-014
  it('raises HemNotFoundError for an unknown KID instead of answering false', async () => {
    const { signature } = await client.crypto.mldsaSign({ kid: dsaKid, msg: MSG });
    await expect(client.crypto.mldsaVerify({ kid: randomKid(), msg: MSG, sign: signature })).rejects.toThrow(HemNotFoundError);
  }, 60_000);

  // verifies: REQ-OPS-021, REQ-OPS-022, REQ-AUTH-005
  it('X-Wing: encapsulation returns 32 and 1120 bytes after one login for both scopes, and decapsulation recovers the secret on the same token', async () => {
    const xKid = await createKey('CURVE25519', 'ECDH');
    const recorder = new Recorder();
    const fresh = deviceClient({ fetch: recorder.fetch });
    const encapsulated = await fresh.crypto.xwingEncaps({ kid: kemKid, extKid: xKid });
    const decapsulated = await fresh.crypto.xwingDecaps({ kid: kemKid, extKid: xKid, ct: encapsulated.ciphertext });
    // The pair's token also serves keys.get of either key (OAS 286): the X-Wing public key pk_M || pk_X.
    const pkM = (await fresh.keys.get(kemKid)).pubkey as Uint8Array;
    const pkX = (await fresh.keys.get(xKid)).pubkey as Uint8Array;
    const claims = claimsOf(recorder.bearers[0] as string);
    log('X-Wing round trip', {
      alg: encapsulated.alg,
      ssBytes: encapsulated.sharedSecret.length,
      ctBytes: encapsulated.ciphertext.length,
      decapsAlg: decapsulated.alg,
      equal: same(decapsulated.sharedSecret, encapsulated.sharedSecret),
      logins: recorder.proofs,
      bearers: new Set(recorder.bearers).size,
      tokenScope: claims['scope'],
      publicKeyBytes: pkM.length + pkX.length,
    });
    expect(encapsulated.alg).toBe('X-Wing');
    expect(encapsulated.sharedSecret).toHaveLength(32);
    expect(encapsulated.ciphertext).toHaveLength(XWING_CIPHERTEXT_BYTES);
    expect(decapsulated).toEqual({ alg: 'X-Wing', sharedSecret: encapsulated.sharedSecret });
    expect(recorder.proofs).toBe(1);
    expect(new Set(recorder.bearers).size).toBe(1);
    expect(claims['scope']).toEqual([`keymgmt:use:${kemKid}`, `keymgmt:use:${xKid}`]);
    expect(pkM.length + pkX.length).toBe(XWING_PUBLIC_KEY_BYTES);

    // Implicit rejection for ct_M; a low-order ct_X (32 zero bytes) fails the X25519 step (OAS 7272-7273, 7319-7320).
    const changedM = Uint8Array.from(encapsulated.ciphertext);
    changedM[0] = (changedM[0] as number) ^ 0x01;
    const other = await fresh.crypto.xwingDecaps({ kid: kemKid, extKid: xKid, ct: changedM });
    const zeroX = Uint8Array.from(encapsulated.ciphertext);
    zeroX.fill(0, 1088);
    const lowOrder = await fresh.crypto.xwingDecaps({ kid: kemKid, extKid: xKid, ct: zeroX }).catch((e: unknown) => e);
    log('X-Wing changed ct_M / zero ct_X', { changedM: { alg: other.alg, equal: same(other.sharedSecret, encapsulated.sharedSecret) }, zeroX: lowOrder instanceof Error ? `${lowOrder.name} ${(lowOrder as HemError).status}` : 'secret' });
    expect(other.alg).toBe('X-Wing');
    expect(same(other.sharedSecret, encapsulated.sharedSecret)).toBe(false);
    expect(lowOrder).toBeInstanceOf(HemOperationFailedError);
    expect(recorder.proofs).toBe(1);
  }, KEYGEN_TIMEOUT + 60_000);

  // verifies: REQ-OPS-021, REQ-OPS-022
  it('X-Wing key rules: an ED25519 ext_kid is HemBadRequestError; an HPKE-mode MLKEM768 key encapsulates but does not decapsulate', async () => {
    const xKid = await createKey('CURVE25519', 'ECDH');
    const edKid = await createKey('ED25519');
    const hpkeKem = await createKey('MLKEM768', 'HPKE');
    const ed = await client.crypto.xwingEncaps({ kid: kemKid, extKid: edKid }).catch((e: unknown) => e);
    const hpke = await client.crypto.xwingEncaps({ kid: hpkeKem, extKid: xKid });
    const hpkeDecaps = await client.crypto.xwingDecaps({ kid: hpkeKem, extKid: xKid, ct: hpke.ciphertext }).catch((e: unknown) => e);
    log('X-Wing key rules', {
      ed25519ExtKid: ed instanceof Error ? `${ed.name} ${(ed as HemError).status}` : 'accepted',
      hpkeModeEncaps: { alg: hpke.alg, ctBytes: hpke.ciphertext.length },
      hpkeModeDecaps: hpkeDecaps instanceof Error ? `${hpkeDecaps.name} ${(hpkeDecaps as HemError).status}` : 'accepted',
    });
    expect(ed).toBeInstanceOf(HemBadRequestError);
    expect(hpke.ciphertext).toHaveLength(XWING_CIPHERTEXT_BYTES);
    expect(hpkeDecaps).toBeInstanceOf(HemBadRequestError);
  }, KEYGEN_TIMEOUT * 2 + 60_000);
});
