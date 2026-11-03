// The pairing operation (M3): device calls and relay in order, the hand-over
// before the wait, the payload for the Encedo app, and the error that names
// the stored key when the relay's final step fails.
import { describe, expect, it } from 'vitest';
import { pairingPayload } from '../../src/auth/pairing.js';
import { bytesToBase64 } from '../../src/codec/base64.js';
import { sha256 } from '../../src/crypto/webcrypto.js';
import {
  HemAbortError,
  HemApprovalTimeoutError,
  HemOperationFailedError,
  HemRelayError,
  HemUnsupportedError,
  type PairingCheck,
  type PairingConfirmation,
  type PairingHandle,
  type PairingRegistration,
  type PairingRelay,
  type PendingPairing,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const EPK = new Uint8Array(32).fill(5);
const EPK_B64 = bytesToBase64(EPK);
const EID_B64 = bytesToBase64(new Uint8Array(32).fill(6));
const PID_B64 = bytesToBase64(new Uint8Array(32).fill(7));
const KID = '00112233445566778899aabbccddeeff';
const CONFIG = {
  iat: 1, uts: 2, devid: '0011223344556677', eid: EID_B64, eid_sign: 'Ag==', user: 'owner', email: 'o@example.com', hostname: 'my.ence.do', dnsd: true, trusted_ts: true,
  trusted_backend: false, allow_keysearch: true, origin: '*', ctx: 0, ip: '192.168.7.1/24', http_option_hsts: false, http_option_dosprot_mode: 0, spk: 'Aw==', nonce: 'BA==',
};

/** An in-memory pairing relay with scripted check outcomes; records every call with its arguments. */
class MemoryRelay implements PairingRelay {
  readonly log: string[] = [];
  readonly registrations: PairingRegistration[] = [];
  readonly confirmations: PairingConfirmation[] = [];
  constructor(
    private readonly outcomes: (PairingCheck | Error)[],
    private readonly finaliseFailure?: Error,
  ) {}
  getKey(eid: string): Promise<string> {
    this.log.push(`getKey ${eid}`);
    return Promise.resolve(EPK_B64);
  }
  register(registration: PairingRegistration): Promise<PairingHandle> {
    this.log.push('register');
    this.registrations.push(registration);
    return Promise.resolve({ rid: 'rid-1', link: 'https://api.encedo.com/notify/register/challenge/rid-1' });
  }
  check(rid: string): Promise<PairingCheck> {
    this.log.push(`check ${rid}`);
    const next = this.outcomes.length > 1 ? this.outcomes.shift() : this.outcomes[0];
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? { status: 'pending' });
  }
  finalise(rid: string, confirmation: PairingConfirmation): Promise<void> {
    this.log.push(`finalise ${rid}`);
    this.confirmations.push(confirmation);
    return this.finaliseFailure ? Promise.reject(this.finaliseFailure) : Promise.resolve();
  }
}

function device(): FakeFetch {
  return loginDevice()
    .always('GET', '/api/system/config', { body: CONFIG })
    .always('POST', '/api/auth/ext/init', (request) => ({ body: { request: `req-for-${(request.json() as { epk: string }).epk}`, eid: EID_B64 } }))
    .always('POST', '/api/auth/ext/validate', (request) => ({ body: { kid: KID, code: bytesToBase64(new Uint8Array(32).fill(9)), echo: request.json() } }));
}

const completed: PairingCheck = { status: 'completed', pid: PID_B64, reply: 'r.e.p' };

describe('auth.beginPairing', () => {
  // verifies: REQ-AUTH-026
  it('runs config read → relay key → device request → register, passing every value on unchanged, and hands over before any wait', async () => {
    const relay = new MemoryRelay([completed]);
    const fake = device();
    const pending = await loggedInClient(fake, { pairingRelay: relay }).auth.beginPairing();
    expect(relay.log).toEqual([`getKey ${EID_B64}`, 'register']);
    expect(fake.requests.filter((r) => r.path !== '/api/auth/token').map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/system/config', 'POST /api/auth/ext/init']);
    expect(fake.requestsTo('POST', '/api/auth/ext/init')[0]?.json()).toEqual({ epk: EPK_B64 });
    expect(relay.registrations).toEqual([{ epk: EPK_B64, eid: EID_B64, request: `req-for-${EPK_B64}` }]);
    expect(pending.rid).toBe('rid-1');
    expect(pending.link).toBe('https://api.encedo.com/notify/register/challenge/rid-1');
    expect(pending.device).toEqual({ user: 'owner', email: 'o@example.com', hostname: 'my.ence.do' });
    expect(pending.request).toBe(`req-for-${EPK_B64}`);
    expect(pending.eid).toEqual(new Uint8Array(32).fill(6));
  });

  // verifies: REQ-AUTH-026, REQ-AUTH-005
  it('uses one token, of scope auth:ext:pair, for the config read and the device request', async () => {
    const fake = device();
    await loggedInClient(fake, { pairingRelay: new MemoryRelay([completed]) }).auth.beginPairing();
    expect(loginScopes(fake)).toEqual(['auth:ext:pair']);
  });

  // verifies: REQ-AUTH-026
  it('composes the QR payload as Encedo Manager does: {link, hash, user, email, hostname}, hash = base64 SHA-256 of the request', async () => {
    const fake = device();
    const pending = await loggedInClient(fake, { pairingRelay: new MemoryRelay([completed]) }).auth.beginPairing();
    const hash = bytesToBase64(await sha256(new TextEncoder().encode(pending.request)));
    expect(pending.payload).toBe(`{"link":"${pending.link}","hash":"${hash}","user":"owner","email":"o@example.com","hostname":"my.ence.do"}`);
    expect(Object.keys(JSON.parse(pending.payload) as object)).toEqual(['link', 'hash', 'user', 'email', 'hostname']);
  });

  // verifies: REQ-AUTH-026
  it('payload vector: fixed inputs give fixed bytes', async () => {
    // SHA-256("abc") = ba7816bf…; its standard base64 is the hash.
    expect(await pairingPayload('https://l', 'abc', { user: 'u', email: 'e', hostname: 'h' })).toBe(
      '{"link":"https://l","hash":"ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=","user":"u","email":"e","hostname":"h"}',
    );
  });

  // verifies: REQ-AUTH-026
  it('raises HemUnsupportedError without a pairing relay, before any request', async () => {
    const fake = device();
    await expect(loggedInClient(fake, { pairingRelay: null }).auth.beginPairing()).rejects.toThrow(HemUnsupportedError);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-AUTH-023
  it('fails on a mobile-mode client before any device or relay request', async () => {
    const relay = new MemoryRelay([completed]);
    const fake = device();
    await expect(loggedInClient(fake, { passphrase: undefined, mobileApproval: true, pairingRelay: relay }).auth.beginPairing()).rejects.toThrow(HemUnsupportedError);
    expect(fake.requests).toHaveLength(0);
    expect(relay.log).toEqual([]);
  });

  // verifies: REQ-AUTH-026
  it('wraps a failing relay call in HemRelayError naming the leg', async () => {
    const relay = new MemoryRelay([completed]);
    relay.register = () => Promise.reject(new Error('broker down'));
    const error = await loggedInClient(device(), { pairingRelay: relay }).auth.beginPairing().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemRelayError);
    expect((error as HemRelayError).operation).toBe('relay.pairing.register');
  });
});

describe('auth.waitForPairing', () => {
  // verifies: REQ-AUTH-026
  it('polls until the app answers, submits the reply to the device, finalises with the device result, and returns kid and code', async () => {
    const relay = new MemoryRelay([{ status: 'pending' }, { status: 'pending' }, completed]);
    const fake = device();
    const client = loggedInClient(fake, { pairingRelay: relay });
    const pending = await client.auth.beginPairing();
    const outcome = await client.auth.waitForPairing(pending, { intervalMs: 1 });
    expect(outcome).toEqual({ kid: KID, code: new Uint8Array(32).fill(9) });
    expect(relay.log.slice(2)).toEqual(['check rid-1', 'check rid-1', 'check rid-1', 'finalise rid-1']);
    expect(fake.requestsTo('POST', '/api/auth/ext/validate')[0]?.json()).toEqual({ pid: PID_B64, reply: 'r.e.p' });
    expect(relay.confirmations).toEqual([{ kid: KID, code: bytesToBase64(new Uint8Array(32).fill(9)) }]);
  });

  // verifies: REQ-AUTH-026
  it('names the stored key id when the relay cannot be told about the pairing', async () => {
    const relay = new MemoryRelay([completed], new Error('broker gone'));
    const client = loggedInClient(device(), { pairingRelay: relay });
    const pending = await client.auth.beginPairing();
    const error = await client.auth.waitForPairing(pending, { intervalMs: 1 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemRelayError);
    expect((error as HemRelayError).message).toContain(KID);
    expect((error as HemRelayError).message).toContain('delete');
    expect((error as HemRelayError).operation).toBe('relay.pairing.finalise');
  });

  // verifies: REQ-AUTH-026, REQ-AUTH-024
  it("raises the device's 406 and does not finalise", async () => {
    const relay = new MemoryRelay([completed]);
    const fake = device().on('POST', '/api/auth/ext/validate', { status: 406 });
    const client = loggedInClient(fake, { pairingRelay: relay });
    const pending = await client.auth.beginPairing();
    await expect(client.auth.waitForPairing(pending, { intervalMs: 1 })).rejects.toThrow(HemOperationFailedError);
    expect(relay.log).not.toContain('finalise rid-1');
  });

  // verifies: REQ-AUTH-026
  it('times out with HemApprovalTimeoutError while the app stays silent', async () => {
    const relay = new MemoryRelay([{ status: 'pending' }]);
    const client = loggedInClient(device(), { pairingRelay: relay });
    const pending = await client.auth.beginPairing();
    await expect(client.auth.waitForPairing(pending, { timeoutMs: 20, intervalMs: 5 })).rejects.toThrow(HemApprovalTimeoutError);
    expect(relay.log.filter((l) => l.startsWith('check')).length).toBeGreaterThan(1);
  });

  // verifies: REQ-AUTH-026
  it('keeps waiting through a transient relay failure', async () => {
    const relay = new MemoryRelay([new HemRelayError('down', { status: 503 }), completed]);
    const client = loggedInClient(device(), { pairingRelay: relay });
    const pending = await client.auth.beginPairing();
    expect((await client.auth.waitForPairing(pending, { intervalMs: 1 })).kid).toBe(KID);
  });

  // verifies: REQ-AUTH-026, REQ-NET-005
  it("stops on the caller's signal", async () => {
    const relay = new MemoryRelay([{ status: 'pending' }]);
    const client = loggedInClient(device(), { pairingRelay: relay });
    const pending = await client.auth.beginPairing();
    const controller = new AbortController();
    const wait = client.auth.waitForPairing(pending, { intervalMs: 1000, signal: controller.signal });
    controller.abort();
    await expect(wait).rejects.toThrow(HemAbortError);
  });
});

describe('auth.pair', () => {
  // verifies: REQ-AUTH-026
  it('begins, hands over through onReady before the wait, and resolves with the outcome', async () => {
    const relay = new MemoryRelay([{ status: 'pending' }, completed]);
    const client = loggedInClient(device(), { pairingRelay: relay });
    let ready: PendingPairing | undefined;
    let checksAtReady = -1;
    const outcome = await client.auth.pair({
      intervalMs: 1,
      onReady: (pending) => {
        ready = pending;
        checksAtReady = relay.log.filter((l) => l.startsWith('check')).length;
      },
    });
    expect(ready?.payload).toContain('"hash":');
    expect(checksAtReady).toBe(0);
    expect(outcome.kid).toBe(KID);
  });
});
