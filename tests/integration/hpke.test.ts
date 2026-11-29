// Live: HPKE seal and open (RFC 9180, Base mode) on EHEMTEST keys only — a round
// trip through a stored HPKE-mode key of every KEM and through an X-Wing pair on
// one two-value token, seals to a raw public key (opened by the device key and by
// a test-only RFC 9180 reference on Web Crypto), a local seal opened on the device,
// the authentication failures, the key-flag rules and the any-token posture of a
// public-key seal. Findings go to the run log (prefix `[hpke]`).
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  HPKE_KEM_PARAMETERS,
  HemBadRequestError,
  type HemClient,
  HemError,
  HemForbiddenError,
  HemNotFoundError,
  HemOperationFailedError,
  type HpkeKem,
  type KeyType,
} from '../../src/index.js';
import type { FetchFunction } from '../../src/transport/transport.js';
import { generateX25519, openX25519, sealX25519 } from '../support/hpke-ref.js';
import { describeDevice, deviceClient, deviceTransport } from '../support/integration-env.js';
import { claimsOf } from '../support/login.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[hpke] ${label}: ${JSON.stringify(value)}\n`);
}

const enc = (text: string): Uint8Array => new TextEncoder().encode(text);
const MSG = enc('EHEMTEST HPKE 2026-11-29');
const INFO = enc('EHEMTEST info');
const AAD = enc('EHEMTEST aad');
const KEYGEN_TIMEOUT = 180_000;
const outcome = (error: unknown): string => (error instanceof HemError ? `${error.name} ${error.status ?? ''}`.trim() : error instanceof Error ? error.name : 'succeeded');
const randomKid = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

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

/** The key type of each single-key KEM (OAS 7347-7360). */
const KEM_KEY_TYPES: readonly (readonly [HpkeKem, KeyType])[] = [
  ['DHKEM-P256', 'SECP256R1'],
  ['DHKEM-P384', 'SECP384R1'],
  ['DHKEM-P521', 'SECP521R1'],
  ['DHKEM-X25519', 'CURVE25519'],
  ['DHKEM-X448', 'CURVE448'],
  ['MLKEM512', 'MLKEM512'],
  ['MLKEM768', 'MLKEM768'],
  ['MLKEM1024', 'MLKEM1024'],
];

const hex4 = (n: number): string => n.toString(16).padStart(4, '0');
const HPKE_KDF_ID: Record<string, number> = { 'HKDF-SHA256': 1, 'HKDF-SHA384': 2, 'HKDF-SHA512': 3 };
const HPKE_AEAD_ID: Record<string, number> = { 'AES128-GCM': 1, 'AES256-GCM': 2, 'CHACHA20-POLY1305': 3 };
/** The suite string of a KEM with its default KDF and AEAD. */
const defaultSuite = (kem: HpkeKem): string => {
  const p = HPKE_KEM_PARAMETERS[kem];
  return `${hex4(p.id)}-${hex4(HPKE_KDF_ID[p.defaultKdf] as number)}-${hex4(HPKE_AEAD_ID[p.defaultAead] as number)}`;
};

describeDevice('HPKE seal and open on the device', () => {
  let client: HemClient;
  let keys: TestKeys;
  let x25519: string;

  beforeAll(async () => {
    client = deviceClient();
    keys = new TestKeys(client);
    x25519 = await createKey('CURVE25519', 'HPKE');
  }, KEYGEN_TIMEOUT + 10_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  /** A created test key of `type` (and `mode`), tracked for cleanup. */
  async function createKey(type: KeyType, mode?: Parameters<HemClient['keys']['create']>[0]['mode']): Promise<string> {
    const kid = await client.keys.create({ label: keys.label(), type, ...(mode === undefined ? {} : { mode }) }, { timeoutMs: KEYGEN_TIMEOUT });
    keys.track(kid);
    return kid;
  }

  // verifies: REQ-OPS-023, REQ-OPS-024
  it.each(KEM_KEY_TYPES)('%s: a seal to a stored %s key of mode HPKE opens on the device with the default suite', async (kem, type) => {
    const kid = type === 'CURVE25519' ? x25519 : await createKey(type, 'HPKE');
    const sealed = await client.crypto.hpkeSeal({ kid, msg: MSG });
    const opened = await client.crypto.hpkeOpen({ kid, enc: sealed.enc, ct: sealed.ciphertext });
    log(`round trip ${kem}`, { suite: sealed.suite, encBytes: sealed.enc.length, ctBytes: sealed.ciphertext.length, openSuite: opened.suite.suite, equal: new TextDecoder().decode(opened.plaintext) === new TextDecoder().decode(MSG) });
    expect(sealed.suite).toEqual({ mode: 'base', suite: defaultSuite(kem), kem, kdf: HPKE_KEM_PARAMETERS[kem].defaultKdf, aead: HPKE_KEM_PARAMETERS[kem].defaultAead });
    expect(sealed.enc).toHaveLength(HPKE_KEM_PARAMETERS[kem].encBytes);
    expect(sealed.ciphertext).toHaveLength(MSG.length + 16);
    expect(opened).toEqual({ suite: sealed.suite, plaintext: MSG });
  }, KEYGEN_TIMEOUT + 60_000);

  // verifies: REQ-OPS-023, REQ-OPS-024, REQ-AUTH-005
  it('X-Wing: a seal to an HPKE-mode MLKEM768 + CURVE25519 pair opens on the same two-value token, one login', async () => {
    const kemKid = await createKey('MLKEM768', 'HPKE');
    const xKid = await createKey('CURVE25519', 'HPKE');
    const recorder = new Recorder();
    const fresh = deviceClient({ fetch: recorder.fetch });
    const sealed = await fresh.crypto.hpkeSeal({ kid: kemKid, extKid: xKid, msg: MSG, info: INFO, aad: AAD });
    const opened = await fresh.crypto.hpkeOpen({ kid: kemKid, extKid: xKid, enc: sealed.enc, ct: sealed.ciphertext, info: INFO, aad: AAD });
    const claims = claimsOf(recorder.bearers[0] as string);
    log('X-Wing round trip', { suite: sealed.suite, encBytes: sealed.enc.length, logins: recorder.proofs, bearers: new Set(recorder.bearers).size, tokenScope: claims['scope'] });
    expect(sealed.suite).toEqual({ mode: 'base', suite: '647a-0001-0002', kem: 'X-Wing', kdf: 'HKDF-SHA256', aead: 'AES256-GCM' });
    expect(sealed.enc).toHaveLength(1120);
    expect(opened.plaintext).toEqual(MSG);
    expect(recorder.proofs).toBe(1);
    expect(new Set(recorder.bearers).size).toBe(1);
    expect(claims['scope']).toEqual([`keymgmt:use:${kemKid}`, `keymgmt:use:${xKid}`]);
  }, KEYGEN_TIMEOUT * 2 + 60_000);

  // verifies: REQ-OPS-023, REQ-OPS-024
  it('every KDF and AEAD, with the largest message, info and aad together, round-trips on a DHKEM-X25519 key', async () => {
    const msg = new Uint8Array(2048).fill(0x5a);
    const info = new Uint8Array(128).fill(0x49);
    const aad = new Uint8Array(256).fill(0x41);
    const suites: string[] = [];
    for (const kdf of ['HKDF-SHA256', 'HKDF-SHA384', 'HKDF-SHA512'] as const) {
      for (const aead of ['AES128-GCM', 'AES256-GCM', 'CHACHA20-POLY1305'] as const) {
        const sealed = await client.crypto.hpkeSeal({ kid: x25519, kdf, aead, info, aad, msg });
        const opened = await client.crypto.hpkeOpen({ kid: x25519, kdf, aead, info, aad, enc: sealed.enc, ct: sealed.ciphertext });
        expect(sealed.suite.kdf).toBe(kdf);
        expect(sealed.suite.aead).toBe(aead);
        expect(sealed.ciphertext).toHaveLength(2048 + 16);
        expect(opened.plaintext).toEqual(msg);
        suites.push(sealed.suite.suite);
      }
    }
    log('X25519 suites', suites);
  }, 120_000);

  // verifies: REQ-OPS-023, REQ-OPS-024, REQ-AUTH-030
  it('a seal to the raw public key of a device key (any valid token, no login) opens with that key on the device', async () => {
    const recorder = new Recorder();
    const fresh = deviceClient({ fetch: recorder.fetch });
    const pubkey = (await fresh.keys.get(x25519)).pubkey as Uint8Array;
    const sealed = await fresh.crypto.hpkeSeal({ pubkey, kem: 'DHKEM-X25519', msg: MSG });
    const opened = await fresh.crypto.hpkeOpen({ kid: x25519, enc: sealed.enc, ct: sealed.ciphertext });
    log('seal to pubkey', { pubkeyBytes: pubkey.length, suite: sealed.suite.suite, logins: recorder.proofs, bearers: new Set(recorder.bearers).size });
    expect(pubkey).toHaveLength(32);
    expect(sealed.suite.suite).toBe('0020-0001-0001');
    expect(opened.plaintext).toEqual(MSG);
    // keys.get and the open share keymgmt:use:<kid>; the pubkey seal reused that token.
    expect(recorder.proofs).toBe(1);
    expect(new Set(recorder.bearers).size).toBe(1);
  }, 60_000);

  // verifies: REQ-OPS-023
  it('a seal to the compressed P-256 public key of a device key opens with that key', async () => {
    const kid = await createKey('SECP256R1', 'HPKE');
    const pubkey = (await client.keys.get(kid)).pubkey as Uint8Array;
    const sealed = await client.crypto.hpkeSeal({ pubkey, kem: 'DHKEM-P256', msg: MSG });
    const opened = await client.crypto.hpkeOpen({ kid, enc: sealed.enc, ct: sealed.ciphertext });
    log('seal to compressed P-256', { pubkeyBytes: pubkey.length, suite: sealed.suite.suite, encBytes: sealed.enc.length });
    expect(pubkey).toHaveLength(33);
    expect(sealed.enc).toHaveLength(65);
    expect(opened.plaintext).toEqual(MSG);
  }, KEYGEN_TIMEOUT + 60_000);

  // verifies: REQ-OPS-023
  it('a seal to a locally generated X25519 key with the default suite 0020-0001-0001 opens with the RFC 9180 reference', async () => {
    const local = await generateX25519();
    const sealed = await client.crypto.hpkeSeal({ pubkey: local.publicKey, kem: 'DHKEM-X25519', msg: MSG, info: INFO, aad: AAD });
    const plaintext = await openX25519(local.privateKey, local.publicKey, sealed.enc, sealed.ciphertext, { info: INFO, aad: AAD });
    log('device seal, local open', { suite: sealed.suite.suite, opened: plaintext.length === MSG.length });
    expect(sealed.suite.suite).toBe('0020-0001-0001');
    expect(plaintext).toEqual(MSG);
  }, 60_000);

  // verifies: REQ-OPS-024
  it('a message sealed locally by the RFC 9180 reference to a device key opens on the device', async () => {
    const pubkey = (await client.keys.get(x25519)).pubkey as Uint8Array;
    const sealed = await sealX25519(pubkey, MSG, { kdf: 'HKDF-SHA512', aead: 'AES256-GCM', info: INFO });
    const opened = await client.crypto.hpkeOpen({ kid: x25519, kdf: 'HKDF-SHA512', aead: 'AES256-GCM', info: INFO, enc: sealed.enc, ct: sealed.ct });
    log('local seal, device open', { suite: opened.suite.suite });
    expect(opened.suite.suite).toBe('0020-0003-0002');
    expect(opened.plaintext).toEqual(MSG);
  }, 60_000);

  // verifies: REQ-OPS-024
  it('another aad, another info, another aead or one changed ct byte raises HemOperationFailedError', async () => {
    const sealed = await client.crypto.hpkeSeal({ kid: x25519, msg: MSG, info: INFO, aad: AAD });
    const base = { kid: x25519, enc: sealed.enc, ct: sealed.ciphertext, info: INFO, aad: AAD };
    const changed = Uint8Array.from(sealed.ciphertext);
    changed[0] = (changed[0] as number) ^ 0x01;
    const results = {
      aad: await client.crypto.hpkeOpen({ ...base, aad: enc('EHEMTEST other') }).catch((e: unknown) => e),
      info: await client.crypto.hpkeOpen({ ...base, info: enc('EHEMTEST other') }).catch((e: unknown) => e),
      aead: await client.crypto.hpkeOpen({ ...base, aead: 'CHACHA20-POLY1305' }).catch((e: unknown) => e),
      ct: await client.crypto.hpkeOpen({ ...base, ct: changed }).catch((e: unknown) => e),
    };
    log('authentication failures', Object.fromEntries(Object.entries(results).map(([k, v]) => [k, outcome(v)])));
    for (const result of Object.values(results)) {
      expect(result).toBeInstanceOf(HemOperationFailedError);
      expect((result as Error).message).toContain('authentication failed');
    }
    expect((await client.crypto.hpkeOpen(base)).plaintext).toEqual(MSG);
  }, 60_000);

  // verifies: REQ-OPS-023, REQ-OPS-024
  it('a CURVE25519 key pair without the HPKE flag raises HemForbiddenError for seal and open', async () => {
    const kid = await createKey('CURVE25519', 'ECDH');
    const sealed = await client.crypto.hpkeSeal({ kid: x25519, msg: MSG });
    const seal = await client.crypto.hpkeSeal({ kid, msg: MSG }).catch((e: unknown) => e);
    const open = await client.crypto.hpkeOpen({ kid, enc: sealed.enc, ct: sealed.ciphertext }).catch((e: unknown) => e);
    log('no HPKE flag', { seal: outcome(seal), open: outcome(open) });
    expect(seal).toBeInstanceOf(HemForbiddenError);
    expect((seal as Error).message).toContain('without the HPKE mode flag');
    expect(open).toBeInstanceOf(HemForbiddenError);
    expect((open as Error).message).toContain('without the HPKE mode flag');
  }, KEYGEN_TIMEOUT + 60_000);

  // verifies: REQ-OPS-023, REQ-OPS-024
  it('an imported public key: a seal by kid needs no flag and opens with the reference; open with it raises HemBadRequestError', async () => {
    const local = await generateX25519();
    const label = keys.label();
    const kid = await client.keys.import({ label, pubkey: local.publicKey, type: 'CURVE25519' });
    keys.track(kid);
    const sealed = await client.crypto.hpkeSeal({ kid, msg: MSG });
    const plaintext = await openX25519(local.privateKey, local.publicKey, sealed.enc, sealed.ciphertext);
    const open = await client.crypto.hpkeOpen({ kid, enc: sealed.enc, ct: sealed.ciphertext }).catch((e: unknown) => e);
    log('imported public key', { sealSuite: sealed.suite.suite, localOpen: plaintext.length === MSG.length, open: outcome(open) });
    expect(plaintext).toEqual(MSG);
    expect(open).toBeInstanceOf(HemBadRequestError);
  }, 60_000);

  // verifies: REQ-OPS-023
  // docs/FW-1.3.1-DIFFERENCES.md D-20: the reference checks the key type first (400), the virtual HEM the HPKE flag (403); both accepted.
  it('records the status for an ED25519 key pair: 400 (reference) or 403 (virtual HEM)', async () => {
    const kid = await createKey('ED25519');
    const seal = await client.crypto.hpkeSeal({ kid, msg: MSG }).catch((e: unknown) => e);
    log('ED25519 key pair seal', { status: outcome(seal) });
    expect(seal instanceof HemBadRequestError || seal instanceof HemForbiddenError, outcome(seal)).toBe(true);
  }, KEYGEN_TIMEOUT + 60_000);

  // verifies: REQ-OPS-023, REQ-OPS-024
  it('an unknown key raises HemNotFoundError for seal and open', async () => {
    const kid = randomKid();
    await expect(client.crypto.hpkeSeal({ kid, msg: MSG })).rejects.toThrow(HemNotFoundError);
    await expect(client.crypto.hpkeOpen({ kid, enc: new Uint8Array(32).fill(9), ct: new Uint8Array(17) })).rejects.toThrow(HemNotFoundError);
  }, 60_000);
});
