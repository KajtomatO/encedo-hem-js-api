// Live: random bytes, KDF output and HOTP / TOTP of firmware 1.3.1 (OAS 5572-5733,
// 6739-7005). Random with a cached token of another scope; KDF and OTP on keys
// whose secret is known off the device — a SHA2-256 and a SHA1 key derived from a
// CURVE25519 parent and a local X25519 peer (tests/support/derive-ref.ts) — so the
// outputs are compared byte for byte with a local HKDF, SP 800-108, RFC 4226 and
// RFC 6238; and on created keys whose secret never leaves the device. EHEMTEST keys
// only; findings go to the run log (prefix `[rko]`). Policy-independent.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { HemBadRequestError, type HemClient } from '../../src/index.js';
import type { FetchFunction } from '../../src/transport/transport.js';
import { deriveLocally, hmacSha256Local, kidOf } from '../support/derive-ref.js';
import { describeDevice, deviceClient, deviceTransport } from '../support/integration-env.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[rko] ${label}: ${JSON.stringify(value)}\n`);
}

const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const enc = (text: string): Uint8Array => new TextEncoder().encode(text);
/** A 32-bit big-endian integer. */
const be32 = (value: number): Uint8Array => Uint8Array.from([value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]);

/** A fresh local X25519 key pair: its raw public key and the ECDH secret with a device public key. */
async function localX25519(): Promise<{ pub: Uint8Array; agree: (peer: Uint8Array) => Promise<Uint8Array> }> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return {
    pub,
    agree: async (peer) => {
      const key = await crypto.subtle.importKey('raw', peer as BufferSource, { name: 'X25519' }, false, []);
      return new Uint8Array(await crypto.subtle.deriveBits({ name: 'X25519', public: key }, pair.privateKey, 256));
    },
  };
}

/** HKDF-SHA256 (RFC 5869) through Web Crypto. */
async function hkdfSha256(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, key, length * 8));
}

/** SP 800-108r1 counter mode with HMAC-SHA256: K(i) = HMAC(key, [i]32 || info || [L]32) (OAS 12377-12385). */
async function sp800108Local(key: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const out: number[] = [];
  for (let i = 1; out.length < length; i++) out.push(...(await hmacSha256Local(key, Uint8Array.from([...be32(i), ...info, ...be32(length * 8)]))));
  return Uint8Array.from(out.slice(0, length));
}

/** HOTP (RFC 4226 section 5.3) with HMAC-SHA1. */
async function hotpLocal(seed: Uint8Array, counter: number, digits: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', seed as BufferSource, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const moving = new Uint8Array(8);
  new DataView(moving.buffer).setBigUint64(0, BigInt(counter));
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, moving));
  const offset = (mac[19] as number) & 0x0f;
  const binary = (((mac[offset] as number) & 0x7f) << 24) | ((mac[offset + 1] as number) << 16) | ((mac[offset + 2] as number) << 8) | (mac[offset + 3] as number);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** Wraps the Node transport: counts the login proofs and keeps the bearer of every other request. */
class Recorder {
  proofs = 0;
  readonly bearers: (string | undefined)[] = [];
  readonly fetch: FetchFunction;

  constructor(inner: FetchFunction = deviceTransport()) {
    this.fetch = async (input, init) => {
      const path = new URL(input).pathname;
      if (init.method === 'POST' && path === '/api/auth/token') this.proofs += 1;
      else if (path !== '/api/auth/token') this.bearers.push((init.headers as Record<string, string> | undefined)?.['Authorization']);
      return inner(input, init);
    };
  }
}

describeDevice('random bytes, KDF output and HOTP / TOTP', () => {
  let client: HemClient;
  let keys: TestKeys;
  let local: Awaited<ReturnType<typeof localX25519>>;
  let parentKid: string;
  let z: Uint8Array;

  beforeAll(async () => {
    client = deviceClient();
    keys = new TestKeys(client);
    parentKid = await keys.create({ type: 'CURVE25519' });
    const parentPub = (await client.keys.get(parentKid)).pubkey;
    if (parentPub === undefined) throw new Error('the CURVE25519 parent has no public key in keys.get');
    local = await localX25519();
    z = await local.agree(parentPub);
  }, 120_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  /** Derive from the parent and the local peer, with a fresh label; the key is remembered for cleanup. */
  const derive = async (type: 'SHA2-256' | 'SHA1', salt: Uint8Array): Promise<{ kid: string; secret: Uint8Array }> => {
    const kid = await client.keys.derive({ kid: parentKid, label: keys.label(), type, peer: { pubkey: local.pub }, hkdfSalt: salt });
    keys.track(kid);
    const secret = await deriveLocally(z, type, salt);
    expect(kid, `${type}: the derived key is the local derivation`).toBe(await kidOf(secret));
    return { kid, secret };
  };

  // verifies: REQ-OPS-017
  it('returns 32 bytes without a length, 1 and 8192 bytes when asked, and two draws differ', async () => {
    const random = deviceClient();
    const fallback = await random.crypto.random();
    const one = await random.crypto.random(1);
    const most = await random.crypto.random(8192);
    const again = await random.crypto.random(8192);
    log('random', { default: fallback.length, one: one.length, most: most.length, drawsDiffer: hex(most) !== hex(again) });
    expect(fallback).toHaveLength(32);
    expect(one).toHaveLength(1);
    expect(most).toHaveLength(8192);
    expect(again).toHaveLength(8192);
    expect(hex(most)).not.toBe(hex(again));
  }, 60_000);

  // verifies: REQ-OPS-017, REQ-AUTH-030
  it('random with the cached keymgmt:use:<kid> token of a preceding key operation: no extra login, the same bearer', async () => {
    const recorder = new Recorder();
    const recording = deviceClient({ fetch: recorder.fetch });
    const kid = await keys.create({ type: 'SHA2-256' });
    const proofsBefore = recorder.proofs;
    await recording.crypto.hmac({ kid, msg: enc('EHEMTEST any-token') });
    const afterKeyOperation = recorder.proofs;
    const bytes = await recording.crypto.random(32);
    const bytes8192 = await recording.crypto.random(8192);
    const sent = recorder.bearers.slice(-3);
    log('random with another scope', { loginsForHmac: afterKeyOperation - proofsBefore, loginsForRandom: recorder.proofs - afterKeyOperation, sameBearer: new Set(sent).size === 1 });
    expect(afterKeyOperation - proofsBefore).toBe(1);
    expect(recorder.proofs).toBe(afterKeyOperation);
    expect(bytes).toHaveLength(32);
    expect(bytes8192).toHaveLength(8192);
    expect(sent.every((bearer) => bearer !== undefined)).toBe(true);
    expect(new Set(sent).size).toBe(1);
  }, 60_000);

  // verifies: REQ-OPS-018
  it('HKDF on a derived SHA2-256 key equals the local RFC 5869 derivation (16, 42 and 128 bytes, with and without salt and info)', async () => {
    const { kid, secret } = await derive('SHA2-256', enc('EHEMTEST kdf parent'));
    const salt = enc('EHEMTEST salt');
    const info = enc('EHEMTEST info');
    const cases = [
      { length: 16, salt, info },
      { length: 42, salt, info },
      { length: 128, salt: undefined, info: undefined },
      { length: 32, salt: undefined, info },
    ];
    const outcomes: boolean[] = [];
    for (const c of cases) {
      const okm = await client.crypto.kdf({ kid, alg: 'HKDF', length: c.length, salt: c.salt, info: c.info });
      const expected = await hkdfSha256(secret, c.salt ?? new Uint8Array(0), c.info ?? new Uint8Array(0), c.length);
      outcomes.push(hex(okm) === hex(expected));
      expect(okm).toHaveLength(c.length);
      expect(hex(okm), `HKDF length ${c.length}`).toBe(hex(expected));
    }
    log('HKDF byte-exact', outcomes);
  }, 120_000);

  // verifies: REQ-OPS-018
  it('SP800-108 on a derived SHA2-256 key equals the local counter-mode KDF (16, 32, 64, 128 bytes; without info)', async () => {
    const { kid, secret } = await derive('SHA2-256', enc('EHEMTEST sp800-108 parent'));
    const info = Uint8Array.from([...enc('EHEMTEST label'), 0, ...enc('context')]);
    for (const length of [16, 32, 64, 128]) {
      const okm = await client.crypto.kdf({ kid, alg: 'SP800-108', length, info });
      expect(hex(okm), `SP800-108 length ${length}`).toBe(hex(await sp800108Local(secret, info, length)));
    }
    const bare = await client.crypto.kdf({ kid, alg: 'SP800-108', length: 48 });
    expect(hex(bare)).toBe(hex(await sp800108Local(secret, new Uint8Array(0), 48)));
    log('SP800-108 byte-exact', 'lengths 16, 32, 64, 128 and 48 without info');
  }, 120_000);

  // verifies: REQ-OPS-018, REQ-OPS-001, REQ-API-002
  it('on a created SHA2-256 key: SP800-108 of 32 bytes is the device HMAC of [1]32 || info || [256]32; HKDF is stable per salt; a SHA3-256 key is 400', async () => {
    const kid = await keys.create({ type: 'SHA2-256' });
    const info = enc('EHEMTEST fixed input');
    const okm = await client.crypto.kdf({ kid, alg: 'SP800-108', length: 32, info });
    const mac = await client.crypto.hmac({ kid, msg: Uint8Array.from([...be32(1), ...info, ...be32(256)]) });
    const salt = enc('EHEMTEST salt A');
    const h16 = await client.crypto.kdf({ kid, alg: 'HKDF', length: 16, salt });
    const h16again = await client.crypto.kdf({ kid, alg: 'HKDF', length: 16, salt });
    const h16other = await client.crypto.kdf({ kid, alg: 'HKDF', length: 16, salt: enc('EHEMTEST salt B') });
    const h128 = await client.crypto.kdf({ kid, alg: 'HKDF', length: 128, salt });
    const sha3 = await keys.create({ type: 'SHA3-256' });
    const refused = await client.crypto.kdf({ kid: sha3, alg: 'HKDF', length: 32 }).catch((e: unknown) => e);
    log('KDF on a created key', { spEqualsHmac: hex(okm) === hex(mac), hkdfStable: hex(h16) === hex(h16again), hkdfSaltMatters: hex(h16) !== hex(h16other), h128: h128.length, sha3: `${(refused as Error).name} ${(refused as HemBadRequestError).status}` });
    expect(hex(okm)).toBe(hex(mac));
    expect(h16).toHaveLength(16);
    expect(hex(h16)).toBe(hex(h16again));
    expect(hex(h16)).not.toBe(hex(h16other));
    expect(h128).toHaveLength(128);
    // The first 16 bytes of HKDF output do not depend on L (RFC 5869: T(1) is the same).
    expect(hex(h128.subarray(0, 16))).toBe(hex(h16));
    expect(refused).toBeInstanceOf(HemBadRequestError);
    expect((refused as HemBadRequestError).status).toBe(400);
    // The message names the key-type reading (STEP-M4B-030, OAS 6822-6829).
    expect((refused as HemBadRequestError).operation).toBe('crypto.kdf');
    expect((refused as HemBadRequestError).message).toContain('not an HMAC SHA2-256 / SHA2-384 / SHA2-512 key');
  }, 120_000);

  // verifies: REQ-OPS-019, REQ-OPS-020
  it('HOTP and TOTP on a derived SHA1 key equal RFC 4226 / RFC 6238 computed locally, steps included; the codes verify', async () => {
    const { kid, secret } = await derive('SHA1', enc('EHEMTEST otp parent'));
    for (const [counter, digits] of [[0, 6], [1, 6], [2, 8], [1000, 8]] as const) {
      const result = await client.crypto.otpGenerate({ kid, mode: 'HOTP', counter, digits });
      expect(result, `HOTP counter ${counter}`).toEqual({ code: await hotpLocal(secret, counter, digits), step: counter });
    }
    for (const [time, period, digits] of [[59, 30, 6], [1111111109, 30, 8], [1234567890, 60, 6]] as const) {
      const step = Math.floor(time / period);
      const result = await client.crypto.otpGenerate({ kid, mode: 'TOTP', time, period, digits });
      expect(result, `TOTP time ${time}`).toEqual({ code: await hotpLocal(secret, step, digits), step });
      const check = await client.crypto.otpVerify({ kid, mode: 'TOTP', time, period, digits, code: result.code });
      expect(check).toEqual({ verified: true, step });
    }
    log('OTP byte-exact', 'HOTP counters 0, 1, 2, 1000 and TOTP times 59, 1111111109, 1234567890 match the local RFC 4226 / 6238 values; the TOTP codes verify');
  }, 120_000);

  // verifies: REQ-OPS-019, REQ-API-002
  it('on a created SHA1 key: HOTP codes for counters 0, 1, 2 are 6 digits, stable, with their counter as step; TOTP T and T + 30 differ by one step; 8 digits; an HMAC SHA2-256 key is 400', async () => {
    const kid = await keys.create({ type: 'SHA1' });
    const codes = [];
    for (const counter of [0, 1, 2]) codes.push(await client.crypto.otpGenerate({ kid, mode: 'HOTP', counter }));
    const repeat = await client.crypto.otpGenerate({ kid, mode: 'HOTP', counter: 1 });
    const t = 1_779_630_000;
    const first = await client.crypto.otpGenerate({ kid, mode: 'TOTP', time: t });
    const next = await client.crypto.otpGenerate({ kid, mode: 'TOTP', time: t + 30 });
    const eight = await client.crypto.otpGenerate({ kid, mode: 'HOTP', counter: 0, digits: 8 });
    const hmacKey = await keys.create({ type: 'SHA2-256' });
    const refused = await client.crypto.otpGenerate({ kid: hmacKey, mode: 'HOTP', counter: 0 }).catch((e: unknown) => e);
    log('OTP on a created key', { steps: codes.map((c) => c.step), sixDigits: codes.every((c) => /^\d{6}$/.test(c.code)), stable: repeat.code === codes[1]?.code, totpSteps: [first.step, next.step], eight: eight.code.length, sha2: `${(refused as Error).name} ${(refused as HemBadRequestError).status}` });
    expect(codes.map((c) => c.step)).toEqual([0, 1, 2]);
    for (const c of codes) expect(c.code).toMatch(/^\d{6}$/);
    expect(repeat).toEqual(codes[1]);
    expect(next.step - first.step).toBe(1);
    expect(first.step).toBe(Math.floor(t / 30));
    expect(eight.code).toMatch(/^\d{8}$/);
    // The 6-digit code is the last six digits of the 8-digit one (RFC 4226: the same truncation, mod 10^d).
    expect(eight.code.slice(2)).toBe(codes[0]?.code);
    expect(refused).toBeInstanceOf(HemBadRequestError);
    expect((refused as HemBadRequestError).status).toBe(400);
    // The message names the key-type reading (STEP-M4B-030, OAS 5682-5690).
    expect((refused as HemBadRequestError).operation).toBe('crypto.otpGenerate');
    expect((refused as HemBadRequestError).message).toContain('not a SHA1 key');
  }, 120_000);

  // verifies: REQ-OPS-020
  it('HOTP verify: the code for c is true with step c; the code for c + 1 at c is false with window 0 and true with step c + 1 with window 1; a wrong code is false', async () => {
    const kid = await keys.create({ type: 'SHA1' });
    const c = 7;
    const atC = await client.crypto.otpGenerate({ kid, mode: 'HOTP', counter: c });
    const atNext = await client.crypto.otpGenerate({ kid, mode: 'HOTP', counter: c + 1 });
    const exact = await client.crypto.otpVerify({ kid, mode: 'HOTP', counter: c, code: atC.code });
    const replay = await client.crypto.otpVerify({ kid, mode: 'HOTP', counter: c, code: atC.code });
    const ahead0 = await client.crypto.otpVerify({ kid, mode: 'HOTP', counter: c, code: atNext.code, window: 0 });
    const ahead1 = await client.crypto.otpVerify({ kid, mode: 'HOTP', counter: c, code: atNext.code, window: 1 });
    // A code that matches neither step: one digit of the code for c changed (the code for c + 1 may share it, so check both).
    let wrongCode = atC.code.replace(/^./, (d) => String((Number(d) + 1) % 10));
    if (wrongCode === atNext.code) wrongCode = atC.code.replace(/^./, (d) => String((Number(d) + 2) % 10));
    const wrong = await client.crypto.otpVerify({ kid, mode: 'HOTP', counter: c, code: wrongCode });
    log('HOTP verify', { exact, replay, ahead0, ahead1, wrong });
    expect(exact).toEqual({ verified: true, step: c });
    // The device keeps no replay state (OAS 5578-5583): the same code verifies again.
    expect(replay).toEqual({ verified: true, step: c });
    expect(ahead0).toEqual({ verified: false });
    expect(ahead1).toEqual({ verified: true, step: c + 1 });
    expect(wrong).toEqual({ verified: false });
  }, 120_000);
});
