// Live: attestation bound to a caller nonce and the signed attestation token of
// firmware 1.3.1 on EHEMTEST keys only — nonce-bound genuine tokens of 32 and
// 64 bytes, a device-only token whose ES256 signature verifies with its header
// key and whose device policy is the module's own, and a key token with each
// proof of possession (signature, ECDH, KEM, HPKE), every proof recomputed
// here over the canonical input of OAS 2762-2774. Findings go to the run log
// (prefix `[attest]`). Nothing here changes the module beyond its test keys.
import { ECDH, X509Certificate, createHash, createHmac, createPublicKey, diffieHellman, generateKeyPairSync, verify } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type AttestationToken, HemBadRequestError, type HemClient } from '../../src/index.js';
import type { FetchFunction } from '../../src/transport/transport.js';
import { exportX25519 } from '../support/hpke-ref.js';
import { describeDevice, deviceClient, deviceTransport } from '../support/integration-env.js';
import { claimsOf } from '../support/login.js';
import { readDevicePolicy } from '../support/policy.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[attest] ${label}: ${JSON.stringify(value)}\n`);
}

const KEYGEN_TIMEOUT = 180_000;
const AUD = 'EHEMTEST-attest';
const enc = (text: string): Uint8Array => new TextEncoder().encode(text);
const b64url = (data: Uint8Array): string => Buffer.from(data).toString('base64url');
const randomNonce = (size: number): Uint8Array => crypto.getRandomValues(new Uint8Array(size));
const randomKid = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** The canonical sequence of OAS 2762: each field `uint16 BE length || bytes`. */
function seq(...fields: (string | Uint8Array)[]): Buffer {
  return Buffer.concat(
    fields.map((field) => {
      const bytes = typeof field === 'string' ? Buffer.from(field, 'utf8') : Buffer.from(field);
      const length = Buffer.alloc(2);
      length.writeUInt16BE(bytes.length);
      return Buffer.concat([length, bytes]);
    }),
  );
}

/**
 * The MAC of an ECDH or KEM proof: HMAC-SHA256(HKDF-SHA256(IKM = ss, salt = nonce, info, 32), msg) (OAS 2769).
 * HKDF is written out (RFC 5869; 32 bytes are the first expand block): Node's `hkdfSync` takes at most
 * 1024 bytes of info, and the KEM info carries the whole ML-KEM public key.
 */
function popMac(ss: Uint8Array, nonce: Uint8Array, info: Buffer, msg: Buffer): Buffer {
  const prk = createHmac('sha256', nonce).update(ss).digest();
  const key = createHmac('sha256', prk).update(Buffer.concat([info, Buffer.from([1])])).digest();
  return createHmac('sha256', key).update(msg).digest();
}

/** Wraps the Node transport: counts the login proofs and keeps the bearer of every request. */
class Recorder {
  proofs = 0;
  requests = 0;
  readonly attestationBearers: (string | undefined)[] = [];
  readonly bearers: { method: string; path: string; bearer: string | undefined }[] = [];
  readonly fetch: FetchFunction;

  constructor(inner: FetchFunction = deviceTransport()) {
    this.fetch = async (input, init) => {
      this.requests += 1;
      const path = new URL(input).pathname;
      const auth = (init.headers as Record<string, string> | undefined)?.['Authorization'];
      if (init.method === 'POST' && path === '/api/auth/token') this.proofs += 1;
      this.bearers.push({ method: init.method ?? 'GET', path, bearer: auth?.slice('Bearer '.length) });
      if (init.method === 'POST' && path === '/api/system/config/attestation') this.attestationBearers.push(auth?.slice('Bearer '.length));
      return inner(input, init);
    };
  }
}

/** The ES256 signature of the token over `<header>.<payload>`, checked with the header key (OAS 2806-2812). */
function signatureVerifies(token: AttestationToken): boolean {
  const key = createPublicKey({ key: { ...token.header.jwk }, format: 'jwk' });
  const signed = token.token.slice(0, token.token.lastIndexOf('.'));
  return verify('sha256', Buffer.from(signed, 'ascii'), { key, dsaEncoding: 'ieee-p1363' }, token.signature);
}

describeDevice('attestation with a caller nonce and the signed attestation token', () => {
  let client: HemClient;
  let keys: TestKeys;

  beforeAll(() => {
    client = deviceClient();
    keys = new TestKeys(client);
  });

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  async function createKey(type: Parameters<HemClient['keys']['create']>[0]['type'], mode?: Parameters<HemClient['keys']['create']>[0]['mode']): Promise<string> {
    const kid = await client.keys.create({ label: keys.label(), type, ...(mode === undefined ? {} : { mode }) }, { timeoutMs: KEYGEN_TIMEOUT });
    keys.track(kid);
    return kid;
  }

  // verifies: REQ-SYS-036, REQ-API-004
  it.each([32, 64])('a %i-byte challenge gives a genuine that starts with the sent nonce and has four segments', async (size) => {
    const nonce = randomNonce(size);
    const segment = b64url(nonce);
    const plain = await client.system.attestation();
    const material = await client.system.attestation({ nonce });
    const parts = material.genuine.split('.');
    const [, skid, ts, sig] = parts as [string, string, string, string];
    const entry: Record<string, unknown> = {
      nonceCharacters: segment.length,
      genuineCharacters: material.genuine.length,
      segments: parts.length,
      sameSkidAsNonceLess: skid === plain.genuine.split('.')[0],
      sigBytes: Buffer.from(sig, 'base64').length,
      members: (['crt', 'csr', 'key'] as const).filter((name) => material[name] !== undefined),
    };
    expect(segment).toHaveLength(size === 32 ? 43 : 86);
    expect(material.genuine.startsWith(`${segment}.`)).toBe(true);
    expect(parts).toHaveLength(4);
    expect(Buffer.from(sig, 'base64')).toHaveLength(64);
    expect(Buffer.from(ts, 'base64').toString('utf8')).toMatch(/^\d+$/);
    // A provisioned module (the virtual HEM included) returns `crt`; the check below is the live goal, so it is not optional.
    log(`nonce ${size} bytes`, entry);
    expect(material.crt).toBeDefined();
    // SIG: raw r || s P-256 over SHA-256 of `<nonce>.<SKID>.<TS>` (OAS 2898-2903).
    const certificate = new X509Certificate(Buffer.from(material.crt as Uint8Array));
    const signatureVerifiesWithCrt = verify('sha256', Buffer.from(`${segment}.${skid}.${ts}`), { key: certificate.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64'));
    log(`nonce ${size} bytes crt`, { signatureVerifiesWithCrt });
    expect(signatureVerifiesWithCrt).toBe(true);
  });

  // verifies: REQ-SYS-037, REQ-AUTH-030, REQ-TEST-014
  it('a device-only token parses, its signature verifies with the header key, its device policy is the module\'s, and it reuses the cached token', async () => {
    // Seed the cache with a token whose scope is neither keymgmt:list nor anything the
    // attestation could ask for on its own: keymgmt:use:<kid> of an EHEMTEST key.
    const seedKid = await createKey('AES256');
    const recorder = new Recorder();
    const fresh = deviceClient({ fetch: recorder.fetch });
    await fresh.keys.get(seedKid);
    const seedBearer = recorder.bearers.find((entry) => entry.method === 'GET' && entry.path === `/api/keymgmt/get/${seedKid}`)?.bearer;
    const nonce = randomNonce(32);
    const token = await fresh.system.attestationToken({ nonce, aud: AUD });
    const policy = await readDevicePolicy();
    const point = Buffer.concat([Buffer.from([4]), Buffer.from(token.header.jwk.x, 'base64url'), Buffer.from(token.header.jwk.y, 'base64url')]);
    const plainGenuineSkid = Buffer.from((await client.system.attestation()).genuine.split('.')[0] as string, 'base64').toString('hex');
    log('device-only token', {
      characters: token.token.length,
      header: { alg: token.header.alg, typ: token.header.typ, kidIsSha1OfJwk: createHash('sha1').update(point).digest('hex') === token.header.kid, kidIsGenuineSkid: token.header.kid === plainGenuineSkid, crv: token.header.jwk.crv },
      iss: token.payload.iss,
      expMinusIat: token.payload.exp - token.payload.iat,
      device: token.payload.device,
      auth: token.payload.auth,
      signatureBytes: token.signature.length,
      signatureVerifies: signatureVerifies(token),
      proofs: recorder.proofs,
      seedScope: seedBearer === undefined ? null : claimsOf(seedBearer)['scope'],
      sameBearerAsSeed: seedBearer !== undefined && recorder.attestationBearers[0] === seedBearer,
    });
    expect(token.header).toMatchObject({ alg: 'ES256', typ: 'encedo-attest+jwt', jwk: { kty: 'EC', crv: 'P-256' } });
    expect(createHash('sha1').update(point).digest('hex')).toBe(token.header.kid);
    expect(token.payload.iss).toBe('https://attest.encedo.com');
    expect(token.payload.aud).toBe(AUD);
    expect(token.payload.nonce).toEqual(nonce);
    expect(token.payload.exp - token.payload.iat).toBe(300);
    expect(token.payload.key).toBeUndefined();
    expect(token.payload.pop).toBeUndefined();
    expect(token.payload.auth?.mth).toBe('pwd');
    expect(token.signature).toHaveLength(64);
    expect(signatureVerifies(token)).toBe(true);
    // D-29: the virtual HEM reports `assurance` `hard` (its PPA identity) although it signs in software;
    // the value is logged, never taken as evidence of a secure element.
    // REQ-TEST-014: the module's own policy, read in the same run, on either leg.
    expect([...token.payload.device.policy].sort()).toEqual([...policy].sort());
    // Any valid token: the keymgmt:use:<kid> token of the seeding call is sent as is, no second proof.
    expect(seedBearer).toBeDefined();
    expect(claimsOf(seedBearer as string)['scope']).toBe(`keymgmt:use:${seedKid}`);
    expect(recorder.attestationBearers).toEqual([seedBearer]);
    expect(recorder.proofs).toBe(1);
  }, KEYGEN_TIMEOUT + 60_000);

  // verifies: REQ-SYS-037, REQ-AUTH-005, REQ-API-004
  it('a P-256 ExDSA key with metadata and a signature proof: the key block, and a proof that verifies over the canonical input', async () => {
    const kid = await createKey('SECP256R1', 'ExDSA');
    const recorder = new Recorder();
    const fresh = deviceClient({ fetch: recorder.fetch });
    const nonce = randomNonce(48);
    const token = await fresh.system.attestationToken({ nonce, aud: AUD, kid, includeMetadata: true, pop: {} });
    const key = token.payload.key;
    const primary = key?.pubkey?.primary ?? new Uint8Array();
    const uncompressed = ECDH.convertKey(Buffer.from(primary), 'prime256v1', undefined, undefined, 'uncompressed') as Buffer;
    const publicKey = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64url(uncompressed.subarray(1, 33)), y: b64url(uncompressed.subarray(33)) }, format: 'jwk' });
    // signature: "encedo-attest-pop:v1:sig" || aud || pubkey || nonce, each length-prefixed, signed whole (OAS 2762-2764).
    const proofVerifies = verify('sha256', seq('encedo-attest-pop:v1:sig', AUD, primary, nonce), { key: publicKey, dsaEncoding: 'ieee-p1363' }, token.payload.pop?.signature ?? new Uint8Array());
    log('signature proof', { key: key === undefined ? null : { ...key, pubkey: { primaryBytes: primary.length } }, popSignatureBytes: token.payload.pop?.signature?.length, proofVerifies, tokenVerifies: signatureVerifies(token), bearerScope: claimsOf(recorder.attestationBearers[0] as string)['scope'] });
    expect(key).toMatchObject({ kid, type: 'SECP256R1', modes: ['ExDSA'], properties: { privatekey: true, derived: false } });
    expect(key?.label?.startsWith('EHEMTEST')).toBe(true);
    expect(primary).toHaveLength(33);
    expect(proofVerifies).toBe(true);
    expect(signatureVerifies(token)).toBe(true);
    expect(claimsOf(recorder.attestationBearers[0] as string)['scope']).toBe(`keymgmt:use:${kid}`);

    // Without metadata and proof: the key block without label, no pop.
    const bare = await client.system.attestationToken({ nonce, aud: AUD, kid });
    expect(bare.payload.key?.label).toBeUndefined();
    expect(bare.payload.pop).toBeUndefined();

    // The kid in upper case: sent as given, so the token scope is upper case too; the key block names the key in lower case.
    const upper = await deviceClient().system.attestationToken({ nonce, aud: AUD, kid: kid.toUpperCase(), pop: {} });
    log('kid in upper case', { keyKid: upper.payload.key?.kid, pop: upper.payload.pop !== undefined });
    expect(upper.payload.key?.kid).toBe(kid);
    expect(upper.payload.pop?.signature).toHaveLength(64);
  }, KEYGEN_TIMEOUT + 60_000);

  // verifies: REQ-SYS-037
  it('an unknown kid gives a token without a key block, and with a proof a 400', async () => {
    const kid = randomKid();
    const token = await client.system.attestationToken({ nonce: randomNonce(32), aud: AUD, kid });
    const withProof = await client.system.attestationToken({ nonce: randomNonce(32), aud: AUD, kid, pop: {} }).then(
      () => 'succeeded',
      (error: unknown) => error,
    );
    log('unknown kid', { key: token.payload.key ?? null, withProof: withProof instanceof Error ? `${withProof.name} ${(withProof as HemBadRequestError).status}` : withProof });
    expect(token.payload.key).toBeUndefined();
    expect(withProof).toBeInstanceOf(HemBadRequestError);
  });

  // verifies: REQ-SYS-037
  it('an X25519 ECDH key with an ECDH proof: pop.mac matches HMAC(HKDF(ss, nonce, info), msg)', async () => {
    const kid = await createKey('CURVE25519', 'ECDH');
    const ephemeral = generateKeyPairSync('x25519');
    const ephPub = Buffer.from(ephemeral.publicKey.export({ format: 'jwk' }).x as string, 'base64url');
    const nonce = randomNonce(32);
    const token = await client.system.attestationToken({ nonce, aud: AUD, kid, pop: { verifierEphPub: ephPub } });
    const primary = token.payload.key?.pubkey?.primary ?? new Uint8Array();
    const ss = diffieHellman({ privateKey: ephemeral.privateKey, publicKey: createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: b64url(primary) }, format: 'jwk' }) });
    // ECDH-MAC: info = "encedo-attest-pop:v1:ecdh" || aud || pubkey; msg = info || nonce || verifier_eph_pub (OAS 2765-2766).
    const info = seq('encedo-attest-pop:v1:ecdh', AUD, primary);
    const expected = popMac(ss, nonce, info, Buffer.concat([info, seq(nonce, ephPub)]));
    log('ECDH proof', { type: token.payload.key?.type, modes: token.payload.key?.modes, primaryBytes: primary.length, macBytes: token.payload.pop?.mac?.length, macMatches: Buffer.from(token.payload.pop?.mac ?? []).equals(expected) });
    expect(token.payload.key).toMatchObject({ kid, type: 'CURVE25519' });
    expect(token.payload.pop?.mac).toHaveLength(32);
    expect(Buffer.from(token.payload.pop?.mac ?? []).equals(expected)).toBe(true);
  }, KEYGEN_TIMEOUT + 60_000);

  // verifies: REQ-SYS-037
  it('an ML-KEM-768 key with a KEM proof: pop.mac matches the secret of a device encapsulation', async () => {
    const kid = await createKey('MLKEM768');
    const encapsulation = await client.crypto.mlkemEncaps({ kid });
    const nonce = randomNonce(32);
    const token = await client.system.attestationToken({ nonce, aud: AUD, kid, pop: { ciphertext: encapsulation.ciphertext } });
    const primary = token.payload.key?.pubkey?.primary ?? new Uint8Array();
    // KEM-MAC: info = "encedo-attest-pop:v1:kem" || aud || pubkey; msg = info || nonce || SHA-256(ciphertext) (OAS 2767-2768).
    const info = seq('encedo-attest-pop:v1:kem', AUD, primary);
    const expected = popMac(encapsulation.sharedSecret, nonce, info, Buffer.concat([info, seq(nonce, createHash('sha256').update(encapsulation.ciphertext).digest())]));
    log('KEM proof', { type: token.payload.key?.type, modes: token.payload.key?.modes, ciphertextBytes: encapsulation.ciphertext.length, primaryBytes: primary.length, macBytes: token.payload.pop?.mac?.length, macMatches: Buffer.from(token.payload.pop?.mac ?? []).equals(expected) });
    expect(token.payload.key).toMatchObject({ kid, type: 'MLKEM768' });
    expect(token.payload.pop?.mac).toHaveLength(32);
    expect(Buffer.from(token.payload.pop?.mac ?? []).equals(expected)).toBe(true);
  }, KEYGEN_TIMEOUT + 60_000);

  // verifies: REQ-SYS-037
  it('an HPKE X25519 key with an HPKE proof: pop.export is Export("pop", 32) of the export-only context the test set up', async () => {
    const kid = await createKey('CURVE25519', 'HPKE');
    const pk = (await client.keys.get(kid)).pubkey ?? new Uint8Array();
    const nonce = randomNonce(32);
    // HPKE info = "encedo-attest-pop:v1:hpke" || aud || pk || nonce; AEAD 0xFFFF, the KEM's default KDF (OAS 2770-2774).
    const { enc: hpkeEnc, exported } = await exportX25519(pk, seq('encedo-attest-pop:v1:hpke', AUD, pk, nonce), enc('pop'), 32);
    const token = await client.system.attestationToken({ nonce, aud: AUD, kid, pop: { enc: hpkeEnc } });
    log('HPKE proof', { type: token.payload.key?.type, modes: token.payload.key?.modes, pkBytes: pk.length, exportBytes: token.payload.pop?.export?.length, exportMatches: Buffer.from(token.payload.pop?.export ?? []).equals(Buffer.from(exported)) });
    expect(token.payload.key).toMatchObject({ kid, type: 'CURVE25519', modes: ['HPKE'] });
    expect(token.payload.pop?.export).toEqual(exported);
  }, KEYGEN_TIMEOUT + 60_000);
});
