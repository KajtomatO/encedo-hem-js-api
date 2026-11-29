// Passphrase change on firmware 1.3.1 (M4, STEP-M4A-090): the user-role proof
// covers the new and the current user key, the master-role (recovery) proof the
// new key alone (OAS 2247-2255, 10605-10639). The fake device here checks the
// proof from its own side of the key agreement — X25519(session private key,
// userkey) — with Web Crypto directly, not with the library's proof code.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contextOf } from '../../src/client.js';
import { base64ToBytes, bytesToBase64 } from '../../src/codec/base64.js';
import {
  type HemClient,
  HemBadRequestError,
  HemDeviceStateError,
  HemError,
  HemForbiddenError,
  HemProtocolError,
  HemUnauthenticatedError,
  HemUnsupportedError,
} from '../../src/index.js';
import type { Session } from '../../src/auth/session.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch, type RecordedRequest, type Reply } from '../support/fake-fetch.js';
import { claimsOf, fakeToken } from '../support/login.js';
import { loginVector as v, passphraseChangeVector as pc } from '../support/vectors.js';

const KEYS = { offset: 0, deleted: 0, total: 0, listed: 0, list: [] };
const BASE_CONFIG = {
  iat: 1, uts: 2, eid: v.eid, eid_sign: 'Ag==', user: 'u', email: 'e', hostname: 'h', dnsd: true, trusted_ts: true,
  trusted_backend: false, allow_keysearch: true, policy: [], origin: '*', ctx: 0, ip: '192.168.7.1/24', http_option_hsts: false, http_option_dosprot_mode: 0,
};
const subtle = globalThis.crypto.subtle;
type Buffer = Uint8Array<ArrayBuffer>;
const copy = (data: Uint8Array): Buffer => new Uint8Array(data);

/** The role (`sub`) of the bearer token a request carried. */
function subOf(request: RecordedRequest): string {
  return claimsOf((request.headers['authorization'] ?? '').replace(/^Bearer /, ''))['sub'] as string;
}

/**
 * A device holding a user key and a per-boot session key pair. Each configuration
 * read issues a fresh 32-byte nonce; a configuration write is accepted once per
 * nonce, which is spent even when the proof fails; the proof key is
 * X25519(session private, new userkey) || X25519(session private, stored userkey)
 * for a `U` token and the first half alone for an `M` token (OAS 2247-2255).
 */
class ProofDevice {
  userkey: string;
  readonly issued: string[] = [];
  readonly posted: string[] = [];
  readonly #used = new Set<string>();
  readonly #session: CryptoKeyPair;
  readonly spk: string;

  private constructor(session: CryptoKeyPair, spk: string, userkey: string) {
    this.#session = session;
    this.spk = spk;
    this.userkey = userkey;
  }

  static async create(userkey: string = v.iss): Promise<ProofDevice> {
    const session = (await subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair;
    const spk = bytesToBase64(new Uint8Array(await subtle.exportKey('raw', session.publicKey)));
    return new ProofDevice(session, spk, userkey);
  }

  readonly config: Reply = () => {
    const nonce = bytesToBase64(globalThis.crypto.getRandomValues(new Uint8Array(32)));
    this.issued.push(nonce);
    return { body: { ...BASE_CONFIG, spk: this.spk, nonce } };
  };

  async #agree(publicKey: string): Promise<Buffer> {
    const peer = await subtle.importKey('raw', copy(base64ToBytes(publicKey)), { name: 'X25519' }, false, []);
    return new Uint8Array(await subtle.deriveBits({ name: 'X25519', public: peer }, this.#session.privateKey, 256));
  }

  readonly write: Reply = async (request) => {
    const body = request.json() as { userkey: string; userkey_hmac: string; userkey_nonce: string };
    this.posted.push(body.userkey_nonce);
    const live = this.issued.includes(body.userkey_nonce) && !this.#used.has(body.userkey_nonce);
    this.#used.add(body.userkey_nonce);
    const parts = [await this.#agree(body.userkey)];
    if (subOf(request) !== 'M') parts.push(await this.#agree(this.userkey));
    const key = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((offset, part) => (key.set(part, offset), offset + part.length), 0);
    const hmac = await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const ok = live && (await subtle.verify('HMAC', hmac, copy(base64ToBytes(body.userkey_hmac)), copy(base64ToBytes(body.userkey_nonce))));
    if (!ok) return { status: 400, body: { updated: false } };
    this.userkey = body.userkey;
    return { body: { updated: true } };
  };

  /** A fake that logs in with `sub` and routes the configuration to this device. */
  fake(sub = 'U'): FakeFetch {
    return loginDevice(sub).always('GET', '/api/system/config', this.config).always('POST', '/api/system/config', this.write).always('GET', '/api/keymgmt/list', { body: KEYS });
  }
}

/** The `iss` (public key) of every login proof, in order. */
const loginKeys = (fake: FakeFetch): string[] => fake.requestsTo('POST', '/api/auth/token').map((r) => claimsOf((r.json() as { auth: string }).auth)['iss'] as string);
const writes = (fake: FakeFetch): RecordedRequest[] => fake.requestsTo('POST', '/api/system/config');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('auth.changePassphrase — the 1.3.1 proofs', () => {
  // verifies: REQ-SYS-013, REQ-AUTH-003
  it('user role: the recorded 64-byte-key vector (new, then current), with the read’s nonce unchanged', async () => {
    const fake = loginDevice('U').always('GET', '/api/system/config', { body: { ...BASE_CONFIG, spk: pc.spk, nonce: pc.nonce } }).on('POST', '/api/system/config', { body: { updated: true } });
    await expect(loggedInClient(fake).auth.changePassphrase(pc.passphrase)).resolves.toBeUndefined();
    expect(operationRequests(fake).map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/system/config', 'POST /api/system/config']);
    expect(writes(fake)[0]?.json()).toEqual({ userkey: pc.userkey, userkey_hmac: pc.userkeyHmacUser, userkey_nonce: pc.nonce });
  });

  // verifies: REQ-SYS-013
  it('master role: the recorded 32-byte-key vector (new key alone)', async () => {
    const fake = loginDevice('M').always('GET', '/api/system/config', { body: { ...BASE_CONFIG, spk: pc.spk, nonce: pc.nonce } }).on('POST', '/api/system/config', { body: { updated: true } });
    await loggedInClient(fake).auth.changePassphrase(pc.passphrase);
    expect(writes(fake)[0]?.json()).toEqual({ userkey: pc.userkey, userkey_hmac: pc.userkeyHmacMaster, userkey_nonce: pc.nonce });
  });

  // verifies: REQ-SYS-013, REQ-AUTH-011
  it('user role: the device accepts the proof, the cache is emptied, the next login uses the new key, and the change back is accepted', async () => {
    const device = await ProofDevice.create();
    const fake = device.fake('U');
    const client = loggedInClient(fake);
    await client.keys.list();
    await client.auth.changePassphrase(pc.passphrase);
    expect(device.userkey).toBe(pc.userkey);
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
    expect(contextOf(client).tokens.has('keymgmt:list')).toBe(false);
    await client.keys.list();
    expect(loginKeys(fake)).toEqual([v.iss, v.iss, pc.userkey]);
    // Back: the current key proven now is the new one.
    await client.auth.changePassphrase(v.passphrase);
    expect(device.userkey).toBe(v.iss);
    await client.keys.list();
    expect(loginKeys(fake).at(-1)).toBe(v.iss);
  });

  // verifies: REQ-SYS-013
  it('master role: the device accepts the recovery proof; the master credential and its tokens stay', async () => {
    const device = await ProofDevice.create();
    const fake = device.fake('M');
    const client = loggedInClient(fake);
    await client.auth.changePassphrase(pc.passphrase);
    expect(device.userkey).toBe(pc.userkey);
    expect(contextOf(client).tokens.has('system:config')).toBe(true);
    contextOf(client).tokens.forgetAll();
    await client.auth.login('system:config');
    expect(loginKeys(fake)).toEqual([v.iss, v.iss]);
  });

  // verifies: REQ-SYS-013
  it('a session whose current key is no longer the device’s gets HemBadRequestError; one write, key and credential unchanged', async () => {
    const device = await ProofDevice.create(pc.userkey);
    const fake = device.fake('U');
    const client = loggedInClient(fake);
    const error = await client.auth.changePassphrase('a third passphrase').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemBadRequestError);
    expect((error as HemBadRequestError).status).toBe(400);
    expect((error as HemBadRequestError).body).toEqual({ updated: false });
    expect((error as Error).message).toMatch(/refused the user-key change.*current passphrase.*unchanged.*nonce is spent/);
    expect(writes(fake)).toHaveLength(1);
    expect(device.userkey).toBe(pc.userkey);
    expect(contextOf(client).tokens.has('system:config')).toBe(true);
    contextOf(client).tokens.forgetAll();
    await client.keys.list();
    expect(loginKeys(fake).every((iss) => iss === v.iss)).toBe(true);
  });

  // verifies: REQ-SYS-013
  it('never posts a nonce twice: every attempt reads its own, and a retry after a 400 reads a new one', async () => {
    const device = await ProofDevice.create();
    const fake = loginDevice('U')
      .always('GET', '/api/system/config', device.config)
      .on('POST', '/api/system/config', { status: 400, body: { updated: false } })
      .always('POST', '/api/system/config', device.write);
    const client = loggedInClient(fake);
    await expect(client.auth.changePassphrase(pc.passphrase)).rejects.toThrow(HemBadRequestError);
    await client.auth.changePassphrase(pc.passphrase);
    const posted = writes(fake).map((r) => (r.json() as { userkey_nonce: string }).userkey_nonce);
    expect(posted).toHaveLength(2);
    expect(new Set(posted).size).toBe(2);
    expect(posted).toEqual(device.issued);
    expect(device.userkey).toBe(pc.userkey);
  });

  // verifies: REQ-SYS-013, REQ-AUTH-008
  it('a 401 on the write re-runs the whole attempt once: a new login, a new read and nonce, a new proof — the refused request is never re-sent', async () => {
    const device = await ProofDevice.create();
    const fake = device.fake('U').on('POST', '/api/system/config', { status: 401 });
    const client = loggedInClient(fake);
    await expect(client.auth.changePassphrase(pc.passphrase)).resolves.toBeUndefined();
    expect(operationRequests(fake).map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /api/system/config',
      'POST /api/system/config',
      'GET /api/system/config',
      'POST /api/system/config',
    ]);
    expect(loginScopes(fake)).toEqual(['system:config', 'system:config']);
    const posted = writes(fake).map((r) => (r.json() as { userkey_nonce: string }).userkey_nonce);
    expect(new Set(posted).size).toBe(2);
    expect(posted).toEqual(device.issued);
    expect(device.userkey).toBe(pc.userkey);
    await client.keys.list();
    expect(loginKeys(fake).at(-1)).toBe(pc.userkey);
  });

  // verifies: REQ-SYS-013, REQ-AUTH-008
  it('a second 401 raises HemUnauthenticatedError with no third attempt; the dead token is dropped and no nonce is re-sent', async () => {
    const device = await ProofDevice.create();
    const fake = device.fake('U').on('POST', '/api/system/config', { status: 401 }).on('POST', '/api/system/config', { status: 401 });
    const client = loggedInClient(fake);
    const error = await client.auth.changePassphrase(pc.passphrase).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnauthenticatedError);
    expect((error as HemUnauthenticatedError).status).toBe(401);
    expect((error as Error).message).toContain('no third attempt');
    expect(writes(fake)).toHaveLength(2);
    expect(new Set(writes(fake).map((r) => (r.json() as { userkey_nonce: string }).userkey_nonce)).size).toBe(2);
    expect(loginScopes(fake)).toEqual(['system:config', 'system:config']);
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
    expect(device.userkey).toBe(v.iss);
    // A new call: a new login, a new read, a new nonce.
    await client.auth.changePassphrase(pc.passphrase);
    expect(new Set(writes(fake).map((r) => (r.json() as { userkey_nonce: string }).userkey_nonce)).size).toBe(3);
    expect(device.userkey).toBe(pc.userkey);
  });

  // verifies: REQ-SYS-013
  it('a 401 on the master-role write re-runs once with the 32-byte form; the master credential stays', async () => {
    const device = await ProofDevice.create();
    const fake = device.fake('M').on('POST', '/api/system/config', { status: 401 });
    const client = loggedInClient(fake);
    await client.auth.changePassphrase(pc.passphrase);
    expect(writes(fake)).toHaveLength(2);
    expect(device.userkey).toBe(pc.userkey);
    expect(contextOf(client).tokens.has('system:config')).toBe(true);
  });

  // verifies: REQ-SYS-013
  it('maps a 403 to HemForbiddenError naming the scope and role rule', async () => {
    const fake = (await ProofDevice.create()).fake('U').on('POST', '/api/system/config', { status: 403 });
    const error = await loggedInClient(fake).auth.changePassphrase(pc.passphrase).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemForbiddenError);
    expect((error as Error).message).toMatch(/system:config.*external-authenticator/);
  });

  // verifies: REQ-SYS-013
  it('maps a 409 to HemDeviceStateError: nothing written, call again', async () => {
    const fake = (await ProofDevice.create()).fake('U').on('POST', '/api/system/config', { status: 409, body: { updated: false } });
    const error = await loggedInClient(fake).auth.changePassphrase(pc.passphrase).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as Error).message).toContain('nothing was written');
  });

  // verifies: REQ-SYS-013
  it('refuses an external-authenticator token before the configuration read', async () => {
    const fake = loginDevice('YXBwLWtpZA==').always('GET', '/api/system/config', { body: BASE_CONFIG });
    await expect(loggedInClient(fake).auth.changePassphrase(pc.passphrase)).rejects.toThrow(HemUnsupportedError);
    expect(operationRequests(fake)).toHaveLength(0);
  });

  // verifies: REQ-SYS-013
  it('refuses a user-role change on a client that holds no passphrase-derived key, before the configuration read', async () => {
    const fake = new FakeFetch().always('GET', '/api/system/config', { body: BASE_CONFIG });
    const client: HemClient = loggedInClient(fake, { passphrase: undefined });
    (contextOf(client).tokens as Session).store('system:config', { token: fakeToken({ sub: 'U', scope: 'system:config', exp: v.iat + 3600 }) });
    await expect(client.auth.changePassphrase(pc.passphrase)).rejects.toThrow(HemUnsupportedError);
    expect(fake.requests).toHaveLength(0);
  });
});

describe('auth.changePassphrase — no passphrase in any error', () => {
  const secrets = [v.passphrase, pc.passphrase];
  const visible = (error: unknown): string => {
    const parts: string[] = [];
    for (let e: unknown = error; e !== undefined && e !== null; e = (e as { cause?: unknown }).cause) {
      parts.push(String(e), JSON.stringify(e), (e as Error).message ?? '', (e as HemError).bodyText ?? '', (e as Error).stack ?? '');
      if (!(e instanceof Error)) break;
    }
    return parts.join('\n');
  };
  const cases: [string, (device: ProofDevice) => FakeFetch][] = [
    ['400 (proof refused)', (d) => d.fake('U').on('POST', '/api/system/config', { status: 400, body: { updated: false } })],
    ['401 twice (token refused)', (d) => d.fake('U').on('POST', '/api/system/config', { status: 401 }).on('POST', '/api/system/config', { status: 401 })],
    ['403 (role)', (d) => d.fake('U').on('POST', '/api/system/config', { status: 403 })],
    ['406 (flash)', (d) => d.fake('U').on('POST', '/api/system/config', { status: 406, body: { updated: false } })],
    ['409 (busy)', (d) => d.fake('U').on('POST', '/api/system/config', { status: 409, body: { updated: false } })],
    ['a read without spk', () => loginDevice('U').always('GET', '/api/system/config', { body: { ...BASE_CONFIG, nonce: pc.nonce } })],
    ['a non-JSON write reply', (d) => d.fake('U').on('POST', '/api/system/config', { body: 'not json', headers: { 'content-type': 'text/plain' } })],
  ];

  // verifies: REQ-API-009, REQ-SYS-013
  it.each(cases)('%s: neither the current nor the new passphrase is in the message, properties, JSON form or causes', async (_name, make) => {
    const fake = make(await ProofDevice.create());
    const error = await loggedInClient(fake).auth.changePassphrase(pc.passphrase).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemError);
    const text = visible(error);
    for (const secret of secrets) expect(text).not.toContain(secret);
    expect(error instanceof HemProtocolError || (error as HemError).status !== undefined).toBe(true);
  });
});

describe('auth.changePassphrase — secrets zeroed', () => {
  // verifies: REQ-SYS-013
  it('zeroes both shared secrets and every copy of the proof key after use', async () => {
    const device = await ProofDevice.create();
    const client = loggedInClient(device.fake('U'));
    await client.auth.login('system:config');
    const agreed: { publicKey: CryptoKey; bits: ArrayBuffer }[] = [];
    const hmacKeys: Uint8Array[] = [];
    const deriveBits = subtle.deriveBits.bind(subtle);
    const importKey = subtle.importKey.bind(subtle) as (...args: unknown[]) => Promise<CryptoKey>;
    vi.spyOn(subtle, 'deriveBits').mockImplementation(async (algorithm, baseKey, length) => {
      const bits = await deriveBits(algorithm, baseKey, length);
      const params = algorithm as { name?: string; public?: CryptoKey };
      if (params.name === 'X25519' && params.public) agreed.push({ publicKey: params.public, bits });
      return bits;
    });
    vi.spyOn(subtle, 'importKey').mockImplementation(((...args: unknown[]) => {
      const [format, data, algorithm] = args as [string, Uint8Array, { name?: string }];
      if (format === 'raw' && algorithm?.name === 'HMAC') hmacKeys.push(data);
      return importKey(...args);
    }) as typeof subtle.importKey);
    await client.auth.changePassphrase(pc.passphrase);
    vi.restoreAllMocks();
    // The library's agreements with spk (the device's own agreements use the session private key as base and userkey as peer).
    const withSpk: ArrayBuffer[] = [];
    for (const { publicKey, bits } of agreed) {
      // The fake device imports its peers as non-extractable: those are not the library's.
      if (!publicKey.extractable) continue;
      if (bytesToBase64(new Uint8Array(await subtle.exportKey('raw', publicKey))) === device.spk) withSpk.push(bits);
    }
    expect(withSpk).toHaveLength(2);
    for (const bits of withSpk) expect(new Uint8Array(bits).every((b) => b === 0)).toBe(true);
    // Two 64-byte HMAC keys: the library's (zeroed) and the fake device's own (left as it is).
    const proofKeys = hmacKeys.filter((key) => key.length === 64);
    expect(proofKeys).toHaveLength(2);
    expect(proofKeys.filter((key) => key.every((b) => b === 0))).toHaveLength(1);
    expect(device.userkey).toBe(pc.userkey);
  });
});
