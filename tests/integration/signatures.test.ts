// Live: HMAC verify, ExDSA sign and verify on EHEMTEST keys only; the device's
// signatures are also verified locally with Web Crypto. Findings go to the run
// log (prefix `[sig]`).
import { afterAll, beforeAll, expect, it } from 'vitest';
import { HemBadRequestError, type HemClient, HemNotFoundError } from '../../src/index.js';
import { describeDevice, deviceClient } from '../support/integration-env.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[sig] ${label}: ${JSON.stringify(value)}\n`);
}

/** A copy backed by a plain ArrayBuffer, as Web Crypto's typings want. */
const buf = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(bytes);
const hex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const MSG = new TextEncoder().encode('EHEMTEST signatures 2026-10-27');
const OTHER = new TextEncoder().encode('EHEMTEST another message');
/** A random KID that names no stored key. */
const randomKid = (): string => hex(crypto.getRandomValues(new Uint8Array(16)));

// ----- ECDSA helpers: Web Crypto takes the device's compressed X9.63 point (Node) and raw r||s directly -----

type Curve = 'P-256' | 'P-384' | 'P-521';
const CURVES: { type: 'SECP256R1' | 'SECP384R1' | 'SECP521R1'; curve: Curve; alg: 'SHA256WithECDSA' | 'SHA384WithECDSA' | 'SHA512WithECDSA'; hash: string; bytes: number }[] = [
  { type: 'SECP256R1', curve: 'P-256', alg: 'SHA256WithECDSA', hash: 'SHA-256', bytes: 64 },
  { type: 'SECP384R1', curve: 'P-384', alg: 'SHA384WithECDSA', hash: 'SHA-384', bytes: 96 },
  { type: 'SECP521R1', curve: 'P-521', alg: 'SHA512WithECDSA', hash: 'SHA-512', bytes: 132 },
];

/** Import the compressed public point of a device key for Web Crypto verification (Node's raw import takes it). */
async function ecdsaPublicKey(compressed: Uint8Array, curve: Curve): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', buf(compressed), { name: 'ECDSA', namedCurve: curve }, false, ['verify']);
}

/** r||s → DER SEQUENCE { INTEGER r, INTEGER s } (short form lengths; enough for P-256). */
function rawToDer(raw: Uint8Array): Uint8Array {
  const integer = (half: Uint8Array): number[] => {
    let bytes = [...half];
    while (bytes.length > 1 && bytes[0] === 0 && ((bytes[1] as number) & 0x80) === 0) bytes = bytes.slice(1);
    if (((bytes[0] as number) & 0x80) !== 0) bytes = [0, ...bytes];
    return [0x02, bytes.length, ...bytes];
  };
  const half = raw.length / 2;
  const body = [...integer(raw.slice(0, half)), ...integer(raw.slice(half))];
  return Uint8Array.from([0x30, body.length, ...body]);
}

/** Compress an uncompressed X9.63 point (0x04 || x || y). */
function compress(uncompressed: Uint8Array): Uint8Array {
  const size = (uncompressed.length - 1) / 2;
  const y = uncompressed.slice(1 + size);
  return Uint8Array.from([2 + ((y[size - 1] as number) & 1), ...uncompressed.slice(1, 1 + size)]);
}

const outcome = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    (value) => `ok ${value instanceof Uint8Array ? `${value.length} bytes` : JSON.stringify(value)}`,
    (error: unknown) => `${(error as Error).name} ${(error as { status?: number }).status ?? ''}`.trim(),
  );

describeDevice('signatures and MACs on the device', () => {
  let client: HemClient;
  let keys: TestKeys;
  let hmacKid: string;
  let p256Kid: string;
  let edKid: string;

  beforeAll(async () => {
    client = deviceClient();
    keys = new TestKeys(client);
    hmacKid = await keys.create({ type: 'SHA2-256' });
    p256Kid = await keys.create({ type: 'SECP256R1', mode: 'ExDSA' });
    edKid = await keys.create({ type: 'ED25519' });
    log('setup', { created: keys.created.length });
  }, 120_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  // verifies: REQ-OPS-005
  it('verifies the device’s own MAC as true and an altered one as false', async () => {
    const mac = await client.crypto.hmac({ kid: hmacKid, msg: MSG });
    expect(mac).toHaveLength(32);
    expect(await client.crypto.hmacVerify({ kid: hmacKid, msg: MSG, mac })).toBe(true);
    const altered = Uint8Array.from(mac);
    altered[0] = (altered[0] as number) ^ 0x01;
    expect(await client.crypto.hmacVerify({ kid: hmacKid, msg: MSG, mac: altered })).toBe(false);
    expect(await client.crypto.hmacVerify({ kid: hmacKid, msg: OTHER, mac })).toBe(false);
    log('hmacVerify', { macBytes: mac.length, ownMac: true, alteredMac: false, otherMessage: false });
  }, 60_000);

  // verifies: REQ-OPS-004, REQ-OPS-005
  it('raises HemNotFoundError for an unknown KID in stored-key mode, and records the asymmetric-key outcome', async () => {
    const mac = await client.crypto.hmac({ kid: hmacKid, msg: MSG });
    const unknown = randomKid();
    const error = await client.crypto.hmacVerify({ kid: unknown, msg: MSG, mac }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemNotFoundError);
    // The stored-key 404 names its readings (STEP-M4B-030, OAS 5542-5546).
    expect((error as HemNotFoundError).message).toContain('an unknown key');
    // The reference answers verified: false (OAS 5491-5494), the virtual HEM 404 (docs/FW-1.3.1-DIFFERENCES.md D-10): either is accepted until M4B.
    const asymmetric = await client.crypto.hmacVerify({ kid: edKid, msg: MSG, mac }).then(
      (verified) => ({ outcome: 'verdict', verified }),
      (e: unknown) => ({ outcome: (e as Error).name, status: (e as { status?: number }).status }),
    );
    log('hmacVerify with an asymmetric key in stored-key mode', asymmetric);
    expect([JSON.stringify({ outcome: 'verdict', verified: false }), JSON.stringify({ outcome: 'HemNotFoundError', status: 404 })]).toContain(JSON.stringify(asymmetric));
  }, 60_000);

  // verifies: REQ-OPS-005, REQ-API-002
  it('a stored-key verify with an AES key is 404, HemNotFoundError, and the message names the key-type reading', async () => {
    const aesKid = await keys.create({ type: 'AES256', descr: new TextEncoder().encode('EHEMTEST hmacVerify on an AES key') });
    const error = await client.crypto.hmacVerify({ kid: aesKid, msg: MSG, mac: new Uint8Array(32) }).catch((e: unknown) => e);
    log('hmacVerify with an AES key in stored-key mode', error instanceof Error ? { error: `${error.name} ${(error as HemNotFoundError).status}`, message: error.message } : { verified: error });
    expect(error).toBeInstanceOf(HemNotFoundError);
    const e = error as HemNotFoundError;
    expect(e.status).toBe(404);
    expect(e.operation).toBe('crypto.hmacVerify');
    // The reading of a 404 in the stored-key mode (STEP-M4B-030, OAS 5491-5494, 5542-5546).
    expect(e.message).toContain('a stored symmetric key that is not an HMAC key (AES or SHA1)');
  }, 60_000);

  // verifies: REQ-OPS-006, REQ-OPS-007
  it('signs with a P-256 key: raw r||s of 64 bytes, verifies locally with Web Crypto without conversion and on the device', async () => {
    const signature = await client.crypto.sign({ kid: p256Kid, msg: MSG, alg: 'SHA256WithECDSA' });
    log('P-256 signature', { bytes: signature.length, firstByte: signature[0] });
    expect(signature).toHaveLength(64);

    const details = await client.keys.get(p256Kid);
    expect(details.pubkey).toHaveLength(33);
    const publicKey = await ecdsaPublicKey(details.pubkey as Uint8Array, 'P-256');
    const locally = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, buf(signature), buf(MSG));
    log('P-256 local verification', { pubkeyBytes: details.pubkey?.length, verified: locally });
    expect(locally).toBe(true);

    expect(await client.crypto.verify({ kid: p256Kid, msg: MSG, sign: signature, alg: 'SHA256WithECDSA' })).toBe(true);
    expect(await client.crypto.verify({ kid: p256Kid, msg: OTHER, sign: signature, alg: 'SHA256WithECDSA' })).toBe(false);
  }, 60_000);

  // verifies: REQ-OPS-006, REQ-OPS-007
  it('signs with an Ed25519 key: raw 64 bytes, verifies locally with Web Crypto and on the device', async () => {
    const signature = await client.crypto.sign({ kid: edKid, msg: MSG, alg: 'Ed25519' });
    log('Ed25519 signature', { bytes: signature.length });
    expect(signature).toHaveLength(64);

    const details = await client.keys.get(edKid);
    const publicKey = await crypto.subtle.importKey('raw', buf(details.pubkey as Uint8Array), { name: 'Ed25519' }, false, ['verify']);
    const locally = await crypto.subtle.verify({ name: 'Ed25519' }, publicKey, buf(signature), buf(MSG));
    log('Ed25519 local verification', { pubkeyBytes: details.pubkey?.length, verified: locally });
    expect(locally).toBe(true);

    expect(await client.crypto.verify({ kid: edKid, msg: MSG, sign: signature, alg: 'Ed25519' })).toBe(true);
    expect(await client.crypto.verify({ kid: edKid, msg: OTHER, sign: signature, alg: 'Ed25519' })).toBe(false);
  }, 60_000);

  // verifies: REQ-OPS-006, REQ-OPS-007
  it('signs and verifies with Ed25519ctx and a context; a SECP256R1 key without the ExDSA mode is HemBadRequestError', async () => {
    const ctx = new TextEncoder().encode('EHEMTEST');
    const ctxSignature = await client.crypto.sign({ kid: edKid, msg: MSG, alg: 'Ed25519ctx', ctx });
    log('Ed25519ctx', { bytes: ctxSignature.length });
    expect(ctxSignature).toHaveLength(64);
    expect(await client.crypto.verify({ kid: edKid, msg: MSG, sign: ctxSignature, alg: 'Ed25519ctx', ctx })).toBe(true);
    expect(await client.crypto.verify({ kid: edKid, msg: MSG, sign: ctxSignature, alg: 'Ed25519ctx', ctx: new TextEncoder().encode('EHEMTEST other') })).toBe(false);

    // The library's SECP default mode is ECDH (STEP-M2B-075): no ExDSA flag, so 400 after the key lookup (OAS 5816-5823).
    const ecdhOnly = await keys.create({ type: 'SECP256R1' });
    const refused = await client.crypto.sign({ kid: ecdhOnly, msg: MSG, alg: 'SHA256WithECDSA' }).catch((e: unknown) => e);
    log('sign with an ECDH-only SECP256R1 key', `${(refused as Error).name} ${(refused as { status?: number }).status ?? ''}`);
    expect(refused).toBeInstanceOf(HemBadRequestError);
    expect((refused as HemBadRequestError).status).toBe(400);
  }, 60_000);

  // verifies: REQ-OPS-006, REQ-OPS-007
  it('signs with P-256, P-384 and P-521, hashed and prehashed: raw r||s of 64, 96 and 132 bytes that Web Crypto verifies without conversion', async () => {
    const results: Record<string, unknown>[] = [];
    for (const c of CURVES) {
      const kid = await keys.create({ type: c.type, mode: 'ExDSA' });
      const details = await client.keys.get(kid);
      const publicKey = await ecdsaPublicKey(details.pubkey as Uint8Array, c.curve);

      const hashed = await client.crypto.sign({ kid, msg: MSG, alg: c.alg });
      const digest = new Uint8Array(await crypto.subtle.digest(c.hash, buf(MSG)));
      const prehashed = await client.crypto.sign({ kid, msg: digest, alg: 'ECDSA' });
      const hashedLocally = await crypto.subtle.verify({ name: 'ECDSA', hash: c.hash }, publicKey, buf(hashed), buf(MSG));
      const prehashedLocally = await crypto.subtle.verify({ name: 'ECDSA', hash: c.hash }, publicKey, buf(prehashed), buf(MSG));
      const prehashedOnDevice = await client.crypto.verify({ kid, msg: digest, sign: prehashed, alg: 'ECDSA' });
      const hashedOnDevice = await client.crypto.verify({ kid, msg: MSG, sign: hashed, alg: c.alg });
      results.push({ curve: c.curve, hashed: hashed.length, prehashed: prehashed.length, hashedLocally, prehashedLocally, hashedOnDevice, prehashedOnDevice });

      expect(hashed).toHaveLength(c.bytes);
      expect(prehashed).toHaveLength(c.bytes);
      expect(hashedLocally).toBe(true);
      expect(prehashedLocally).toBe(true);
      expect(hashedOnDevice).toBe(true);
      expect(prehashedOnDevice).toBe(true);
    }
    log('ECDSA curves', results);
  }, 120_000);

  // verifies: REQ-OPS-006
  it('signs with secp256k1 (64 bytes) and Ed448 (114 bytes); both verify on the device', async () => {
    const k1 = await keys.create({ type: 'SECP256K1', mode: 'ExDSA' });
    const k1Signature = await client.crypto.sign({ kid: k1, msg: MSG, alg: 'SHA256WithECDSA' });
    const ed448 = await keys.create({ type: 'ED448' });
    const ed448Signature = await client.crypto.sign({ kid: ed448, msg: MSG, alg: 'Ed448' });
    const ed448ph = await client.crypto.sign({ kid: ed448, msg: MSG, alg: 'Ed448ph', ctx: new TextEncoder().encode('EHEMTEST') });
    log('secp256k1 and Ed448', { secp256k1: k1Signature.length, ed448: ed448Signature.length, ed448ph: ed448ph.length });
    expect(k1Signature).toHaveLength(64);
    expect(ed448Signature).toHaveLength(114);
    expect(ed448ph).toHaveLength(114);
    expect(await client.crypto.verify({ kid: k1, msg: MSG, sign: k1Signature, alg: 'SHA256WithECDSA' })).toBe(true);
    expect(await client.crypto.verify({ kid: ed448, msg: MSG, sign: ed448Signature, alg: 'Ed448' })).toBe(true);
    expect(await client.crypto.verify({ kid: ed448, msg: OTHER, sign: ed448Signature, alg: 'Ed448' })).toBe(false);
  }, 60_000);

  // verifies: REQ-OPS-006
  it('gives byte-equal signatures for two det: true signings, different ones without det', async () => {
    const det1 = await client.crypto.sign({ kid: p256Kid, msg: MSG, alg: 'SHA256WithECDSA', det: true });
    const det2 = await client.crypto.sign({ kid: p256Kid, msg: MSG, alg: 'SHA256WithECDSA', det: true });
    const random1 = await client.crypto.sign({ kid: p256Kid, msg: MSG, alg: 'SHA256WithECDSA' });
    const random2 = await client.crypto.sign({ kid: p256Kid, msg: MSG, alg: 'SHA256WithECDSA' });
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buf(MSG)));
    const preDet1 = await client.crypto.sign({ kid: p256Kid, msg: digest, alg: 'ECDSA', det: true });
    const preDet2 = await client.crypto.sign({ kid: p256Kid, msg: digest, alg: 'ECDSA', det: true });
    log('det', { detEqual: hex(det1) === hex(det2), randomEqual: hex(random1) === hex(random2), prehashedDetEqual: hex(preDet1) === hex(preDet2), detMatchesPrehashedDet: hex(det1) === hex(preDet1) });
    expect(hex(det1)).toBe(hex(det2));
    expect(hex(random1)).not.toBe(hex(random2));
    expect(hex(preDet1)).toBe(hex(preDet2));
    expect(await client.crypto.verify({ kid: p256Kid, msg: MSG, sign: det1, alg: 'SHA256WithECDSA' })).toBe(true);
  }, 60_000);

  // verifies: REQ-OPS-007
  it('refuses a DER-encoded P-256 signature with HemBadRequestError', async () => {
    const signature = await client.crypto.sign({ kid: p256Kid, msg: MSG, alg: 'SHA256WithECDSA' });
    const der = rawToDer(signature);
    expect(der[0]).toBe(0x30);
    const error = await client.crypto.verify({ kid: p256Kid, msg: MSG, sign: der, alg: 'SHA256WithECDSA' }).catch((e: unknown) => e);
    log('verify a DER signature', { derBytes: der.length, outcome: `${(error as Error).name} ${(error as { status?: number }).status ?? ''}` });
    expect(error).toBeInstanceOf(HemBadRequestError);
    expect((error as HemBadRequestError).status).toBe(400);
  }, 60_000);

  // verifies: REQ-OPS-007
  it('verifies a P-256 signature made locally with Web Crypto against the public key imported with mode ExDSA', async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const uncompressed = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const imported = await client.keys.import({ label: keys.label(), pubkey: compress(uncompressed), type: 'SECP256R1', mode: 'ExDSA' });
    keys.track(imported);
    const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, buf(MSG)));
    const verified = await client.crypto.verify({ kid: imported, msg: MSG, sign: signature, alg: 'SHA256WithECDSA' });
    const other = await client.crypto.verify({ kid: imported, msg: OTHER, sign: signature, alg: 'SHA256WithECDSA' });
    // An imported public key cannot sign (no private part): 400 after the key lookup (OAS 11899-11901).
    const sign = await outcome(client.crypto.sign({ kid: imported, msg: MSG, alg: 'SHA256WithECDSA' }));
    log('Web Crypto signature on an imported ExDSA key', { signatureBytes: signature.length, verified, other, sign });
    expect(signature).toHaveLength(64);
    expect(verified).toBe(true);
    expect(other).toBe(false);
  }, 60_000);
});
