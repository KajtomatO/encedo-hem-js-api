// Live: encrypt and decrypt in CBC, GCM and ChaCha20-Poly1305 with an EHEMTEST
// AES-256 key (firmware 1.3.1: no ECB, 12-byte GCM IV, OAS 5993-5999, 11694-11709).
// Findings go to the run log (prefix `[aes]`).
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type CipherAlgorithm, type HemClient, HemBadRequestError, HemOperationFailedError, HemValidationError } from '../../src/index.js';
import { describeDevice, deviceClient } from '../support/integration-env.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[aes] ${label}: ${JSON.stringify(value)}\n`);
}

const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i]);
const MSG = new TextEncoder().encode('EHEMTEST cipher 2026-10-27: twenty-three bytes+'); // 47 bytes, not block-aligned
const AAD = new TextEncoder().encode('EHEMTEST aad');
const outcome = (error: unknown): string => (error instanceof Error ? `${error.name} ${(error as { status?: number }).status ?? ''}`.trim() : 'succeeded');

describeDevice('encrypt and decrypt on the device', () => {
  let client: HemClient;
  let keys: TestKeys;
  let kid: string;

  beforeAll(async () => {
    client = deviceClient();
    keys = new TestKeys(client);
    kid = await keys.create({ type: 'AES256' });
    expect(MSG).toHaveLength(47);
  }, 120_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  /** One round trip; the ciphertext, IV and tag lengths go to the run log and are checked. */
  async function roundTrip(alg: CipherAlgorithm, expected: { ciphertext: number; iv: number; tag: number | null }): Promise<void> {
    const aead = !alg.endsWith('CBC');
    const encrypted = await client.crypto.encrypt({ kid, msg: MSG, alg, ...(aead ? { aad: AAD } : {}) });
    log(alg, { plaintextBytes: MSG.length, ciphertextBytes: encrypted.ciphertext.length, ivBytes: encrypted.iv.length, tagBytes: encrypted.tag?.length ?? null });
    const decrypted = await client.crypto.decrypt({ kid, msg: encrypted.ciphertext, alg, iv: encrypted.iv, tag: encrypted.tag, ...(aead ? { aad: AAD } : {}) });
    expect(same(decrypted, MSG)).toBe(true);
    expect(encrypted.ciphertext).toHaveLength(expected.ciphertext);
    expect(encrypted.iv).toHaveLength(expected.iv);
    expect(encrypted.tag?.length ?? null).toBe(expected.tag);
  }

  // verifies: REQ-OPS-008, REQ-OPS-009
  it('AES256-CBC: 47 bytes encrypt to 48 with a 16-byte IV and no tag, and decrypt back', () => roundTrip('AES256-CBC', { ciphertext: 48, iv: 16, tag: null }), 60_000);

  // verifies: REQ-OPS-008, REQ-OPS-009
  it('AES256-GCM: 47 bytes encrypt to 47 with a 12-byte IV and a 16-byte tag, and decrypt back', () => roundTrip('AES256-GCM', { ciphertext: 47, iv: 12, tag: 16 }), 60_000);

  // verifies: REQ-OPS-008, REQ-OPS-009
  it('CHACHA20-POLY1305: 47 bytes encrypt to 47 with a 12-byte nonce and a 16-byte tag, and decrypt back; ECB is refused before sending', async () => {
    await roundTrip('CHACHA20-POLY1305', { ciphertext: 47, iv: 12, tag: 16 });
    const ecb = await client.crypto.encrypt({ kid, msg: new Uint8Array(32), alg: 'AES256-ECB' as CipherAlgorithm }).catch((e: unknown) => e);
    expect(ecb).toBeInstanceOf(HemValidationError);
  }, 60_000);

  // verifies: REQ-OPS-008
  it('two GCM encryptions of the same message use different IVs', async () => {
    const a = await client.crypto.encrypt({ kid, msg: MSG, alg: 'AES256-GCM' });
    const b = await client.crypto.encrypt({ kid, msg: MSG, alg: 'AES256-GCM' });
    expect(same(a.iv, b.iv)).toBe(false);
    expect(same(a.ciphertext, b.ciphertext)).toBe(false);
  }, 60_000);

  // verifies: REQ-OPS-009
  it.each(['AES256-GCM', 'CHACHA20-POLY1305'] as const)('%s: an altered tag, and other AAD, raise HemOperationFailedError', async (alg) => {
    const encrypted = await client.crypto.encrypt({ kid, msg: MSG, alg, aad: AAD });
    const tag = Uint8Array.from(encrypted.tag as Uint8Array);
    tag[0] = (tag[0] as number) ^ 0x80;
    const alteredTag = await client.crypto.decrypt({ kid, msg: encrypted.ciphertext, alg, iv: encrypted.iv, tag, aad: AAD }).catch((e: unknown) => e);
    const otherAad = await client.crypto.decrypt({ kid, msg: encrypted.ciphertext, alg, iv: encrypted.iv, tag: encrypted.tag, aad: new Uint8Array([1]) }).catch((e: unknown) => e);
    log(`${alg} failures`, { alteredTag: outcome(alteredTag), otherAad: outcome(otherAad) });
    expect(alteredTag).toBeInstanceOf(HemOperationFailedError);
    expect(otherAad).toBeInstanceOf(HemOperationFailedError);
  }, 60_000);

  // verifies: REQ-OPS-008
  it('an algorithm of another key size than the stored key raises HemBadRequestError (AES128-GCM on an AES256 key; AES256-CBC on an AES128 key)', async () => {
    const smaller = await client.crypto.encrypt({ kid, msg: MSG, alg: 'AES128-GCM' }).catch((e: unknown) => e);
    const small = await keys.create({ type: 'AES128' });
    const larger = await client.crypto.encrypt({ kid: small, msg: MSG, alg: 'AES256-CBC' }).catch((e: unknown) => e);
    const chachaOnSmall = await client.crypto.encrypt({ kid: small, msg: MSG, alg: 'CHACHA20-POLY1305' }).catch((e: unknown) => e);
    log('key size other than alg', { aes128GcmOnAes256: outcome(smaller), aes256CbcOnAes128: outcome(larger), chachaOnAes128: outcome(chachaOnSmall) });
    expect(smaller).toBeInstanceOf(HemBadRequestError);
    expect(larger).toBeInstanceOf(HemBadRequestError);
    expect(chachaOnSmall).toBeInstanceOf(HemBadRequestError);
  }, 60_000);
});
