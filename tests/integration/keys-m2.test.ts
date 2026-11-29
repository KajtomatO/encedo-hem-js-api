// Live: key update, import and derive on EHEMTEST keys only, plus unsupported
// derive targets sent through the binding core without the library's type
// validation (the 1.2.2 echo of ARCHITECTURE.md §6 quirk 4 is gone on 1.3.1).
// Findings go to the run log (prefix `[keys-m2]`).
import { generateKeyPairSync } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { KEY_DERIVE } from '../../src/api/keymgmt.js';
import { invoke } from '../../src/api/core.js';
import { contextOf } from '../../src/client.js';
import { HemBadRequestError, type HemClient, HemDeviceStateError, HemNotFoundError } from '../../src/index.js';
import { describeDevice, deviceClient } from '../support/integration-env.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[keys-m2] ${label}: ${JSON.stringify(value)}\n`);
}

const same = (a: Uint8Array | undefined, b: Uint8Array): boolean => a !== undefined && a.length === b.length && a.every((byte, i) => byte === b[i]);

/** A fresh X25519 public key from Web Crypto, raw (32 bytes). */
async function localX25519PublicKey(): Promise<Uint8Array> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair;
  return new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
}

/** A fresh Ed25519 public key from Web Crypto, raw (32 bytes). */
async function localEd25519PublicKey(): Promise<Uint8Array> {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  return new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
}

/** A fresh ML-KEM-768 encapsulation key from node:crypto: the last 1184 bytes of its SPKI (OAS 5029). */
function localMlKem768PublicKey(): Uint8Array {
  const spki = generateKeyPairSync('ml-kem-768').publicKey.export({ type: 'spki', format: 'der' });
  return new Uint8Array(spki.subarray(spki.length - 1184));
}

describeDevice('key update, import and derive on the device', () => {
  let client: HemClient;
  let keys: TestKeys;
  let aliceKid: string;
  let bobKid: string;

  beforeAll(async () => {
    client = deviceClient();
    keys = new TestKeys(client);
    aliceKid = await keys.create({ type: 'CURVE25519', descr: new TextEncoder().encode('EHEMTEST m2 alice') });
    bobKid = await keys.create({ type: 'CURVE25519' });
    log('setup', { created: keys.created.length });
  }, 120_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  const entryOf = async (kid: string) => (await client.keys.listAll()).find((key) => key.kid === kid);

  // verifies: REQ-KEY-006
  it('updates field by field: a label only keeps the description, a description only keeps the label, an empty one removes it (read back through get)', async () => {
    const original = await client.keys.get(aliceKid);
    expect(same(original.descr, new TextEncoder().encode('EHEMTEST m2 alice'))).toBe(true);
    const positionOf = async (kid: string) => (await client.keys.listAll()).findIndex((key) => key.kid === kid);
    const before = { alice: await positionOf(aliceKid), bob: await positionOf(bobKid) };

    const label = keys.label();
    await client.keys.update({ kid: aliceKid, label });
    const renamed = await client.keys.get(aliceKid);
    expect(renamed.label).toBe(label);
    expect(same(renamed.descr, original.descr ?? new Uint8Array(0))).toBe(true);
    expect(renamed.created).toBe(original.created);
    // The rewritten record moves to the end of the listing (OAS 4898-4899); the virtual HEM keeps
    // its position (docs/FW-1.3.1-DIFFERENCES.md D-19). Recorded, never asserted.
    const after = { alice: await positionOf(aliceKid), bob: await positionOf(bobKid), total: (await client.keys.listAll()).length };
    log('update position', { before, after, aliceLast: after.alice === after.total - 1 });

    const descr = new TextEncoder().encode('EHEMTEST m2 renamed');
    await client.keys.update({ kid: aliceKid, descr });
    const described = await client.keys.get(aliceKid);
    expect(described.label).toBe(label);
    expect(same(described.descr, descr)).toBe(true);

    await client.keys.update({ kid: aliceKid, descr: new Uint8Array(0) });
    const removed = await client.keys.get(aliceKid);
    expect(removed.label).toBe(label);
    expect(removed.descr === undefined || removed.descr.length === 0).toBe(true);
    const listed = await entryOf(aliceKid);
    expect(listed?.label).toBe(label);
    expect(listed?.descr === undefined || listed.descr.length === 0).toBe(true);
    log('update', { renamedDescr: renamed.descr?.length, describedDescr: described.descr?.length, removedDescr: removed.descr?.length ?? null, listedDescr: listed?.descr?.length ?? null });
  }, 60_000);

  // verifies: REQ-KEY-006, REQ-API-002
  it('refuses an update of an unknown key with 404 HemNotFoundError, a rename and a removal alike', async () => {
    const unknown = 'ffffffffffffffffffffffffffffff00';
    const rename = await client.keys.update({ kid: unknown, label: 'EHEMTEST-nope' }).catch((e: unknown) => e);
    const removal = await client.keys.update({ kid: unknown, descr: new Uint8Array(0) }).catch((e: unknown) => e);
    log('update unknown key', { rename: (rename as HemNotFoundError).status, removal: (removal as HemNotFoundError).status });
    expect(rename).toBeInstanceOf(HemNotFoundError);
    expect((rename as HemNotFoundError).status).toBe(404);
    expect(removal).toBeInstanceOf(HemNotFoundError);
    expect((removal as HemNotFoundError).status).toBe(404);
  }, 60_000);

  // verifies: REQ-KEY-008, REQ-API-002
  it('imports a freshly generated X25519 public key once and reads it back unchanged; the second import is 409 HemDeviceStateError', async () => {
    const pubkey = await localX25519PublicKey();
    const kid = await client.keys.import({ label: keys.label(), pubkey, type: 'CURVE25519', descr: new TextEncoder().encode('EHEMTEST m2 import') });
    keys.track(kid);
    const entry = await entryOf(kid);
    const details = await client.keys.get(kid);
    log('import', { type: entry?.type.raw, getType: details.type?.raw, pubkeyMatches: same(details.pubkey, pubkey) });
    expect(entry?.type.raw).toBe('ECDH,CURVE25519'); // neither PKEY nor ATT on an imported key (OAS 5015-5016)
    expect(same(details.pubkey, pubkey)).toBe(true);

    // The key id is computed from the key as sent, so the same key again is a duplicate (OAS 5018-5019, 5114-5118).
    const again = await client.keys.import({ label: keys.label(), pubkey, type: 'CURVE25519' }).catch((e: unknown) => e);
    log('import twice', { name: (again as Error).name, status: (again as HemDeviceStateError).status });
    expect(again).toBeInstanceOf(HemDeviceStateError);
    expect((again as HemDeviceStateError).status).toBe(409);
    expect((again as HemDeviceStateError).message).toMatch(/already stored/);
  }, 60_000);

  // verifies: REQ-KEY-008
  it('imports an ED25519 key with mode ECDH as ECDH,ExDSA,ED25519, and a real ML-KEM-768 public key', async () => {
    const ed = await client.keys.import({ label: keys.label(), pubkey: await localEd25519PublicKey(), type: 'ED25519', mode: 'ECDH' });
    keys.track(ed);
    const mlkem = localMlKem768PublicKey();
    const kem = await client.keys.import({ label: keys.label(), pubkey: mlkem, type: 'MLKEM768' });
    keys.track(kem);
    const edEntry = await entryOf(ed);
    const kemEntry = await entryOf(kem);
    const kemDetails = await client.keys.get(kem);
    log('ED25519 and ML-KEM-768 imports', { ed: edEntry?.type.raw, kem: kemEntry?.type.raw, kemPubkeyMatches: same(kemDetails.pubkey, mlkem) });
    expect(edEntry?.type.raw).toBe('ECDH,ExDSA,ED25519');
    expect(kemEntry?.type.raw).toBe('PQC,MLKEM768');
    expect(same(kemDetails.pubkey, mlkem)).toBe(true);
  }, 60_000);

  // verifies: REQ-KEY-008, REQ-API-002
  it('refuses an X25519 key of 32 zero bytes with 400 HemBadRequestError (the device public-key check)', async () => {
    const error = await client.keys.import({ label: keys.label(), pubkey: new Uint8Array(32), type: 'CURVE25519' }).catch((e: unknown) => e);
    log('X25519 zero key', { name: (error as Error).name, status: (error as HemBadRequestError).status });
    if (typeof error === 'string') keys.track(error);
    expect(error).toBeInstanceOf(HemBadRequestError);
    expect((error as HemBadRequestError).status).toBe(400);
  }, 60_000);

  // verifies: REQ-KEY-009, REQ-API-002
  it('derives an AES256 key from two X25519 keys and finds it in the list; the same derive again is 409 HemDeviceStateError', async () => {
    const label = keys.label();
    const kid = await client.keys.derive({ kid: aliceKid, label, type: 'AES256', peer: { extKid: bobKid }, descr: new TextEncoder().encode('EHEMTEST m2 derived') });
    keys.track(kid);
    expect(kid).not.toBe(aliceKid);
    const entry = await entryOf(kid);
    expect(entry?.label).toBe(label);
    expect(entry?.type.raw).toBe('AES256'); // a derived key has no ATT (OAS 5138)
    log('derive', { kid, type: entry?.type.raw });

    // The same parent, peer and target give the same key id: 409 (OAS 5170-5171, 5273-5277; 406 on firmware 1.2.2).
    const again = await client.keys.derive({ kid: aliceKid, label: keys.label(), type: 'AES256', peer: { extKid: bobKid } }).catch((e: unknown) => e);
    log('derive the same key again', { outcome: again instanceof Error ? `${again.name} ${(again as HemDeviceStateError).status}` : `kid ${String(again)}` });
    if (typeof again === 'string') keys.track(again);
    expect(again).toBeInstanceOf(HemDeviceStateError);
    expect((again as HemDeviceStateError).status).toBe(409);
    expect((again as HemDeviceStateError).message).toMatch(/derived key is already stored/);
  }, 60_000);

  // verifies: REQ-KEY-009, REQ-API-002
  it.each(['EHEMTEST-NOT-A-TYPE', 'MLKEM768'])('an unsupported target %s sent past the library’s validation is 400 and creates nothing', async (type) => {
    // The library refuses such a type before sending; sent through the binding core, firmware 1.3.1
    // answers 400 once the IKM is obtained (OAS 5170, 5249-5253) — no longer the 1.2.2 echo of the source key id.
    const label = keys.label();
    const body = { kid: aliceKid, label, type, ext_kid: bobKid };
    const outcome = await invoke(contextOf(client), KEY_DERIVE, { body }).then(
      (r) => ({ kind: 'reply' as const, kid: String(r['kid']).toLowerCase() }),
      (error: unknown) => ({ kind: 'error' as const, name: (error as Error).name, status: (error as { status?: number }).status }),
    );
    log(`derive target ${type}`, outcome);
    if (outcome.kind === 'reply' && outcome.kid !== aliceKid) keys.track(outcome.kid);
    const created = (await client.keys.listAll()).filter((key) => key.label === label);
    for (const key of created) keys.track(key.kid);
    expect(outcome).toEqual({ kind: 'error', name: 'HemBadRequestError', status: 400 });
    expect(created).toEqual([]);
  }, 60_000);
});
