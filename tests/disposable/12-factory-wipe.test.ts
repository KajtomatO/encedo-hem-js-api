// Disposable: the factory wipe of the run's own module and its re-initialisation,
// with the calls a module that is not initialised takes in between.
// factory wipe → not initialised (the `https` member of the status recorded, not
// asserted: the playground's proxy keeps serving HTTPS, D-15) → self-test,
// attestation and random bytes without a token → the EPA bootstrap refused on
// this PPA before sending → the provisioning-certificate write answered (D-26) →
// the PPA HTTPS bootstrap through system.importTls, twice (D-28) → check-in →
// provisioning again with the personalisation and policy read before → both
// roles log in → a second provisioning is refused. The module ends as it started,
// so the files after this one run on it. Findings go to the run log (prefix
// `[factory]`).
import { expect, it } from 'vitest';
import { type HemClient, HemDeviceStateError, HemOperationFailedError, HemUnsupportedError, type ProvisionConfig, TLS_BUNDLE_KEY_LENGTH } from '../../src/index.js';
import { RequestRecorder, describeDisposable, deviceClient, masterPassphrase, personalisationOf, requireDevice, waitForFormat, waitForStatus } from '../support/disposable-env.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[factory] ${label}: ${JSON.stringify(value)}\n`);
}

const describeOutcome = (outcome: unknown): unknown =>
  outcome instanceof Error ? { name: outcome.name, status: (outcome as { status?: number }).status, message: outcome.message } : outcome;

describeDisposable('factory wipe and re-initialisation of the run’s own module', () => {
  const env = requireDevice();
  const user = env.passphrase as string;
  const recorder = new RequestRecorder();
  let personalisation: ProvisionConfig;
  let attestation: { genuine: string; crt?: Uint8Array };
  /** A client without a credential, through the recorder (it sees the Authorization header of every request). */
  const bare = (): HemClient => deviceClient({ passphrase: undefined, fetch: recorder.fetch });

  // verifies: REQ-SYS-035, REQ-API-013, REQ-TEST-004
  it('reads the personalisation, wipes the module in the factory form, and the module reports itself not initialised', async () => {
    const client = deviceClient({ fetch: recorder.fetch });
    personalisation = personalisationOf(await client.system.config());
    const started = Date.now();
    const result = await client.system.wipe({ mode: 'factory' });
    log('factory wipe', { ...result, ms: Date.now() - started });
    const status = await waitForStatus(bare(), (s) => !s.initialised, 60_000);
    // D-15: by the reference a PPA serves plain HTTP only after a factory wipe and its plain-HTTP status says https false;
    // the harness reaches the module through the proxy's HTTPS only, so the member is recorded as the module sends it.
    log('status after the factory wipe', { initialised: status.initialised, https: status.https ?? 'absent', clockSet: status.clockSet, ms: Date.now() - started, fields: recorder.statusFields });
    expect(status.initialised).toBe(false);
  });

  // verifies: REQ-SYS-017, REQ-SYS-018
  it('runs self-test, attestation and random bytes on the wiped module without a token', async () => {
    const client = bare();
    const before = recorder.requests.length;
    await client.system.selftest();
    attestation = await client.system.attestation();
    expect(await client.crypto.random(32)).toHaveLength(32);
    const sent = recorder.requests.slice(before).filter((r) => r.path !== '/api/system/status');
    log('not initialised: self-test, attestation and random', { attestation: { genuine: attestation.genuine.length, crt: attestation.crt?.length ?? null }, requests: sent });
    expect(sent).toHaveLength(3);
    expect(sent.every((r) => !r.authorization)).toBe(true);
  });

  // verifies: REQ-SYS-042
  it('refuses the EPA bootstrap on this PPA module before sending anything to the configuration write', async () => {
    const before = recorder.requests.length;
    const outcome = await bare().system.bootstrapEpa({ att: { seed: new Uint8Array(32).fill(7), epoch: 0 } }).catch((e: unknown) => e);
    const sent = recorder.requests.slice(before);
    log('EPA bootstrap on a PPA', { outcome: describeOutcome(outcome), requests: sent });
    expect(outcome).toBeInstanceOf(HemUnsupportedError);
    expect(sent.some((r) => r.method === 'POST' && r.path === '/api/system/config')).toBe(false);
  });

  // verifies: REQ-SYS-019
  it('records the provisioning-certificate write of the module that is not initialised (D-26): the certificate it holds is already stored', async () => {
    // The module's own nonce-less token and its own certificate: on a PPA that already holds a certificate the reference
    // answers 406 before reading the body (OAS 2983-2990), so nothing can be written.
    const crt = attestation.crt ?? new Uint8Array([0x30, 0]);
    const outcome = await bare().system.writeAttestationCertificate({ genuine: attestation.genuine, crt }).catch((e: unknown) => e);
    log('provisioning-certificate write, not initialised (D-26)', { crtBytes: crt.length, outcome: describeOutcome(outcome) });
    expect(outcome).toBeInstanceOf(HemOperationFailedError);
  });

  // verifies: REQ-SYS-014, REQ-SYS-017
  it('takes the PPA HTTPS bootstrap through system.importTls without a token; a second one since power-up is recorded (D-28)', async () => {
    // A bundle of the exact shapes (OAS 10432-10450); the material itself is not the device's, so a real PPA would not start
    // HTTPS with it. The playground only notes that HTTPS was bootstrapped (D-28).
    const bundle = { emp: new Uint8Array(91).fill(4), key: `${'A'.repeat(21)}Q==.${'B'.repeat(84)}BA==`, crt: new Uint8Array([0x30, 0x03, 1, 2, 3]) };
    expect(bundle.key).toHaveLength(TLS_BUNDLE_KEY_LENGTH);
    const before = recorder.requests.length;
    const first = await bare().system.importTls(bundle);
    const second = await bare().system.importTls(bundle).catch((e: unknown) => e);
    const writes = recorder.requests.slice(before).filter((r) => r.method === 'POST' && r.path === '/api/system/config');
    const status = await bare().system.status();
    log('PPA bootstrap', { first, second: describeOutcome(second), https: status.https ?? 'absent', writes });
    expect(first).toEqual({ rebootRequired: false });
    expect(writes.length).toBeGreaterThanOrEqual(1);
    expect(writes.every((r) => !r.authorization)).toBe(true);
    // D-28: the reference answers the second bootstrap since power-up with 409; either outcome is accepted and recorded.
    if (second instanceof Error) expect(second).toBeInstanceOf(HemDeviceStateError);
  });

  // verifies: REQ-AUTH-022, REQ-SYS-005, REQ-SYS-035
  it('checks in, provisions the module again with the saved personalisation and policy, and both roles log in', async () => {
    const checkin = await deviceClient({ passphrase: undefined }).system.checkin();
    log('check-in', checkin);
    expect(checkin.status).toBe('OK');
    const client = deviceClient({ passphrase: undefined, fetch: recorder.fetch });
    const started = Date.now();
    const result = await client.auth.provision({ userPassphrase: user, masterPassphrase: masterPassphrase(), config: personalisation });
    log('provision', { tokenIssued: result.tokenIssued, ms: Date.now() - started });
    log('format', await waitForFormat(client, 120_000));
    const reread = await deviceClient({ fetch: recorder.fetch }).system.config();
    expect(reread.policy).toEqual(personalisation.policy);
    const userSession = await deviceClient().auth.login('system:config');
    const masterSession = await deviceClient({ passphrase: masterPassphrase() }).auth.login('system:config');
    log('roles', { user: userSession.role, master: masterSession.role });
    expect(userSession.role).toEqual({ kind: 'user' });
    expect(masterSession.role).toEqual({ kind: 'master' });
    const status = await deviceClient({ passphrase: undefined }).system.status();
    log('status after the re-initialisation', { initialised: status.initialised, https: status.https ?? 'absent' });
  });

  // verifies: REQ-AUTH-022, REQ-AUTH-021
  it('refuses a second provisioning with HemDeviceStateError', async () => {
    const again = await deviceClient({ passphrase: undefined }).auth.provision({ userPassphrase: user, masterPassphrase: masterPassphrase(), config: personalisation }).catch((e: unknown) => e);
    log('second provisioning', describeOutcome(again));
    expect(again).toBeInstanceOf(HemDeviceStateError);
  });
});
