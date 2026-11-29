// Disposable: pairing and mobile approval on the run's own module through the
// simulated authenticator (tests/support/sim-authenticator.ts), plugged in as the
// library's pairing and approval relays — no phone and no broker traffic. The
// cycle: pair → the pairing record (EXTAID description, EHEMTEST label, a type
// string that parses) → the same app key again (409) → a mobile-mode login with a
// ctx and one call with its token → a two-value set → a reply with another ctx
// refused, then the right one redeemed → a rejected approval → the pairing record
// deleted, pass or fail. A low-order epk claim at ext/validate is probed (D-22).
// The authorization request of the two-value set is written to
// tmp/ext-auth/authreq-capture.json for the offline fixture of
// tests/unit/sim-authenticator-fixture.test.ts. Findings go to the run log
// (prefix `[ext-sim]`); no key or token is logged.
import { mkdirSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { bytesToBase64, bytesToHex, hexToBytes } from '../../src/codec/base64.js';
import { utf8Encode } from '../../src/codec/utf8.js';
import { HemApprovalRejectedError, HemBadRequestError, type HemClient, HemDeviceStateError, HemError, HemUnauthenticatedError, type KeyEntry } from '../../src/index.js';
import { describeDisposable, deviceClient } from '../support/disposable-env.js';
import { SimulatedAuthenticator, buildJwt, exportPrivate, openJwt, simKeyPair, x25519 } from '../support/sim-authenticator.js';
import { TestKeys, isTestKey } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[ext-sim] ${label}: ${JSON.stringify(value)}\n`);
}

const outcome = (error: unknown): string => (error instanceof HemError ? `${error.name} ${error.status ?? ''}`.trim() : error instanceof Error ? `${error.name}: ${error.message}` : 'succeeded');
const EXTAID = utf8Encode('EXTAID');
const isPairingRecord = (key: Pick<KeyEntry, 'descr'>): boolean => key.descr !== undefined && key.descr.length === 38 && EXTAID.every((b, i) => key.descr?.[i] === b);

describeDisposable('pairing and mobile approval through the simulated authenticator', () => {
  let admin: HemClient;
  let keys: TestKeys;
  let sim: SimulatedAuthenticator;
  let kid: string;
  /** Every URL the global fetch was asked for during this file: the check-in relay's, never a broker's. */
  const cloud: string[] = [];
  const realFetch = globalThis.fetch;

  beforeAll(async () => {
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      cloud.push(input instanceof Request ? input.url : String(input));
      return realFetch(input, init);
    }) as typeof fetch;
    keys = new TestKeys(deviceClient());
    sim = await SimulatedAuthenticator.create(keys.label());
    admin = deviceClient({ pairingRelay: sim.pairingRelay(), approvalRelay: null });
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    // REQ-TEST-006: the pairing records this file made are deleted, pass or fail; then none with an EHEMTEST label is left.
    // A record stored by a pairing that then failed (or by an unexpected second pairing) was never tracked, so every
    // EHEMTEST pairing record still listed is swept here before the check.
    const cleanupError = await keys.cleanup().then(
      () => undefined,
      (error: unknown) => error,
    );
    const owner = deviceClient();
    const strays = (await owner.keys.listAll()).filter((key) => isPairingRecord(key) && isTestKey(key));
    for (const stray of strays) await owner.keys.delete(stray.kid);
    log('stray EHEMTEST pairing records swept', strays.length);
    const left = (await owner.keys.listAll()).filter((key) => isPairingRecord(key) && isTestKey(key));
    log('EHEMTEST pairing records after the cleanup', left.length);
    expect(left).toEqual([]);
    if (cleanupError !== undefined) throw cleanupError;
    log('global fetch requests of this file', cloud.map((url) => new URL(url).host + new URL(url).pathname));
    expect(cloud.filter((url) => new URL(url).pathname.startsWith('/notify'))).toEqual([]);
  });

  // verifies: REQ-TEST-013, REQ-AUTH-026, REQ-AUTH-023, REQ-AUTH-024, REQ-KEY-005, REQ-TEST-006
  it('pairs through the library with the simulated pairing relay; the record carries EXTAID + pid and the EHEMTEST label, and its type parses', async () => {
    sim.pairingDelayChecks = 1;
    let link = '';
    const paired = await admin.auth.pair({ intervalMs: 50, onReady: (pending) => (link = pending.link) });
    kid = paired.kid;
    keys.track(kid);
    expect(sim.kid).toBe(kid);
    expect(link).toMatch(/^sim:\/\/pair\//);
    log('pairing', { steps: sim.events.map((e) => e.step), codeBytes: paired.code.length });

    const record = await admin.keys.get(kid);
    const listed = (await admin.keys.listAll()).find((key) => key.kid === kid);
    log('pairing record', { type: record.type?.raw, listedType: listed?.type.raw, unknown: listed?.type.unknown, label: record.label === sim.label, descrBytes: record.descr?.length });
    expect(record.label).toBe(sim.label);
    expect(record.descr).toEqual(Uint8Array.from([...EXTAID, ...sim.pid]));
    expect(record.pubkey).toEqual(sim.identity.publicKey);
    // REQ-KEY-005: the pairing record's type string parses with no unknown token (OAS 11264-11295).
    expect(listed?.type.unknown).toEqual([]);
    expect(record.type?.unknown).toEqual([]);
    expect(listed?.type.algorithm).toBe('CURVE25519');
    expect(listed !== undefined && isPairingRecord(listed)).toBe(true);
  });

  // verifies: REQ-AUTH-024
  it('pairing the same app key again under a new pid is 409 (HemDeviceStateError) and stores nothing', async () => {
    const again = await SimulatedAuthenticator.create(keys.label(), { identity: sim.identity, confirm: sim.confirm, pid: crypto.getRandomValues(new Uint8Array(32)) });
    const client = deviceClient({ pairingRelay: again.pairingRelay(), approvalRelay: null });
    const error = await client.auth.pair({ intervalMs: 50 }).catch((e: unknown) => e);
    log('the same app key again', { outcome: outcome(error), message: (error as Error).message });
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as HemDeviceStateError).status).toBe(409);
    expect((error as Error).message).toContain('already paired');
    const records = (await admin.keys.listAll()).filter(isPairingRecord);
    expect(records.filter((key) => bytesToHex(key.descr?.slice(6) ?? new Uint8Array()) === bytesToHex(again.pid))).toEqual([]);
  });

  // verifies: REQ-TEST-013, REQ-AUTH-019, REQ-AUTH-014, REQ-AUTH-015, REQ-AUTH-016
  it('a mobile-mode client logs in by an approval with a ctx and makes one call with the token', async () => {
    const ctx = 'EHEMTEST ctx é';
    const mobile = deviceClient({ passphrase: undefined, mobileApproval: { ctx, note: 'EHEMTEST approval', intervalMs: 50, timeoutMs: 30_000 }, approvalRelay: sim.approvalRelay() });
    const listedKeys = await mobile.keys.list();
    const opened = sim.opened.at(-1);
    log('mobile login', { role: mobile.auth.role?.kind, sealedScope: opened?.scope, ctxEchoed: opened?.claims['ctx'] === ctx, listed: listedKeys.listed });
    expect(mobile.auth.role).toEqual({ kind: 'app', id: bytesToBase64(hexToBytes(kid)) });
    expect(opened?.scope).toBe('keymgmt:list');
    expect(opened?.claims).toMatchObject({ ctx, note: 'EHEMTEST approval' });
    expect(listedKeys.keys.some((key) => key.kid === kid)).toBe(true);
  });

  // verifies: REQ-TEST-013, REQ-AUTH-029, REQ-AUTH-014
  it('one approval of a two-value set serves both values; the request is captured for the offline fixture', async () => {
    const client = deviceClient({ passphrase: undefined, approvalRelay: sim.approvalRelay() });
    const session = await client.auth.approve(['keymgmt:list', 'keymgmt:search'], { ctx: 'EHEMTEST-set', note: 'EHEMTEST two values' }, { intervalMs: 50 });
    const opened = sim.opened.at(-1);
    log('set approval', { scopes: session.scopes, sealedScope: opened?.scope });
    expect(opened?.scope).toBe('keymgmt:list keymgmt:search');
    await client.keys.list();
    // The same token serves the second value: a search for the pairing records (descr prefix EXTAID) finds ours.
    const found = await client.keys.search({ descr: EXTAID, match: 'prefix' });
    expect(found.keys.some((key) => key.kid === kid)).toBe(true);

    // The capture of the offline fixture: the request, the keys that open it (test-only, of a module torn down after the run) and what it holds.
    if (opened !== undefined && sim.eid !== undefined) {
      const relay = sim.approvalRelay();
      const epk = await relay.getKey();
      const anonymous = deviceClient({ passphrase: undefined });
      const request = await anonymous.auth.requestApproval({ epk, scope: ['keymgmt:list', 'keymgmt:gen'], ctx: 'EHEMTEST fixture ctx', note: 'EHEMTEST fixture note' });
      await relay.submit(request);
      const captured = sim.opened.at(-1);
      const fixture = {
        source: 'hem-playground f475f49f0d85c915977a7e0544720f994b75ea17, POST /api/auth/ext/request',
        eid: bytesToBase64(sim.eid),
        pid: bytesToBase64(sim.pid),
        appPrivateKey: bytesToBase64(await exportPrivate(sim.identity)),
        relayPrivateKey: bytesToBase64(await exportPrivate(sim.relayKeyOf(epk))),
        epk,
        authreq: request.authreq,
        scope: captured?.scope,
        ctx: 'EHEMTEST fixture ctx',
        note: 'EHEMTEST fixture note',
      };
      mkdirSync('tmp/ext-auth', { recursive: true });
      writeFileSync('tmp/ext-auth/authreq-capture.json', `${JSON.stringify(fixture, null, 2)}\n`);
      log('fixture captured', { scope: fixture.scope, authreqLength: fixture.authreq.length });
      expect(fixture.scope).toBe('keymgmt:list keymgmt:gen');
    }
  });

  // verifies: REQ-AUTH-015, REQ-TEST-013
  it('a reply whose ctx differs from the request’s, or has none, is 401 and leaves the nonce: the right reply is redeemed afterwards', async () => {
    const client = deviceClient({ passphrase: undefined, approvalRelay: null });
    const relay = sim.approvalRelay();
    const epk = await relay.getKey();
    const request = await client.auth.requestApproval({ epk, scope: 'keymgmt:list', ctx: 'EHEMTEST-bound' });
    const opened = await sim.openRequest(request.authreq, epk);
    for (const wrong of ['EHEMTEST-other', null] as const) {
      const error = await client.auth.redeemApproval({ authreply: await sim.authreply(opened, { ctx: wrong }), scope: 'keymgmt:list' }).catch((e: unknown) => e);
      log('reply with another ctx', { ctx: wrong, outcome: outcome(error) });
      expect(error).toBeInstanceOf(HemUnauthenticatedError);
      expect((error as Error).message).toContain('ctx differs');
    }
    const session = await client.auth.redeemApproval({ authreply: await sim.authreply(opened), scope: 'keymgmt:list' });
    expect(session.role?.kind).toBe('app');
    await client.keys.list();
    // One request, one token: the same reply again is 401 (OAS 1436-1437).
    const second = await client.auth.redeemApproval({ authreply: await sim.authreply(opened), scope: 'keymgmt:list' }).catch((e: unknown) => e);
    log('the same reply again', outcome(second));
    expect(second).toBeInstanceOf(HemUnauthenticatedError);
  });

  // verifies: REQ-TEST-013, REQ-AUTH-018
  it('a declining app surfaces as the library’s rejected outcome, and nothing is redeemed', async () => {
    sim.decision = 'reject';
    try {
      const client = deviceClient({ passphrase: undefined, approvalRelay: sim.approvalRelay() });
      const error = await client.auth.approve('keymgmt:list', {}, { intervalMs: 50 }).catch((e: unknown) => e);
      log('rejected approval', outcome(error));
      expect(error).toBeInstanceOf(HemApprovalRejectedError);
      expect(client.auth.role).toBeUndefined();
    } finally {
      sim.decision = 'approve';
    }
  });

  // verifies: REQ-AUTH-024
  it('a reply with a low-order epk claim is 400; whether the app key was stored first is recorded (D-22) and any such record removed', async () => {
    const probe = await SimulatedAuthenticator.create(keys.label());
    const relayKey = await simKeyPair();
    const pairing = await admin.auth.pairingRequest(relayKey.publicKey);
    const claims = await openJwt(pairing.request, await x25519(relayKey.privateKey, pairing.eid));
    const reply = await buildJwt(
      { jti: claims['jti'], iss: bytesToBase64(probe.identity.publicKey), label: probe.label, epk: bytesToBase64(new Uint8Array(32)) },
      await x25519(probe.identity.privateKey, pairing.eid),
    );
    const error = await admin.auth.pairingReply({ pid: probe.pid, reply }).catch((e: unknown) => e);
    const stored = (await admin.keys.listAll()).filter((key) => isPairingRecord(key) && bytesToHex(key.descr?.slice(6) ?? new Uint8Array()) === bytesToHex(probe.pid));
    for (const key of stored) keys.track(key.kid);
    log('low-order epk claim', { outcome: outcome(error), keyStored: stored.length > 0 });
    expect(error).toBeInstanceOf(HemBadRequestError);
    expect((error as Error).message).toContain('EXTAID');
    // D-22: the reference stores the app key before this 400 (OAS 1152-1156), the virtual HEM refuses first; both are accepted.
    expect(stored.length).toBeLessThanOrEqual(1);
  });
});
