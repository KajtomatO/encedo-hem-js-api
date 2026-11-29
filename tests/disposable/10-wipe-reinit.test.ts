// Disposable: the classic wipe of the run's own module and its re-initialisation.
// wipe → not initialised → the operations that work without a token there →
// auth/init 403 before a check-in → check-in → provisioning again with the
// personalisation and policy read before the wipe and the run's passphrases →
// both roles log in → a second provisioning is refused. The module ends as it
// started (initialised, same passphrases and policy), so the files after this one
// run on it. Findings go to the run log (prefix `[wipe]`).
import { expect, it } from 'vitest';
import { type HemClient, HemDeviceStateError, HemForbiddenError, type ProvisionConfig } from '../../src/index.js';
import { RequestRecorder, describeDisposable, deviceClient, masterPassphrase, requireDevice, waitForFormat, waitForStatus } from '../support/disposable-env.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[wipe] ${label}: ${JSON.stringify(value)}\n`);
}

describeDisposable('classic wipe and re-initialisation of the run’s own module', () => {
  const env = requireDevice();
  const user = env.passphrase as string;
  const recorder = new RequestRecorder();
  let personalisation: ProvisionConfig;
  /** A client without a credential, through the recorder (it sees the Authorization header of every request). */
  const bare = (): HemClient => deviceClient({ passphrase: undefined, fetch: recorder.fetch });

  // verifies: REQ-SYS-016
  it('reads the personalisation, wipes the module, and the module reports itself not initialised', async () => {
    const client = deviceClient({ fetch: recorder.fetch });
    const config = await client.system.config();
    expect(config.policy).toEqual(recorder.rawPolicy);
    personalisation = {
      user: config.user,
      email: config.email,
      hostname: config.hostname,
      origin: config.origin,
      trustedTime: config.trustedTime,
      trustedBackend: config.trustedBackend,
      allowKeysearch: config.allowKeysearch,
      policy: config.policy as ProvisionConfig['policy'],
    };
    // The storage settings only where the module reports them (mass-storage hardware; REQ-TEST-011: the build is read, not presumed).
    if (config.storageMode !== undefined && config.storageDisk0Size !== undefined) {
      personalisation.storage = { ip: config.ip, storageMode: config.storageMode as 81, storageDisk0Size: config.storageDisk0Size, dnsd: config.dnsd };
    }
    log('personalisation before the wipe', { hostname: config.hostname, trustedTime: config.trustedTime, storageMode: config.storageMode ?? null, policy: config.policy });

    const started = Date.now();
    const result = await client.system.wipe();
    log('wipe', { ...result, ms: Date.now() - started });
    const status = await waitForStatus(bare(), (s) => !s.initialised, 60_000);
    log('status after the wipe', { initialised: status.initialised, clockSet: status.clockSet, uptime: status.uptime, ms: Date.now() - started });
    expect(status.initialised).toBe(false);
  });

  // verifies: REQ-SYS-001, REQ-SYS-003
  it('parses the status of the not-initialised module and reports it unhealthy', async () => {
    const recording = new RequestRecorder();
    const client = deviceClient({ passphrase: undefined, fetch: recording.fetch });
    const status = await client.system.status();
    // The whole parsed status is the run's record of the uninitialised reply (REQ-SYS-001; docs/FW-1.3.1-DIFFERENCES.md).
    log('status before init (parsed)', status);
    log('status before init reply fields', recording.statusFields);
    expect(status.initialised).toBe(false);
    expect(status.ccMode).toBeTypeOf('number');
    expect(status.keyStorageLocked).toBe(false);
    const health = await client.system.health();
    log('health before init', { reachable: health.reachable, initialised: health.initialised, selfTestOk: health.selfTestOk, clockSet: health.clockSet, keyStorageUsable: health.keyStorageUsable, keyChainBroken: health.keyChainBroken, loggerOk: health.loggerOk, healthy: health.healthy });
    expect(health).toMatchObject({ reachable: true, initialised: false, remoteLocked: false, healthy: false });
    expect(recording.requests.every((r) => !r.authorization)).toBe(true);
  });

  /** The requests of the three operations that work with and without a token: self-test, attestation, random bytes. */
  const freshOperations = (requests: typeof recorder.requests): typeof recorder.requests =>
    requests.filter((r) => r.path === '/api/system/selftest' || r.path === '/api/system/config/attestation' || r.path.startsWith('/api/crypto/random'));

  // verifies: REQ-SYS-017, REQ-OPS-017
  it('runs self-test, attestation and random bytes on the not-initialised module without a token', async () => {
    const client = bare();
    const before = recorder.requests.length;
    const selftest = await client.system.selftest();
    const attestation = await client.system.attestation();
    const random = await client.crypto.random();
    const random64 = await deviceClient({ fetch: recorder.fetch }).crypto.random(64);
    const sent = recorder.requests.slice(before);
    log('not initialised: self-test, attestation and random', { selftestKeys: Object.keys(selftest), attestationKeys: Object.keys(attestation), random: [random.length, random64.length], requests: sent });
    expect(random).toHaveLength(32);
    expect(random64).toHaveLength(64);
    expect(freshOperations(sent)).toHaveLength(4);
    expect(freshOperations(sent).every((r) => !r.authorization)).toBe(true);
    // The client with a passphrase does not log in either: the device reports itself not initialised.
    expect(sent.some((r) => r.path === '/api/auth/token')).toBe(false);
  });

  // verifies: REQ-AUTH-021, REQ-SYS-005
  it('refuses the init challenge with 403 before a check-in and gives it after one', async () => {
    const client = bare();
    const before = await client.system.status();
    log('clock after the wipe', { clockSet: before.clockSet });
    if (before.clockSet) {
      log('init challenge before the check-in', 'not observable: the clock survived the wipe');
    } else {
      const refused = await client.auth.initChallenge().catch((e: unknown) => e);
      log('init challenge before the check-in', refused instanceof Error ? { name: refused.name, status: (refused as { status?: number }).status } : 'obtained');
      expect(refused).toBeInstanceOf(HemForbiddenError);
    }
    // D-03: before the check-in, the login challenge is 403 by the reference (OAS 643-646) and 409 on the virtual HEM; recorded, either accepted.
    const login = await deviceClient({ clockRecovery: false, checkinRelay: null }).auth.login('system:config').catch((e: unknown) => e);
    log('login challenge before the check-in (D-03)', login instanceof Error ? { name: login.name, status: (login as { status?: number }).status } : 'logged in');
    expect([403, 409]).toContain((login as { status?: number }).status);
    const checkin = await deviceClient({ passphrase: undefined }).system.checkin();
    log('check-in', checkin);
    expect(checkin.status).toBe('OK');
    // The check-in of a module that is not initialised sets its clock (REQ-SYS-005).
    const after = await client.system.status();
    log('clock after the check-in', { clockSet: after.clockSet });
    log('status after the check-in reply fields', recorder.statusFields);
    expect(after.clockSet).toBe(true);
    const challenge = await client.auth.initChallenge();
    log('init challenge after the check-in', { fields: Object.keys(challenge), genuine: challenge.genuine === undefined ? 'absent' : `${challenge.genuine.length} characters` });
    expect(challenge.eid.length).toBeGreaterThan(0);
  });

  // verifies: REQ-AUTH-022, REQ-AUTH-031, REQ-TEST-014, REQ-SYS-016
  it('provisions the module again with the saved personalisation and policy; the policy reads back the same', async () => {
    const client = deviceClient({ passphrase: undefined, fetch: recorder.fetch });
    const started = Date.now();
    const result = await client.auth.provision({ userPassphrase: user, masterPassphrase: masterPassphrase(), config: personalisation });
    log('provision', { tokenIssued: result.tokenIssued, csr: result.csr?.length ?? null, genuine: result.genuine !== undefined, rebootRequired: result.rebootRequired ?? null, ms: Date.now() - started });
    const format = await waitForFormat(client, 120_000);
    log('format', format);
    const reread = await deviceClient({ fetch: recorder.fetch }).system.config();
    log('policy read back', { readBack: reread.policy, raw: recorder.rawPolicy, before: personalisation.policy });
    expect(reread.policy).toEqual(personalisation.policy);
    expect(reread.policy).toEqual(recorder.rawPolicy);
  });

  // verifies: REQ-AUTH-022, REQ-AUTH-010
  it('logs in with the user and with the master passphrase afterwards', async () => {
    const userClient = deviceClient();
    const userSession = await userClient.auth.login('system:config');
    const masterClient = deviceClient({ passphrase: masterPassphrase() });
    const masterSession = await masterClient.auth.login('system:config');
    log('roles', { user: userSession.role, master: masterSession.role });
    expect(userSession.role).toEqual({ kind: 'user' });
    expect(masterSession.role).toEqual({ kind: 'master' });
  });

  // verifies: REQ-SYS-017, REQ-OPS-017
  it('runs self-test, attestation and random bytes on the initialised module with a token', async () => {
    const client = deviceClient({ fetch: recorder.fetch });
    const before = recorder.requests.length;
    await client.system.selftest();
    await client.system.attestation();
    expect(await client.crypto.random(16)).toHaveLength(16);
    const sent = freshOperations(recorder.requests.slice(before));
    log('initialised: self-test, attestation and random', { requests: sent });
    expect(sent.length).toBeGreaterThanOrEqual(3);
    expect(sent.some((r) => r.path === '/api/crypto/random/16')).toBe(true);
    expect(sent.every((r) => r.authorization)).toBe(true);
  });

  // verifies: REQ-AUTH-022, REQ-AUTH-021
  it('refuses a second provisioning with HemDeviceStateError', async () => {
    const again = await deviceClient({ passphrase: undefined }).auth.provision({ userPassphrase: user, masterPassphrase: masterPassphrase(), config: personalisation }).catch((e: unknown) => e);
    log('second provisioning', again instanceof Error ? { name: again.name, status: (again as { status?: number }).status, message: again.message } : 'provisioned');
    expect(again).toBeInstanceOf(HemDeviceStateError);
  });
});
