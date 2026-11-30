// Scope sets on firmware 1.3.1: one acquisition per set, a cache keyed by
// the set, the any-token posture, the 12-hour lifetime cap, the uptime
// challenge, and the grammar check at every entry point.
import { beforeAll, describe, expect, it } from 'vitest';
import { ANY_TOKEN, type OperationSpec, invoke } from '../../src/api/core.js';
import { buildLoginProof, deriveLoginKey, type LoginKey } from '../../src/auth/ejwt.js';
import { EPOCH_FLOOR_SECONDS, showsDrift } from '../../src/auth/recovery.js';
import { Session, type TokenSource } from '../../src/auth/session.js';
import { contextOf } from '../../src/client.js';
import {
  type ApprovalCheck,
  type ApprovalRelay,
  type ApprovalSubmission,
  type CheckinRelay,
  HemBadRequestError,
  HemClient,
  type HemClientOptions,
  HemTlsRequiredError,
  HemUnauthenticatedError,
  HemValidationError,
} from '../../src/index.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { claimsOf, fakeToken, issueToken, vectorChallenge } from '../support/login.js';
import { loginVector as v } from '../support/vectors.js';

const KID_A = '0123456789abcdef0123456789abcdef';
const KID_B = 'fedcba9876543210fedcba9876543210';
const EPK = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

/** A test-only operation with the given scope (a template, a set, ANY_TOKEN). */
const op = (scope: OperationSpec['scope'], extra: Partial<OperationSpec> = {}): OperationSpec => ({
  name: 'test.op',
  group: 'keymgmt',
  method: 'GET',
  path: '/api/test/{x}',
  scope,
  tlsOnly: false,
  required: [],
  ...extra,
});

/** A fake device that issues tokens echoing the requested scope and answers the test operation. */
const device = (): FakeFetch =>
  new FakeFetch()
    .always('GET', '/api/auth/token', { body: vectorChallenge })
    .always('POST', '/api/auth/token', issueToken())
    .always('GET', /^\/api\/test\//, { body: {} });

/**
 * A fake device whose tokens die when `now()` reboots it: the test operation
 * accepts only tokens issued since the last reboot and answers 401 otherwise.
 */
const rebootingDevice = (): { fake: FakeFetch; now: () => void; readonly refused: number } => {
  let boot = 0;
  let refused = 0;
  const live = new Set<string>();
  const fake = new FakeFetch()
    .always('GET', '/api/auth/token', { body: vectorChallenge })
    .always('POST', '/api/auth/token', (request) => {
      const proof = claimsOf((request.json() as { auth: string }).auth);
      // A boot claim keeps tokens of different boots distinct, as the per-boot session key does.
      const token = fakeToken({ sub: 'U', scope: proof['scope'], exp: proof['exp'], iat: proof['iat'], boot });
      live.add(token);
      return { body: { token } };
    })
    .always('GET', /^\/api\/test\//, (request) => {
      const bearer = (request.headers['authorization'] ?? '').replace(/^Bearer /, '');
      if (live.has(bearer)) return { body: {} };
      refused += 1;
      return { status: 401 };
    });
  return {
    fake,
    now: () => {
      boot += 1;
      live.clear();
    },
    get refused() {
      return refused;
    },
  };
};

let clock = v.iat * 1000;
const newClient = (fake: FakeFetch, extra: Partial<HemClientOptions> = {}): HemClient =>
  new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, passphrase: v.passphrase, now: () => clock, checkinRelay: null, ...extra });
const call = (client: HemClient, scope: OperationSpec['scope'], params: Record<string, string> = {}) =>
  invoke(contextOf(client), op(scope), { params: { x: 'a', ...params } });
/** The `scope` claim of every login proof, in order. */
const logins = (fake: FakeFetch): unknown[] => fake.requestsTo('POST', '/api/auth/token').map((r) => claimsOf((r.json() as { auth: string }).auth)['scope']);
/** The `scope` claim of the bearer of every test-operation request. */
const bearers = (fake: FakeFetch): unknown[] =>
  fake.requestsTo('GET', /^\/api\/test\//).map((r) => {
    const header = r.headers['authorization'];
    return header === undefined ? undefined : claimsOf(header.replace(/^Bearer /, ''))['scope'];
  });

describe('the login proof of a scope set', () => {
  let key: LoginKey;
  beforeAll(async () => {
    key = await deriveLoginKey(v.passphrase, v.eid);
  });

  // verifies: REQ-AUTH-029, REQ-AUTH-002
  it('keeps the REQ-AUTH-002 vector byte for byte for one value and carries a set as the JSON array', async () => {
    const one = await buildLoginProof(key, { jti: v.jti, spk: v.spk, exp: v.exp, iat: v.iat, scope: 'keymgmt:gen' });
    expect(one).toBe(`${v.header}.${v.claims}.${v.tag}`);
    const set = await buildLoginProof(key, { jti: v.jti, spk: v.spk, exp: v.exp, iat: v.iat, scope: ['keymgmt:list', 'keymgmt:gen'] });
    const text = new TextDecoder().decode(Uint8Array.from(atob((set.split('.')[1] as string).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
    expect(text).toBe(`{"jti":"${v.jti}","aud":"${v.spk}","exp":${v.exp},"iat":${v.iat},"iss":"${v.iss}","scope":["keymgmt:list","keymgmt:gen"]}`);
  });
});

describe('one acquisition for a scope set', () => {
  // verifies: REQ-AUTH-029, REQ-AUTH-027, REQ-AUTH-004
  it('auth.login with a set makes one challenge and one proof; either member, the other order and a member alone then need no login', async () => {
    const fake = device();
    const client = newClient(fake);
    const session = await client.auth.login(['keymgmt:list', 'keymgmt:gen']);
    expect(fake.requestsTo('GET', '/api/auth/token')).toHaveLength(1);
    expect(logins(fake)).toEqual([['keymgmt:list', 'keymgmt:gen']]);
    expect(session).toEqual({ scope: ['keymgmt:list', 'keymgmt:gen'], scopes: ['keymgmt:list', 'keymgmt:gen'], role: { kind: 'user' }, expiresAt: v.iat + 28_800 });

    const reordered = await client.auth.login(['keymgmt:gen', 'keymgmt:list']);
    expect(reordered.scope).toEqual(['keymgmt:gen', 'keymgmt:list']);
    const member = await client.auth.login('keymgmt:gen');
    expect(member).toEqual({ scope: 'keymgmt:gen', scopes: ['keymgmt:list', 'keymgmt:gen'], role: { kind: 'user' }, expiresAt: v.iat + 28_800 });
    await call(client, 'keymgmt:list');
    await call(client, 'keymgmt:gen');
    expect(fake.requestsTo('POST', '/api/auth/token')).toHaveLength(1);
    expect(bearers(fake)).toEqual([
      ['keymgmt:list', 'keymgmt:gen'],
      ['keymgmt:list', 'keymgmt:gen'],
    ]);

    // A value outside the set obtains an entry of its own.
    await call(client, 'keymgmt:del');
    expect(logins(fake)).toEqual([['keymgmt:list', 'keymgmt:gen'], 'keymgmt:del']);
  });

  // verifies: REQ-AUTH-004
  it('compares values exactly: one key’s token does not serve another key, keymgmt:list does not serve keymgmt:search', async () => {
    const fake = device();
    const client = newClient(fake);
    await client.auth.login([`keymgmt:use:${KID_A}`, 'keymgmt:list']);
    await call(client, `keymgmt:use:${KID_B}`);
    await call(client, 'keymgmt:search');
    await call(client, `keymgmt:use:${KID_A.toUpperCase()}`);
    expect(logins(fake)).toEqual([[`keymgmt:use:${KID_A}`, 'keymgmt:list'], `keymgmt:use:${KID_B}`, 'keymgmt:search', `keymgmt:use:${KID_A.toUpperCase()}`]);
  });

  // verifies: REQ-AUTH-005, REQ-AUTH-029
  it('an operation declaring two values asks for both in one token', async () => {
    const fake = device();
    const client = newClient(fake);
    await call(client, ['keymgmt:use:{kid}', 'keymgmt:use:{extKid}'], { kid: KID_A, extKid: KID_B });
    await call(client, `keymgmt:use:${KID_B}`);
    expect(logins(fake)).toEqual([[`keymgmt:use:${KID_A}`, `keymgmt:use:${KID_B}`]]);
  });

  // verifies: REQ-AUTH-029, REQ-AUTH-013
  it('a call for a member of a set whose acquisition is in flight waits for it: one challenge', async () => {
    const fake = device();
    const client = newClient(fake);
    const [session] = await Promise.all([client.auth.login(['keymgmt:list', 'keymgmt:gen']), call(client, 'keymgmt:gen'), call(client, 'keymgmt:list')]);
    expect(session.scopes).toEqual(['keymgmt:list', 'keymgmt:gen']);
    expect(fake.requestsTo('GET', '/api/auth/token')).toHaveLength(1);
    expect(logins(fake)).toEqual([['keymgmt:list', 'keymgmt:gen']]);
  });

  // verifies: REQ-AUTH-013
  it('overlapping sets: a set that the acquisition in flight does not cover starts its own', async () => {
    const fake = device();
    const client = newClient(fake);
    await Promise.all([call(client, 'keymgmt:list'), client.auth.login(['keymgmt:list', 'keymgmt:gen']), call(client, 'keymgmt:list')]);
    // Two acquisitions run side by side. Which proof reaches the device first
    // depends on when each one's Web Crypto signature completes (off the main
    // thread), so the order of the two logins is not part of the contract.
    const proofs = logins(fake);
    expect(proofs).toHaveLength(2);
    expect(proofs).toEqual(expect.arrayContaining(['keymgmt:list', ['keymgmt:list', 'keymgmt:gen']]));
    expect(fake.requestsTo('GET', '/api/auth/token')).toHaveLength(2);
    // The second call for keymgmt:list joined the first one's acquisition, not the set's.
    expect(bearers(fake)).toEqual(['keymgmt:list', 'keymgmt:list']);
  });

  // verifies: REQ-AUTH-004, REQ-AUTH-007
  it('an entry expires for all its members at once; the renewal margin applies to the entry', async () => {
    const fake = device();
    const client = newClient(fake, { tokenLifetimeSeconds: 600 });
    await client.auth.login(['keymgmt:list', 'keymgmt:gen']);
    clock = (v.iat + 600 - 61) * 1000;
    await call(client, 'keymgmt:gen');
    expect(logins(fake)).toHaveLength(1);
    clock = (v.iat + 600 - 60) * 1000;
    await call(client, 'keymgmt:list');
    await call(client, 'keymgmt:gen');
    expect(logins(fake)).toEqual([['keymgmt:list', 'keymgmt:gen'], 'keymgmt:list', 'keymgmt:gen']);
    clock = v.iat * 1000;
  });

  // verifies: REQ-AUTH-004, REQ-KEY-007
  it('deleting a key drops every entry whose set contains its value', async () => {
    const fake = device().always('DELETE', `/api/keymgmt/delete/${KID_A}`, { body: {} });
    const client = newClient(fake);
    await client.auth.login([`keymgmt:use:${KID_A}`, 'keymgmt:list']);
    await client.auth.login('keymgmt:search');
    await client.keys.delete(KID_A);
    const tokens = contextOf(client).tokens;
    expect(tokens.has('keymgmt:list')).toBe(false);
    expect(tokens.has('keymgmt:search')).toBe(true);
    expect(tokens.has('keymgmt:del')).toBe(true);
  });
});

describe('a 401 on a set token', () => {
  // verifies: REQ-AUTH-008
  it('re-acquires the whole set in one login and keeps the other entries', async () => {
    const fake = device().on('GET', /^\/api\/test\//, { status: 401 }, { body: {} });
    const client = newClient(fake);
    await client.auth.login('keymgmt:del');
    await client.auth.login(['keymgmt:list', 'keymgmt:gen']);
    await call(client, 'keymgmt:list');
    expect(logins(fake)).toEqual(['keymgmt:del', ['keymgmt:list', 'keymgmt:gen'], ['keymgmt:list', 'keymgmt:gen']]);
    // The other member is served by the re-acquired token, the other entry is still there.
    await call(client, 'keymgmt:gen');
    await call(client, 'keymgmt:del');
    expect(fake.requestsTo('POST', '/api/auth/token')).toHaveLength(3);
    expect(bearers(fake)).toEqual([
      ['keymgmt:list', 'keymgmt:gen'],
      ['keymgmt:list', 'keymgmt:gen'],
      ['keymgmt:list', 'keymgmt:gen'],
      'keymgmt:del',
    ]);
  });
});

describe('a 401 after a reboot', () => {
  /** A Session over a fake source; `send` accepts only tokens issued since the last `reboot()`. */
  const rebootSession = () => {
    let boot = 0;
    let serial = 0;
    const live = new Set<string>();
    const acquired: (readonly string[])[] = [];
    const exp = (): number => Math.floor(clock / 1000) + 3600;
    const source: TokenSource = {
      acquire: (scopes) => {
        acquired.push(scopes);
        serial += 1;
        const token = fakeToken({ sub: 'U', scope: scopes.length === 1 ? scopes[0] : scopes, exp: exp(), boot, serial });
        live.add(token);
        return Promise.resolve({ token });
      },
      discard: () => undefined,
    };
    const session = new Session(source, () => clock);
    const send = (bearer: string): Promise<string> =>
      live.has(bearer) ? Promise.resolve(bearer) : Promise.reject(new HemUnauthenticatedError('stale token', { status: 401 }));
    const reboot = (): void => {
      boot += 1;
      live.clear();
    };
    /** Cache a token obtained outside the session (a redeemed approval). */
    const store = (scope: string): void => {
      const token = fakeToken({ sub: 'U', scope, exp: exp(), boot, stored: true });
      live.add(token);
      session.store(scope, { token });
    };
    return { session, send, reboot, acquired, store };
  };

  // verifies: REQ-AUTH-008
  it('withToken obtains a new token for the rejected set, not an older cached set that also covers it', async () => {
    const t = rebootSession();
    await t.session.login(['keymgmt:list', 'keymgmt:gen']);
    t.store('keymgmt:list');
    t.reboot();
    await expect(t.session.withToken('keymgmt:list', {}, t.send)).resolves.toBeTypeOf('string');
    expect(t.acquired).toEqual([['keymgmt:list', 'keymgmt:gen'], ['keymgmt:list']]);
  });

  // verifies: REQ-AUTH-008, REQ-AUTH-030
  it('withAnyToken with two dead cached tokens makes exactly one new acquisition and succeeds', async () => {
    const t = rebootSession();
    await t.session.login('keymgmt:search');
    await t.session.login(`keymgmt:use:${KID_A}`);
    t.reboot();
    await expect(t.session.withAnyToken({}, t.send)).resolves.toBeTypeOf('string');
    expect(t.acquired).toEqual([['keymgmt:search'], [`keymgmt:use:${KID_A}`], [`keymgmt:use:${KID_A}`]]);
  });
});

describe('operations that accept any valid token', () => {
  // verifies: REQ-AUTH-030, REQ-SYS-037
  it('send a cached token of another scope and perform no login', async () => {
    const fake = device();
    const client = newClient(fake);
    await call(client, `keymgmt:use:${KID_A}`);
    await call(client, ANY_TOKEN);
    expect(logins(fake)).toEqual([`keymgmt:use:${KID_A}`]);
    expect(bearers(fake)).toEqual([`keymgmt:use:${KID_A}`, `keymgmt:use:${KID_A}`]);
  });

  // verifies: REQ-AUTH-030
  it('send the most recently obtained of two unexpired tokens', async () => {
    const fake = device();
    const client = newClient(fake);
    await client.auth.login('keymgmt:list');
    await client.auth.login(['keymgmt:gen', 'keymgmt:del']);
    await call(client, ANY_TOKEN);
    expect(bearers(fake)).toEqual([['keymgmt:gen', 'keymgmt:del']]);
  });

  // verifies: REQ-AUTH-030
  it('log in for keymgmt:list when nothing is cached; a second any-token call performs no login', async () => {
    const fake = device();
    const client = newClient(fake);
    await call(client, ANY_TOKEN);
    await call(client, ANY_TOKEN);
    expect(logins(fake)).toEqual(['keymgmt:list']);
    expect(bearers(fake)).toEqual(['keymgmt:list', 'keymgmt:list']);
  });

  // verifies: REQ-AUTH-030, REQ-AUTH-008
  it('a 401 on the reused token drops it, obtains a new token for its set and repeats the call once', async () => {
    const fake = device().on('GET', /^\/api\/test\//, { status: 401 }, { body: {} });
    const client = newClient(fake);
    await client.auth.login('keymgmt:search');
    await client.auth.login(`keymgmt:use:${KID_A}`);
    await call(client, ANY_TOKEN);
    // The other cached token is not tried: it is from the same boot as the rejected one.
    expect(bearers(fake)).toEqual([`keymgmt:use:${KID_A}`, `keymgmt:use:${KID_A}`]);
    expect(logins(fake)).toEqual(['keymgmt:search', `keymgmt:use:${KID_A}`, `keymgmt:use:${KID_A}`]);
  });

  // verifies: REQ-AUTH-030, REQ-AUTH-008
  it('after a reboot that killed two cached tokens one new acquisition serves the any-token call', async () => {
    const reboot = rebootingDevice();
    const client = newClient(reboot.fake);
    await call(client, 'keymgmt:list');
    await call(client, `keymgmt:use:${KID_A}`);
    reboot.now();
    await call(client, ANY_TOKEN);
    expect(logins(reboot.fake)).toEqual(['keymgmt:list', `keymgmt:use:${KID_A}`, `keymgmt:use:${KID_A}`]);
    expect(bearers(reboot.fake).slice(2)).toEqual([`keymgmt:use:${KID_A}`, `keymgmt:use:${KID_A}`]);
    expect(reboot.refused).toBe(1);
  });

  // verifies: REQ-AUTH-030
  it('a second 401 is the error; there is no third attempt', async () => {
    const fake = device().on('GET', /^\/api\/test\//, { status: 401 }, { status: 401 }, { body: {} });
    const client = newClient(fake);
    await expect(call(client, ANY_TOKEN)).rejects.toThrow(HemUnauthenticatedError);
    expect(fake.requestsTo('GET', /^\/api\/test\//)).toHaveLength(2);
    // The empty cache led to a login for keymgmt:list each time.
    expect(logins(fake)).toEqual(['keymgmt:list', 'keymgmt:list']);
  });

  // verifies: REQ-AUTH-030, REQ-SYS-017
  it('on an uninitialised device with nothing cached go without a token and without a login', async () => {
    const fake = device().always('GET', '/api/system/status', { body: { inited: false } });
    const client = newClient(fake);
    await invoke(contextOf(client), op(ANY_TOKEN, { freshDevice: true }), { params: { x: 'a' } });
    expect(logins(fake)).toEqual([]);
    expect(bearers(fake)).toEqual([undefined]);
  });

  // verifies: REQ-AUTH-030, REQ-SYS-017
  it('a cached token skips the initialisation probe', async () => {
    const fake = device().always('GET', '/api/system/status', { body: { inited: true } });
    const client = newClient(fake);
    await client.auth.login('keymgmt:list');
    await invoke(contextOf(client), op(ANY_TOKEN, { freshDevice: true }), { params: { x: 'a' } });
    expect(fake.requestsTo('GET', '/api/system/status')).toHaveLength(0);
    expect(bearers(fake)).toEqual(['keymgmt:list']);
  });
});

describe('per-invocation HTTPS rule', () => {
  // verifies: REQ-SYS-037
  it('an invocation can make an operation HTTPS-only: refused on http: before any login', async () => {
    const fake = device();
    const client = new HemClient({ url: 'http://192.168.7.1', fetch: fake.fetch, passphrase: v.passphrase, now: () => clock, checkinRelay: null });
    await expect(invoke(contextOf(client), op('keymgmt:list'), { params: { x: 'a' }, tlsOnly: true })).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
    await invoke(contextOf(client), op('keymgmt:list'), { params: { x: 'a' } });
    expect(fake.requestsTo('GET', /^\/api\/test\//)).toHaveLength(1);
  });
});

describe('token lifetime cap', () => {
  // verifies: REQ-AUTH-006
  it('refuses a lifetime above 43 200 seconds with no request; 43 200 itself is accepted and requested', async () => {
    const fake = device();
    expect(() => newClient(fake, { tokenLifetimeSeconds: 43_201 })).toThrow(HemValidationError);
    expect(() => newClient(fake, { tokenLifetimeSeconds: 86_400 })).toThrow(/at most 43200 seconds/);
    expect(fake.requests).toHaveLength(0);
    const client = newClient(fake, { tokenLifetimeSeconds: 43_200 });
    await call(client, 'keymgmt:list');
    const proof = claimsOf((fake.requestsTo('POST', '/api/auth/token')[0]?.json() as { auth: string }).auth);
    expect((proof['exp'] as number) - (proof['iat'] as number)).toBe(43_200);
  });
});

describe('a challenge from the uptime clock', () => {
  // verifies: REQ-AUTH-009
  it('is never drift evidence, whatever the local time', () => {
    expect(EPOCH_FLOOR_SECONDS).toBe(1_631_050_000);
    for (const local of [0, 161_000, v.iat, 4_000_000_000]) {
      expect(showsDrift(101, local * 1000)).toBe(false);
      expect(showsDrift(EPOCH_FLOOR_SECONDS - 1, local * 1000)).toBe(false);
    }
    // At the floor the challenge is a clock reading again.
    expect(showsDrift(EPOCH_FLOOR_SECONDS, v.iat * 1000)).toBe(true);
    expect(showsDrift(EPOCH_FLOOR_SECONDS, (EPOCH_FLOOR_SECONDS - 60) * 1000)).toBe(false);
  });

  // verifies: REQ-AUTH-009
  it('a 401 on the proof after it raises HemUnauthenticatedError with zero check-ins', async () => {
    let exchanges = 0;
    const relay: CheckinRelay = {
      exchange: () => {
        exchanges += 1;
        return Promise.resolve('reply');
      },
    };
    const fake = new FakeFetch().always('GET', '/api/auth/token', { body: { ...vectorChallenge, exp: 101 } }).always('POST', '/api/auth/token', { status: 401 });
    const client = newClient(fake, { checkinRelay: relay });
    await expect(call(client, 'keymgmt:list')).rejects.toThrow(HemUnauthenticatedError);
    expect(exchanges).toBe(0);
    expect(fake.requestsTo('GET', '/api/system/checkin')).toHaveLength(0);
  });
});

describe('the scope grammar at every entry point', () => {
  /** A relay that records every call. */
  class RecordingRelay implements ApprovalRelay {
    calls = 0;
    getKey(): Promise<string> {
      this.calls += 1;
      return Promise.resolve(EPK);
    }
    submit(): Promise<string> {
      this.calls += 1;
      return Promise.resolve('event');
    }
    check(): Promise<ApprovalCheck> {
      this.calls += 1;
      return Promise.resolve({ status: 'pending' });
    }
  }

  const BAD = 'storage:disk2';
  const expectRefused = async (attempt: () => Promise<unknown>, fake: FakeFetch, relay?: RecordingRelay): Promise<void> => {
    const error = await attempt().then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).message).toContain(`"${BAD}"`);
    expect(fake.requests).toHaveLength(0);
    if (relay) expect(relay.calls).toBe(0);
  };

  // verifies: REQ-AUTH-028
  it('auth.login, the approval calls and the redeem refuse an invalid scope with zero requests and no relay call', async () => {
    const fake = new FakeFetch();
    const relay = new RecordingRelay();
    const client = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, passphrase: v.passphrase, checkinRelay: null, approvalRelay: relay });
    await expectRefused(async () => client.auth.login(BAD), fake);
    await expectRefused(async () => client.auth.login(['keymgmt:list', BAD]), fake);
    await expectRefused(() => client.auth.requestApproval({ epk: EPK, scope: BAD }), fake);
    await expectRefused(() => client.auth.beginApproval([BAD]), fake, relay);
    await expectRefused(() => client.auth.approve(BAD), fake, relay);
    await expectRefused(() => client.auth.redeemApproval({ authreply: 'r', scope: BAD }), fake);
  });

  // verifies: REQ-AUTH-028
  it('a library-chosen scope outside the grammar is refused before the login and before the initialisation probe', async () => {
    const fake = device();
    const client = newClient(fake);
    await expectRefused(() => call(client, 'storage:disk{x}', { x: '2' }), fake);
    await expectRefused(() => invoke(contextOf(client), op('storage:disk{x}', { freshDevice: true }), { params: { x: '2' } }), fake);
  });

  // verifies: REQ-AUTH-028
  it('a mobile-mode acquisition is refused before the relay or the device is asked', async () => {
    const fake = new FakeFetch();
    const relay = new RecordingRelay();
    const client = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, checkinRelay: null, approvalRelay: relay, mobileApproval: true });
    await expectRefused(() => call(client, 'storage:disk{x}', { x: '2' }), fake, relay);
  });

  // verifies: REQ-AUTH-028
  it('a device 400 on the proof raises HemBadRequestError naming the requested scope', async () => {
    const fake = new FakeFetch().always('GET', '/api/auth/token', { body: vectorChallenge }).always('POST', '/api/auth/token', { status: 400 });
    const client = newClient(fake);
    const error = await client.auth.login(['keymgmt:list', 'keymgmt:gen']).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemBadRequestError);
    expect((error as HemBadRequestError).status).toBe(400);
    expect((error as HemBadRequestError).message).toContain('["keymgmt:list","keymgmt:gen"]');
  });
});

describe('mobile approval of a scope set', () => {
  /** Approves at once; the reply carries the requested scope as JSON. */
  class SetRelay implements ApprovalRelay {
    readonly submitted: unknown[] = [];
    getKey(): Promise<string> {
      return Promise.resolve(EPK);
    }
    submit(submission: ApprovalSubmission): Promise<string> {
      this.submitted.push(claimsOf(submission.authreq)['scope']);
      return Promise.resolve(`event-${this.submitted.length}`);
    }
    check(handle: string): Promise<ApprovalCheck> {
      const scope = this.submitted[Number(handle.replace('event-', '')) - 1];
      return Promise.resolve({ status: 'approved', authreply: `reply:${JSON.stringify(scope)}` });
    }
  }
  const NOW_S = 1_800_000_000;
  const mobileDevice = (): FakeFetch =>
    new FakeFetch()
      .always('POST', '/api/auth/ext/request', (request) => {
        const { scope } = request.json() as { scope: unknown };
        return { body: { authreq: fakeToken({ iat: NOW_S, scope }), epk: EPK } };
      })
      .always('POST', '/api/auth/ext/token', (request) => {
        const scope: unknown = JSON.parse((request.json() as { authreply: string }).authreply.replace('reply:', ''));
        return { body: { token: fakeToken({ sub: 'YXBwLWlk', scope, exp: NOW_S + 900 }) } };
      })
      .always('GET', /^\/api\/test\//, { body: {} });

  // verifies: REQ-AUTH-029
  it('approve with a three-value set sends one ext/request with the JSON array and one submit; each member then needs no approval', async () => {
    const fake = mobileDevice();
    const relay = new SetRelay();
    const client = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, now: () => NOW_S * 1000, checkinRelay: null, approvalRelay: relay, mobileApproval: { intervalMs: 1 } });
    const set = ['keymgmt:list', 'keymgmt:gen', `keymgmt:use:${KID_A}`];
    const session = await client.auth.approve(set, {}, { intervalMs: 1 });
    expect(session.scopes).toEqual(set);
    expect(fake.requestsTo('POST', '/api/auth/ext/request').map((r) => r.text())).toEqual([`{"epk":"${EPK}","scope":${JSON.stringify(set)}}`]);
    expect(relay.submitted).toEqual([set]);
    for (const value of set) await call(client, value);
    await call(client, ['keymgmt:gen', 'keymgmt:list']);
    expect(relay.submitted).toHaveLength(1);
    expect(fake.requestsTo('POST', '/api/auth/ext/request')).toHaveLength(1);
  });

  // verifies: REQ-AUTH-029
  it('a mobile-mode client acquires a binding’s one value as a string and a login set as an array, one approval each', async () => {
    const fake = mobileDevice();
    const relay = new SetRelay();
    const client = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, now: () => NOW_S * 1000, checkinRelay: null, approvalRelay: relay, mobileApproval: { intervalMs: 1 } });
    await call(client, 'keymgmt:del');
    await client.auth.login(['keymgmt:list', 'keymgmt:search']);
    await call(client, 'keymgmt:search');
    expect(relay.submitted).toEqual(['keymgmt:del', ['keymgmt:list', 'keymgmt:search']]);
  });
});
