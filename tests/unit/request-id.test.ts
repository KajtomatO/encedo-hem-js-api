// The caller's request ID (REQ-NET-014) through the client: it goes on the
// call's own device requests (the approval calls' ext/request and ext/token
// included) and on the repeat after a re-login, never on a login (shared by
// calls, REQ-AUTH-013), the check-in of a clock recovery, or a cloud relay;
// an invalid value is refused before any device or relay request. The per-operation sweep is in conformance.test.ts.
import { describe, expect, it } from 'vitest';
import { type ApprovalRelay, type CheckinRelay, HemClient, type HemClientOptions, HemValidationError, type PairingRelay, type RelayCallOptions } from '../../src/index.js';
import { FakeFetch, type RecordedRequest } from '../support/fake-fetch.js';
import { fakeToken, issueToken, vectorChallenge } from '../support/login.js';
import { loginVector as v } from '../support/vectors.js';

const KID = '0123456789abcdef0123456789abcdef';
const ID = 'job-42.step_1';
const ENVELOPE = { offset: 0, deleted: 0, invalid: 0, total: 0, listed: 0, list: [] };
const EPK = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';
const INVALID_IDS = ['', 'x'.repeat(65), 'a b', 'a/b', 'é'];

const loginDevice = (): FakeFetch =>
  new FakeFetch()
    .always('GET', '/api/auth/token', { body: vectorChallenge })
    .always('POST', '/api/auth/token', issueToken())
    .always('GET', /^\/api\/keymgmt\/list/, { body: ENVELOPE })
    .always('GET', '/api/system/checkin', { body: { check: 'check-token' } })
    .always('POST', '/api/system/checkin', { body: { status: 'OK' } });

const newClient = (fake: FakeFetch, extra: Partial<HemClientOptions> = {}): HemClient =>
  new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, passphrase: v.passphrase, now: () => v.iat * 1000, checkinRelay: null, ...extra });

const idOf = (request: RecordedRequest | undefined): string | undefined => request?.headers['x-request-id'];
const logins = (fake: FakeFetch): RecordedRequest[] => fake.requests.filter((r) => r.path === '/api/auth/token');

/** A check-in relay that records the options of every exchange. */
/** An approval relay that records every call and its options; check answers `approved`. */
class RecordingApprovalRelay implements ApprovalRelay {
  readonly calls: string[] = [];
  readonly options: unknown[] = [];
  getKey(options?: RelayCallOptions): Promise<string> {
    this.calls.push('getKey');
    this.options.push(options);
    return Promise.resolve(EPK);
  }
  submit(_submission: unknown, options?: RelayCallOptions): Promise<string> {
    this.calls.push('submit');
    this.options.push(options);
    return Promise.resolve('handle');
  }
  check(_handle: string, options?: RelayCallOptions): Promise<{ status: 'approved'; authreply: string }> {
    this.calls.push('check');
    this.options.push(options);
    return Promise.resolve({ status: 'approved', authreply: 'reply.jws' });
  }
}

/** A pairing relay that records every call. */
class RecordingPairingRelay implements PairingRelay {
  readonly calls: string[] = [];
  getKey(): Promise<string> {
    this.calls.push('getKey');
    return Promise.resolve(EPK);
  }
  register(): Promise<{ rid: string; link: string }> {
    this.calls.push('register');
    return Promise.resolve({ rid: EPK, link: 'https://example.invalid/p' });
  }
  check(): Promise<{ status: 'pending' }> {
    this.calls.push('check');
    return Promise.resolve({ status: 'pending' });
  }
  finalise(): Promise<void> {
    this.calls.push('finalise');
    return Promise.resolve();
  }
}

const approvalDevice = (): FakeFetch =>
  new FakeFetch()
    .always('POST', '/api/auth/ext/request', { body: { authreq: 'a.b.c', epk: EPK } })
    .always('POST', '/api/auth/ext/token', { body: { token: fakeToken({ sub: 'YXBw', scope: 'keymgmt:list', exp: v.iat + 900 }) } });

class RecordingCheckinRelay implements CheckinRelay {
  readonly options: unknown[] = [];
  exchange(_check: string, options?: RelayCallOptions): Promise<string> {
    this.options.push(options);
    return Promise.resolve('checked-reply');
  }
}

describe('request ID through the client', () => {
  // verifies: REQ-NET-014
  it('goes on the operation request; the login the call needs first carries none', async () => {
    const fake = loginDevice();
    await newClient(fake).keys.list(undefined, { requestId: ID });
    expect(idOf(fake.requestsTo('GET', '/api/keymgmt/list')[0])).toBe(ID);
    expect(logins(fake)).toHaveLength(2);
    for (const login of logins(fake)) expect(idOf(login)).toBeUndefined();
  });

  // verifies: REQ-NET-014, REQ-AUTH-008
  it('goes on the repeat after a 401 with the same value; neither login carries it', async () => {
    const fake = loginDevice();
    const client = newClient(fake);
    await client.keys.list();
    fake.on('GET', '/api/keymgmt/list', { status: 401 });
    const from = fake.requests.length;
    await client.keys.list(undefined, { requestId: ID });
    const sent = fake.requests.slice(from);
    expect(sent.map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/keymgmt/list', 'GET /api/auth/token', 'POST /api/auth/token', 'GET /api/keymgmt/list']);
    expect(sent.map(idOf)).toEqual([ID, undefined, undefined, ID]);
  });

  // verifies: REQ-NET-014
  it('differs per call on one client, and a call without one sends none', async () => {
    const fake = loginDevice();
    const client = newClient(fake);
    await client.keys.list(undefined, { requestId: 'first' });
    await client.keys.list(undefined, { requestId: 'second' });
    await client.keys.list();
    expect(fake.requestsTo('GET', '/api/keymgmt/list').map(idOf)).toEqual(['first', 'second', undefined]);
  });

  // verifies: REQ-NET-014
  it('is checked before the login an operation needs: zero requests for an invalid value', async () => {
    for (const requestId of ['', 'x'.repeat(65), 'a b', 'a/b', 'é']) {
      const fake = loginDevice();
      const error = await newClient(fake).crypto.hmac({ kid: KID, msg: Uint8Array.from([1]) }, { requestId }).then(() => undefined, (e: unknown) => e);
      expect(error, JSON.stringify(requestId)).toBeInstanceOf(HemValidationError);
      expect(fake.requests, JSON.stringify(requestId)).toHaveLength(0);
    }
  });

  // verifies: REQ-NET-014
  it('auth.login refuses an invalid value before any request and sends a valid one on no request', async () => {
    const fake = loginDevice();
    const client = newClient(fake);
    // Like its scope check, auth.login refuses a bad value synchronously (tests/unit/auth-login.test.ts).
    expect(() => client.auth.login('keymgmt:list', { requestId: 'a b' })).toThrow(HemValidationError);
    expect(fake.requests).toHaveLength(0);
    await client.auth.login('keymgmt:list', { requestId: ID });
    expect(fake.requests).toHaveLength(2);
    for (const request of fake.requests) expect(idOf(request)).toBeUndefined();
  });

  // verifies: REQ-NET-014
  it('never reaches the check-in relay; the device legs of system.checkin carry it', async () => {
    const fake = loginDevice();
    const relay = new RecordingCheckinRelay();
    await newClient(fake, { checkinRelay: relay }).system.checkin({ requestId: ID });
    expect(fake.requests.map((r) => `${r.method} ${r.path} ${idOf(r) ?? '-'}`)).toEqual([`GET /api/system/checkin ${ID}`, `POST /api/system/checkin ${ID}`]);
    expect(relay.options).toHaveLength(1);
    expect(Object.keys(relay.options[0] as object)).toEqual(['signal']);
  });

  // verifies: REQ-NET-014, REQ-AUTH-009
  it('is not sent on the check-in a clock recovery runs inside the login', async () => {
    const fake = loginDevice().on('GET', '/api/auth/token', { status: 403 }, { body: vectorChallenge });
    const relay = new RecordingCheckinRelay();
    await newClient(fake, { checkinRelay: relay }).keys.list(undefined, { requestId: ID });
    expect(fake.requests.map((r) => `${r.method} ${r.path} ${idOf(r) ?? '-'}`)).toEqual([
      'GET /api/auth/token -',
      'GET /api/system/checkin -',
      'POST /api/system/checkin -',
      'GET /api/auth/token -',
      'POST /api/auth/token -',
      `GET /api/keymgmt/list ${ID}`,
    ]);
    expect(Object.keys(relay.options[0] as object)).not.toContain('requestId');
  });

  // verifies: REQ-NET-014
  it('never reaches the approval relay; the device request of beginApproval carries it', async () => {
    const fake = new FakeFetch().always('POST', '/api/auth/ext/request', { body: { authreq: 'a.b.c', epk: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=' } });
    const seen: unknown[] = [];
    const approvalRelay: ApprovalRelay = {
      getKey: (options) => {
        seen.push(options);
        return Promise.resolve('AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=');
      },
      submit: (_submission, options) => {
        seen.push(options);
        return Promise.resolve('handle');
      },
      check: () => Promise.resolve({ status: 'pending' }),
    };
    await newClient(fake, { passphrase: undefined, mobileApproval: true, approvalRelay }).auth.beginApproval('keymgmt:list', {}, { requestId: ID });
    expect(fake.requests.map(idOf)).toEqual([ID]);
    expect(seen).toHaveLength(2);
    for (const options of seen) expect(Object.keys(options as object)).toEqual(['signal']);
  });
  // verifies: REQ-NET-014
  it('beginApproval refuses an invalid value before the relay or the device is asked anything', async () => {
    for (const requestId of INVALID_IDS) {
      const fake = approvalDevice();
      const relay = new RecordingApprovalRelay();
      const client = newClient(fake, { passphrase: undefined, mobileApproval: true, approvalRelay: relay });
      const error = await client.auth.beginApproval('keymgmt:list', {}, { requestId }).then(() => undefined, (e: unknown) => e);
      expect(error, JSON.stringify(requestId)).toBeInstanceOf(HemValidationError);
      expect(relay.calls, JSON.stringify(requestId)).toEqual([]);
      expect(fake.requests, JSON.stringify(requestId)).toHaveLength(0);
    }
  });

  // verifies: REQ-NET-014
  it('pollApproval refuses an invalid value before the relay check, so no approved reply is fetched and dropped', async () => {
    for (const requestId of INVALID_IDS) {
      const fake = approvalDevice();
      const relay = new RecordingApprovalRelay();
      const client = newClient(fake, { passphrase: undefined, mobileApproval: true, approvalRelay: relay });
      const error = await client.auth.pollApproval({ scope: 'keymgmt:list', handle: 'handle' }, { requestId }).then(() => undefined, (e: unknown) => e);
      expect(error, JSON.stringify(requestId)).toBeInstanceOf(HemValidationError);
      expect(relay.calls, JSON.stringify(requestId)).toEqual([]);
      expect(fake.requests, JSON.stringify(requestId)).toHaveLength(0);
    }
  });

  // verifies: REQ-NET-014
  it('goes on the redeem of pollApproval, a request of that call alone; the relay check receives only signal', async () => {
    const fake = approvalDevice();
    const relay = new RecordingApprovalRelay();
    const client = newClient(fake, { passphrase: undefined, mobileApproval: true, approvalRelay: relay });
    const result = await client.auth.pollApproval({ scope: 'keymgmt:list', handle: 'handle' }, { requestId: ID });
    expect(result.status).toBe('approved');
    expect(fake.requests.map((r) => `${r.method} ${r.path} ${idOf(r) ?? '-'}`)).toEqual([`POST /api/auth/ext/token ${ID}`]);
    expect(relay.calls).toEqual(['check']);
    expect(Object.keys(relay.options[0] as object)).toEqual(['signal']);
  });

  // verifies: REQ-NET-014
  it('beginPairing, health and the uploads refuse an invalid value with zero requests', async () => {
    for (const requestId of INVALID_IDS) {
      const fake = loginDevice();
      const relay = new RecordingPairingRelay();
      const client = newClient(fake, { pairingRelay: relay });
      const calls: [string, () => Promise<unknown>][] = [
        ['auth.beginPairing', () => client.auth.beginPairing({ requestId })],
        ['system.health', () => client.system.health({ requestId })],
        ['system.uploadFirmware', () => client.system.uploadFirmware(Uint8Array.from([1]), { requestId })],
        ['system.uploadDashboard', () => client.system.uploadDashboard(Uint8Array.from([1]), { requestId })],
      ];
      for (const [name, call] of calls) {
        const error = await call().then(() => undefined, (e: unknown) => e);
        expect(error, `${name} ${JSON.stringify(requestId)}`).toBeInstanceOf(HemValidationError);
      }
      expect(relay.calls, JSON.stringify(requestId)).toEqual([]);
      expect(fake.requests, JSON.stringify(requestId)).toHaveLength(0);
    }
  });
});
