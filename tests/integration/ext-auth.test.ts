// Live: the external-authenticator calls that store nothing, on firmware 1.3.1 —
// the pairing request and the identity proof checked against keys made here
// (Web Crypto, the simulated authenticator's helpers), and approval requests for
// one value, a two-value set, and a ctx and note at their byte limits. Pairing
// itself changes the module and is a disposable test
// (tests/disposable/40-ext-authenticator.test.ts). A low-order key is probed on
// ext/init and ext/mac (D-21). Findings go to the run log (prefix `[ext-auth]`).
import { beforeAll, expect, it } from 'vitest';
import { bytesToBase64, strictBase64ToBytes } from '../../src/codec/base64.js';
import { utf8Encode } from '../../src/codec/utf8.js';
import { HemBadRequestError, type HemClient, HemDeviceError, HemError } from '../../src/index.js';
import { describeDevice, deviceClient } from '../support/integration-env.js';
import { hmac, openJwt, peekJwt, simKeyPair, x25519 } from '../support/sim-authenticator.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[ext-auth] ${label}: ${JSON.stringify(value)}\n`);
}

const outcome = (error: unknown): string => (error instanceof HemError ? `${error.name} ${error.status ?? ''}`.trim() : error instanceof Error ? error.name : 'succeeded');
// u = 0: a low-order X25519 point, whose agreement gives the zero secret (OAS 1075, 1294).
const LOW_ORDER = new Uint8Array(32);

describeDevice('external-authenticator calls that store nothing', () => {
  let client: HemClient;
  let eid: string;

  beforeAll(async () => {
    client = deviceClient();
    eid = bytesToBase64((await client.system.config()).eid);
  });

  // verifies: REQ-AUTH-023, REQ-API-018
  it('ext/init: the pairing request is MAC-ed with X25519(EID, our key), addressed to our key, issued by the device', async () => {
    const relayKey = await simKeyPair();
    const pairing = await client.auth.pairingRequest(relayKey.publicKey);
    expect(bytesToBase64(pairing.eid)).toBe(eid);
    const claims = await openJwt(pairing.request, await x25519(relayKey.privateKey, pairing.eid));
    log('pairing request', { header: peekJwt(pairing.request).header, claims: Object.keys(claims), lifetime: Number(claims['exp']) - Math.floor(Date.now() / 1000) });
    expect(claims['aud']).toBe(bytesToBase64(relayKey.publicKey));
    expect(claims['iss']).toBe(eid);
    expect(strictBase64ToBytes(String(claims['jti']))).toHaveLength(32);
    // exp = now + 24 h (OAS 1077-1080); a minute of slack for the clocks.
    expect(Math.abs(Number(claims['exp']) - (Math.floor(Date.now() / 1000) + 86_400))).toBeLessThan(60);
  });

  // verifies: REQ-AUTH-025
  it('ext/mac: the proof verifies against a locally generated key pair', async () => {
    const local = await simKeyPair();
    const proof = await client.auth.identityProof(local.publicKey);
    expect(bytesToBase64(proof.eid)).toBe(eid);
    expect(proof.nonce).toHaveLength(32);
    expect(proof.mac).toEqual(await hmac(await x25519(local.privateKey, proof.eid), proof.nonce));
    log('identity proof', { nonce: proof.nonce.length, mac: proof.mac.length, verified: true });
  });

  // verifies: REQ-AUTH-023, REQ-AUTH-025
  it('a low-order key: ext/init answers 400; ext/mac 500 by the reference, recorded (D-21)', async () => {
    const init = await client.auth.pairingRequest(LOW_ORDER).catch((e: unknown) => e);
    const mac = await client.auth.identityProof(LOW_ORDER).catch((e: unknown) => e);
    log('low-order epk', { init: outcome(init), mac: outcome(mac), initMessage: (init as Error).message });
    expect(init).toBeInstanceOf(HemBadRequestError);
    expect((init as Error).message).toContain('low-order');
    // D-21: the reference answers 500 (OAS 1292-1294), the virtual HEM 400; either is a refusal.
    expect([HemDeviceError.name, HemBadRequestError.name]).toContain((mac as Error).name);
    expect([400, 500]).toContain((mac as HemError).status);
  });

  // verifies: REQ-AUTH-014, REQ-AUTH-029, REQ-API-020, REQ-API-018
  it('ext/request: an authorization request for one value, for a two-value set, and with a ctx and a note at their byte limits', async () => {
    const anonymous = deviceClient({ passphrase: undefined });
    const ctx = '😀'.repeat(15) + 'éé'; // 64 bytes of UTF-8 in 34 UTF-16 units
    const note = '€'.repeat(42) + 'xx'; // 128 bytes in 44 characters
    expect(utf8Encode(ctx)).toHaveLength(64);
    expect(utf8Encode(note)).toHaveLength(128);
    for (const [scope, details] of [
      ['keymgmt:list', {}],
      [['keymgmt:list', 'keymgmt:gen'], {}],
      ['keymgmt:list', { ctx, note }],
    ] as const) {
      const relayKey = await simKeyPair();
      const epk = bytesToBase64(relayKey.publicKey);
      const request = await anonymous.auth.requestApproval({ epk, scope, ...details });
      expect(request.epk).toBe(epk);
      const claims = await openJwt(request.authreq, await x25519(relayKey.privateKey, strictBase64ToBytes(eid) as Uint8Array));
      log('authorization request', { scope, claims: Object.keys(claims), entries: Object.keys(claims['scope'] as object).length, lifetime: Number(claims['exp']) - Number(claims['iat']) });
      expect(claims).toMatchObject({ iss: eid, aud: epk });
      expect(Number(claims['exp']) - Number(claims['iat'])).toBe(3600);
      expect(typeof claims['scope']).toBe('object');
      if ('ctx' in details) expect(claims).toMatchObject({ ctx, note });
      else expect(claims['ctx']).toBeUndefined();
    }
  });
});
