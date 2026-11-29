// Disposable: the user passphrase change on the run's own module (firmware
// 1.3.1: the user-role proof covers the current key, the master-role recovery
// proof the new key alone, OAS 2247-2255). It changes the credential every
// later file uses, so it ends as it started: the run's user passphrase restored,
// through the master role if a step failed half-way. Findings go to the run log
// (prefix `[passphrase]`); no passphrase is ever written there.
import { afterAll, expect, it } from 'vitest';
import { contextOf } from '../../src/client.js';
import { HemBadRequestError, HemUnauthenticatedError } from '../../src/index.js';
import { describeDisposable, deviceClient, masterPassphrase, requireDevice } from '../support/disposable-env.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[passphrase] ${label}: ${JSON.stringify(value)}\n`);
}

const errorFacts = (error: unknown): unknown =>
  error instanceof Error ? { name: error.name, status: (error as { status?: number }).status, message: error.message } : 'resolved';

describeDisposable('user passphrase change on the run’s own module', () => {
  const env = requireDevice();
  const original = env.passphrase as string;
  // Derived from the run's generated passphrase: as secret as it, and caught by the run's leak check if it were logged.
  const next = `${original} (changed)`;

  /** Whether `passphrase` logs in as the user. */
  async function logsIn(passphrase: string): Promise<boolean> {
    try {
      const session = await deviceClient({ passphrase }).auth.login('keymgmt:list');
      return session.role?.kind === 'user';
    } catch (error) {
      if (error instanceof HemUnauthenticatedError) return false;
      throw error;
    }
  }

  afterAll(async () => {
    // The module must leave this file with the run's user passphrase, whatever failed above.
    if (await logsIn(original)) return;
    log('restore through the master role', { needed: true });
    await deviceClient({ passphrase: masterPassphrase() }).auth.changePassphrase(original);
    expect(await logsIn(original)).toBe(true);
  });

  // verifies: REQ-SYS-013, REQ-AUTH-011
  it('a user session changes the passphrase, logs in with the new one, and changes it back', async () => {
    const client = deviceClient();
    const before = await client.auth.login('system:config');
    expect(before.role).toEqual({ kind: 'user' });

    let started = Date.now();
    await client.auth.changePassphrase(next);
    log('change forward (user role, 64-byte proof)', { ms: Date.now() - started, cachedAfter: contextOf(client).tokens.has('system:config') });
    expect(contextOf(client).tokens.has('system:config')).toBe(false);

    // The same client continues with the new credential.
    const after = await client.auth.login('keymgmt:list');
    expect(after.role).toEqual({ kind: 'user' });
    await client.keys.list();
    // A new client with the new passphrase logs in; the old passphrase no longer does.
    expect(await logsIn(next)).toBe(true);
    const old = await deviceClient({ passphrase: original }).auth.login('keymgmt:list').catch((e: unknown) => e);
    log('login with the old passphrase', errorFacts(old));
    expect(old).toBeInstanceOf(HemUnauthenticatedError);

    started = Date.now();
    await client.auth.changePassphrase(original);
    log('change back (user role)', { ms: Date.now() - started });
    expect(await logsIn(original)).toBe(true);
  });

  // verifies: REQ-SYS-013
  it('a session whose current key is no longer the device’s is refused with 400 and changes nothing', async () => {
    const stale = deviceClient();
    await stale.auth.login('system:config');
    const other = deviceClient();
    await other.auth.changePassphrase(next);

    const refused = await stale.auth.changePassphrase(`${original} (third)`).catch((e: unknown) => e);
    log('change with a stale current key', errorFacts(refused));
    expect(refused).toBeInstanceOf(HemBadRequestError);
    expect((refused as HemBadRequestError).status).toBe(400);
    // D-17 (docs/FW-1.3.1-DIFFERENCES.md): the reference sends {"updated":false}, the simulator no body; either is accepted and recorded.
    const body = (refused as HemBadRequestError).body;
    log('body of the refused change', body === undefined ? 'none' : body);
    expect([undefined, JSON.stringify({ updated: false })]).toContain(body === undefined ? undefined : JSON.stringify(body));
    // The device key is still the one `other` set.
    expect(await logsIn(next)).toBe(true);

    await other.auth.changePassphrase(original);
    expect(await logsIn(original)).toBe(true);
  });

  // verifies: REQ-SYS-013
  it('a master session sets a new user passphrase (recovery) and keeps its own credential', async () => {
    const master = deviceClient({ passphrase: masterPassphrase() });
    const session = await master.auth.login('system:config');
    expect(session.role).toEqual({ kind: 'master' });

    await master.auth.changePassphrase(next);
    log('master recovery (32-byte proof)', { masterTokenKept: contextOf(master).tokens.has('system:config') });
    expect(contextOf(master).tokens.has('system:config')).toBe(true);
    expect(await logsIn(next)).toBe(true);
    expect(await logsIn(original)).toBe(false);

    // Back, still as master: the master credential was kept.
    await master.auth.changePassphrase(original);
    expect(master.auth.role).toEqual({ kind: 'master' });
    expect(await logsIn(original)).toBe(true);
  });
});
