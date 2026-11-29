// The simulated authenticator of the live tests (tests/support/sim-authenticator.ts):
// its scheme-A sealing and opening with tamper cases, its JWTs read with the
// library's own codec, and the whole pairing and approval cycle through the
// library's pairing and approval code against an in-memory device that follows
// the 1.3.1 constructions (OAS 1058-1538) with its own code.
import { describe, expect, it } from 'vitest';
import { EJWT_HEADER } from '../../src/auth/ejwt.js';
import { base64ToBytes, base64UrlToBytes, bytesToBase64, bytesToBase64Url, bytesToHex, hexToBytes, strictBase64ToBytes } from '../../src/codec/base64.js';
import { utf8Decode, utf8Encode } from '../../src/codec/utf8.js';
import { hmacSha256, importX25519PrivateKey, x25519 as libX25519, x25519PublicKey } from '../../src/crypto/webcrypto.js';
import { HemApprovalRejectedError, HemApprovalTimeoutError, HemClient, HemUnauthenticatedError } from '../../src/index.js';
import { FakeFetch, type RecordedRequest } from '../support/fake-fetch.js';
import { issueToken, vectorChallenge } from '../support/login.js';
import {
  SimRefusal,
  SimulatedAuthenticator,
  buildJwt,
  exportPrivate,
  openJwt,
  openScope,
  peekJwt,
  sealScope,
  simKeyPair,
  simKeyPairFrom,
  x25519,
} from '../support/sim-authenticator.js';
import { loginVector as v } from '../support/vectors.js';

const bytes = (n: number, fill: number): Uint8Array => new Uint8Array(n).fill(fill);
const JTI = bytes(32, 0x5a);
const ECDH = bytes(32, 0x33);

async function refusal(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(SimRefusal);
  return (error as SimRefusal).message;
}

describe('scheme A: sealing and opening the scope', () => {
  // verifies: REQ-TEST-013
  it.each(['keymgmt:list', 'keymgmt:list keymgmt:gen', 'x'.repeat(16), 'x'.repeat(15), 'x'.repeat(17), 'keymgmt:use:0123456789abcdef0123456789abcdef#eyJ0IjoiMDAwMSJ9'])(
    'round-trips %j: ciphertext in whole blocks with at least one pad byte, then the 32-byte MAC',
    async (scope) => {
      const sealed = await sealScope(scope, JTI, ECDH);
      expect(sealed).toMatch(/^A[A-Za-z0-9+/]+={0,2}$/);
      const blob = strictBase64ToBytes(sealed.slice(1)) as Uint8Array;
      expect(blob.length - 32).toBe((Math.floor(utf8Encode(scope).length / 16) + 1) * 16);
      // The MAC is HMAC(K, unpadded scope) with K = HMAC(ecdh, jti) (OAS 1337-1342), computed here with the library's HMAC.
      const k = await hmacSha256(ECDH, JTI);
      expect(blob.slice(-32)).toEqual(await hmacSha256(k, utf8Encode(scope)));
      expect(await openScope(sealed, JTI, ECDH)).toBe(scope);
    },
  );

  // verifies: REQ-TEST-013
  it('refuses a flipped ciphertext byte, a wrong scheme letter, a truncated value, a wrong key and a wrong jti', async () => {
    const sealed = await sealScope('keymgmt:list keymgmt:gen', JTI, ECDH);
    const blob = strictBase64ToBytes(sealed.slice(1)) as Uint8Array;
    const flipped = blob.slice();
    flipped[3] = (flipped[3] as number) ^ 0x01;
    expect(await refusal(openScope(`A${bytesToBase64(flipped)}`, JTI, ECDH))).toMatch(/MAC|padding/);
    const macFlipped = blob.slice();
    macFlipped[blob.length - 1] = (macFlipped[blob.length - 1] as number) ^ 0x80;
    expect(await refusal(openScope(`A${bytesToBase64(macFlipped)}`, JTI, ECDH))).toMatch(/MAC/);
    expect(await refusal(openScope(`B${sealed.slice(1)}`, JTI, ECDH))).toMatch(/scheme/);
    expect(await refusal(openScope(`A${bytesToBase64(blob.slice(0, blob.length - 1))}`, JTI, ECDH))).toMatch(/blocks/);
    expect(await refusal(openScope(`A${bytesToBase64(blob.slice(16))}`, JTI, ECDH))).toMatch(/MAC|padding/);
    expect(await refusal(openScope(`A${bytesToBase64(blob.slice(0, 40))}`, JTI, ECDH))).toMatch(/blocks/);
    expect(await refusal(openScope(sealed.slice(0, -4), JTI, ECDH))).toMatch(/blocks|base64/);
    expect(await refusal(openScope(`A${bytesToBase64(blob).replace(/=+$/, '')}`, JTI, ECDH))).toMatch(/base64/);
    expect(await refusal(openScope(sealed, JTI, bytes(32, 0x34)))).toMatch(/MAC|padding/);
    expect(await refusal(openScope(sealed, bytes(32, 0x5b), ECDH))).toMatch(/MAC|padding/);
  });
});

describe('JWTs of the simulated authenticator', () => {
  // verifies: REQ-TEST-013
  it('builds the eJWT header and an HS256 MAC that the library codec and HMAC verify; a wrong key is refused', async () => {
    const key = bytes(32, 0x11);
    const jwt = await buildJwt({ jti: bytesToBase64(JTI), iss: bytesToBase64(bytes(32, 2)), label: 'EHEMTEST-x' }, key);
    const [h, p, s] = jwt.split('.') as [string, string, string];
    expect(utf8Decode(base64UrlToBytes(h))).toBe(EJWT_HEADER);
    expect(JSON.parse(utf8Decode(base64UrlToBytes(p)))).toEqual({ jti: bytesToBase64(JTI), iss: bytesToBase64(bytes(32, 2)), label: 'EHEMTEST-x' });
    expect(base64UrlToBytes(s)).toEqual(await hmacSha256(key, utf8Encode(`${h}.${p}`)));
    expect(await openJwt(jwt, key)).toMatchObject({ label: 'EHEMTEST-x' });
    expect(await refusal(openJwt(jwt, bytes(32, 0x12)))).toMatch(/MAC/);
    expect(await refusal(openJwt(`${h}.${p}.${bytesToBase64Url(bytes(32, 0))}`, key))).toMatch(/MAC/);
    expect(await refusal(openJwt(`${h}.${p}`, key))).toMatch(/three/);
    expect(peekJwt(jwt).header).toEqual(JSON.parse(EJWT_HEADER));
  });

  // verifies: REQ-TEST-013
  it('key pairs round-trip through their 32-byte private key and agree with the library X25519', async () => {
    const pair = await simKeyPair();
    const again = await simKeyPairFrom(await exportPrivate(pair));
    expect(again.publicKey).toEqual(pair.publicKey);
    const other = await importX25519PrivateKey(bytes(32, 0x42));
    const otherPublic = await x25519PublicKey(other);
    expect(await x25519(pair.privateKey, otherPublic)).toEqual(await libX25519(other, pair.publicKey));
  });
});

// --- an in-memory 1.3.1 device for the cycle --------------------------------------------

const enc = (claims: unknown): string => bytesToBase64Url(utf8Encode(JSON.stringify(claims)));
const HEADER = bytesToBase64Url(utf8Encode('{"alg":"HS256","typ":"JWT","ecdh":"x25519"}'));

async function deviceJwt(claims: unknown, key: Uint8Array): Promise<string> {
  const signed = `${HEADER}.${enc(claims)}`;
  return `${signed}.${bytesToBase64Url(await hmacSha256(key, utf8Encode(signed)))}`;
}

/** Claims of a JWT whose MAC checks out with X25519(device, iss); `undefined` otherwise. */
async function deviceVerify(device: CryptoKey, jwt: string): Promise<Record<string, unknown> | undefined> {
  const [h, p, s] = jwt.split('.') as [string, string, string];
  const claims = JSON.parse(utf8Decode(base64UrlToBytes(p))) as Record<string, unknown>;
  const iss = strictBase64ToBytes(String(claims['iss']));
  if (iss?.length !== 32) return undefined;
  const mac = await hmacSha256(await libX25519(device, iss), utf8Encode(`${h}.${p}`));
  return bytesToBase64Url(mac) === s ? claims : undefined;
}

interface StoredApp {
  readonly kid: string;
  readonly pid: string;
  readonly pub: string;
  readonly label: string;
}

/**
 * A device that runs ext/init, ext/validate, ext/request and ext/token with
 * the 1.3.1 constructions (OAS 1077-1082, 1133-1162, 1318-1344, 1417-1458),
 * written independently of the simulated authenticator, plus a passphrase
 * login and the configuration read.
 */
async function cycleDevice(): Promise<{ fake: FakeFetch; apps: StoredApp[]; nonces: Map<string, string | null> }> {
  const devicePrivate = await importX25519PrivateKey(bytes(32, 0x77));
  const eid = bytesToBase64(await x25519PublicKey(devicePrivate));
  const apps: StoredApp[] = [];
  const pairingNonces = new Set<string>();
  // Approval nonces with the ctx they were bound to (null: none).
  const nonces = new Map<string, string | null>();
  const fake = new FakeFetch()
    .always('GET', '/api/auth/token', { body: vectorChallenge })
    .always('POST', '/api/auth/token', issueToken('U'))
    .always('GET', '/api/system/config', { body: { eid, user: 'u', email: 'e@x', hostname: 'h' } })
    .always('POST', '/api/auth/ext/init', async (request: RecordedRequest) => {
      const { epk } = request.json() as { epk: string };
      const jti = bytesToBase64(crypto.getRandomValues(new Uint8Array(32)));
      pairingNonces.add(jti);
      const key = await libX25519(devicePrivate, base64ToBytes(epk));
      return { body: { request: await deviceJwt({ jti, exp: v.iat + 86400, aud: epk, iss: eid }, key), eid } };
    })
    .always('POST', '/api/auth/ext/validate', async (request: RecordedRequest) => {
      const { pid, reply } = request.json() as { pid: string; reply: string };
      const claims = await deviceVerify(devicePrivate, reply);
      if (claims === undefined || !pairingNonces.delete(String(claims['jti']))) return { status: 401 };
      if (strictBase64ToBytes(pid)?.length !== 32) return { status: 400 };
      if (apps.some((app) => app.pub === claims['iss'])) return { status: 409 };
      const kid = bytesToHex((await hmacSha256(bytes(32, 1), base64ToBytes(String(claims['iss'])))).slice(0, 16));
      apps.push({ kid, pid, pub: String(claims['iss']), label: String(claims['label']) });
      const code = await hmacSha256(await libX25519(devicePrivate, base64ToBytes(String(claims['epk']))), utf8Encode(reply));
      return { body: { kid, code: bytesToBase64(code) } };
    })
    .always('POST', '/api/auth/ext/request', async (request: RecordedRequest) => {
      const body = request.json() as { epk: string; scope: string | string[]; ctx?: string; note?: string };
      const jtiBytes = crypto.getRandomValues(new Uint8Array(32));
      const jti = bytesToBase64(jtiBytes);
      nonces.set(jti, body.ctx ?? null);
      const text = Array.isArray(body.scope) ? body.scope.join(' ') : body.scope;
      const sealed: Record<string, string> = {};
      for (const app of apps.slice(0, 8)) {
        const k = await hmacSha256(await libX25519(devicePrivate, base64ToBytes(app.pub)), jtiBytes);
        const aes = await crypto.subtle.importKey('raw', k.slice(0, 16), 'AES-CBC', false, ['encrypt']);
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: k.slice(16, 32) }, aes, utf8Encode(text).slice()));
        const mac = await hmacSha256(k, utf8Encode(text));
        sealed[app.pid] = `A${bytesToBase64(Uint8Array.from([...ct, ...mac]))}`;
      }
      const claims: Record<string, unknown> = { iss: eid, aud: body.epk, iat: v.iat, exp: v.iat + 3600, jti, scope: sealed };
      if (body.ctx !== undefined) claims['ctx'] = body.ctx;
      if (body.note !== undefined) claims['note'] = body.note;
      return { body: { authreq: await deviceJwt(claims, await libX25519(devicePrivate, base64ToBytes(body.epk))), epk: body.epk } };
    })
    .always('POST', '/api/auth/ext/token', async (request: RecordedRequest) => {
      const { authreply } = request.json() as { authreply: string };
      const claims = await deviceVerify(devicePrivate, authreply);
      if (claims === undefined) return { status: 401 };
      const app = apps.find((a) => a.pid === claims['pid']);
      if (app === undefined || app.pub !== claims['iss']) return { status: 406 };
      const jti = String(claims['jti']);
      // The ctx binding: a ctx that differs, is missing or is added is 401 and the nonce stays (OAS 1432-1438).
      if (!nonces.has(jti) || nonces.get(jti) !== ((claims['ctx'] as string | undefined) ?? null)) return { status: 401 };
      nonces.delete(jti);
      const k = await hmacSha256(await libX25519(devicePrivate, base64ToBytes(app.pub)), base64ToBytes(jti));
      const blob = base64ToBytes(String(claims['scope']).slice(1));
      const aes = await crypto.subtle.importKey('raw', k.slice(0, 16), 'AES-CBC', false, ['decrypt']);
      const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: k.slice(16, 32) }, aes, blob.slice(0, -32)));
      if (bytesToBase64(await hmacSha256(k, plain)) !== bytesToBase64(blob.slice(-32))) return { status: 406 };
      const values = utf8Decode(plain).split('#')[0]?.split(' ') ?? [];
      const sub = bytesToBase64(hexToBytes(app.kid));
      // An unsigned token: the client never verifies it; its claims are UTF-8 JSON (the ctx may be multi-byte).
      return { body: { token: `${HEADER}.${enc({ sub, scope: values.length === 1 ? values[0] : values, exp: v.iat + 900, ctx: claims['ctx'] })}.c2ln` } };
    });
  return { fake, apps, nonces };
}

describe('the simulated authenticator through the library, against an in-memory 1.3.1 device', () => {
  // verifies: REQ-TEST-013, REQ-AUTH-026, REQ-AUTH-023, REQ-AUTH-024, REQ-AUTH-014, REQ-AUTH-015, REQ-AUTH-016
  it('pairs through the pairing relay, approves a two-value set with a ctx through the approval relay, rejects, and refuses a reply with another ctx', async () => {
    const { fake, apps, nonces } = await cycleDevice();
    const sim = await SimulatedAuthenticator.create('EHEMTEST-unit-sim');
    sim.pairingDelayChecks = 1;
    sim.nowSeconds = () => v.iat;
    const client = new HemClient({
      url: 'https://my.ence.do',
      fetch: fake.fetch,
      passphrase: v.passphrase,
      now: () => v.iat * 1000,
      checkinRelay: null,
      pairingRelay: sim.pairingRelay(),
      approvalRelay: sim.approvalRelay(),
    });

    // Pairing: the library's own pairing operation, with the simulated relay.
    let shown = '';
    const outcome = await client.auth.pair({ intervalMs: 1, onReady: (pending) => (shown = pending.payload) });
    expect(JSON.parse(shown)).toMatchObject({ link: expect.stringMatching(/^sim:\/\/pair\//), user: 'u', email: 'e@x', hostname: 'h' });
    expect(apps).toEqual([{ kid: outcome.kid, pid: bytesToBase64(sim.pid), pub: bytesToBase64(sim.identity.publicKey), label: 'EHEMTEST-unit-sim' }]);
    expect(sim.kid).toBe(outcome.kid);
    expect(outcome.code).toEqual(await sim.expectedCode((fake.requestsTo('POST', '/api/auth/ext/validate')[0]?.json() as { reply: string }).reply));
    expect(sim.events.map((e) => e.step)).toEqual(['pairing.getKey', 'pairing.register', 'pairing.check', 'pairing.check', 'pairing.finalise']);

    // Approval of a two-value set with a multi-byte ctx at the 64-byte limit and a note.
    const ctx = 'é'.repeat(32);
    const session = await client.auth.approve(['keymgmt:list', 'keymgmt:gen'], { ctx, note: 'EHEMTEST note' }, { intervalMs: 1 });
    expect(session.scopes).toEqual(['keymgmt:list', 'keymgmt:gen']);
    expect(session.role).toEqual({ kind: 'app', id: expect.any(String) });
    expect(sim.opened.at(-1)?.scope).toBe('keymgmt:list keymgmt:gen');
    expect(sim.opened.at(-1)?.claims).toMatchObject({ ctx, note: 'EHEMTEST note' });
    const redeemed = fake.requestsTo('POST', '/api/auth/ext/token').at(-1)?.json() as { authreply: string };
    expect(peekJwt(redeemed.authreply).claims).toMatchObject({ ctx, pid: bytesToBase64(sim.pid), iss: bytesToBase64(sim.identity.publicKey) });

    // A declining app: the library's rejected outcome, nothing redeemed.
    sim.decision = 'reject';
    const tokensBefore = fake.requestsTo('POST', '/api/auth/ext/token').length;
    await expect(client.auth.approve('keymgmt:search', {}, { intervalMs: 1 })).rejects.toThrow(HemApprovalRejectedError);
    sim.decision = 'expire';
    await expect(client.auth.approve('keymgmt:search', {}, { intervalMs: 1 })).rejects.toThrow(HemApprovalTimeoutError);
    expect(fake.requestsTo('POST', '/api/auth/ext/token')).toHaveLength(tokensBefore);

    // The ctx binding: a reply with another ctx, or none, is 401 with the ctx cause named; the right one redeems after.
    const relay = sim.approvalRelay();
    const epk = await relay.getKey();
    const request = await client.auth.requestApproval({ epk, scope: 'keymgmt:del', ctx: 'EHEMTEST-ctx' });
    const opened = await sim.openRequest(request.authreq, epk);
    for (const wrong of ['other', null]) {
      const error = await client.auth.redeemApproval({ authreply: await sim.authreply(opened, { ctx: wrong }), scope: 'keymgmt:del' }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HemUnauthenticatedError);
      expect((error as HemUnauthenticatedError).message).toContain('ctx differs');
    }
    expect(nonces.has(opened.claims['jti'] as string)).toBe(true);
    expect((await client.auth.redeemApproval({ authreply: await sim.authreply(opened), scope: 'keymgmt:del' })).scopes).toEqual(['keymgmt:del']);
  });

  // verifies: REQ-TEST-013, REQ-AUTH-026
  it('refuses a pairing request made for a key it did not hand out, and a confirmation code that does not match', async () => {
    const sim = await SimulatedAuthenticator.create('EHEMTEST-unit-sim');
    const relay = sim.pairingRelay();
    const devicePrivate = await importX25519PrivateKey(bytes(32, 0x77));
    const eid = bytesToBase64(await x25519PublicKey(devicePrivate));
    const epk = await relay.getKey(eid);
    const forged = await deviceJwt({ jti: bytesToBase64(JTI), exp: 1, aud: epk, iss: eid }, bytes(32, 9));
    expect(await refusal(relay.register({ epk, eid, request: forged }))).toMatch(/MAC/);
    expect(await refusal(relay.register({ epk: bytesToBase64(bytes(32, 1)), eid, request: forged }))).toMatch(/did not hand out/);
    const request = await deviceJwt({ jti: bytesToBase64(JTI), exp: 1, aud: epk, iss: eid }, await libX25519(devicePrivate, base64ToBytes(epk)));
    const { rid } = await relay.register({ epk, eid, request });
    expect(await refusal(relay.finalise(rid, { kid: '00'.repeat(16), code: bytesToBase64(bytes(32, 0)) }))).toMatch(/confirmation code/);
  });
});
