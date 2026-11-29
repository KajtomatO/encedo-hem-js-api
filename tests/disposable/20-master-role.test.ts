// Disposable: the master role on the run's own module (only a module the run
// provisioned has a master passphrase the harness knows). Findings go to the run
// log (prefix `[master]`).
import { expect, it } from 'vitest';
import { HemForbiddenError } from '../../src/index.js';
import { describeDisposable, deviceClient, masterPassphrase } from '../support/disposable-env.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[master] ${label}: ${JSON.stringify(value)}\n`);
}

describeDisposable('the master role on the run’s own module', () => {
  // verifies: REQ-AUTH-010
  it('a master login reports the master role, reads the configuration and is refused a key list', async () => {
    const master = deviceClient({ passphrase: masterPassphrase() });
    const session = await master.auth.login('system:config');
    log('master login', { role: session.role, scope: session.scope });
    expect(session.role).toEqual({ kind: 'master' });
    expect(master.auth.role).toEqual({ kind: 'master' });

    const config = await master.system.config();
    log('configuration read as master', { hostname: config.hostname.length > 0 });
    expect(config.eid).toHaveLength(32);

    const refused = await master.keys.list().catch((e: unknown) => e);
    log('key list as master', refused instanceof Error ? { name: refused.name, status: (refused as { status?: number }).status, operation: (refused as { operation?: string }).operation } : 'listed');
    expect(refused).toBeInstanceOf(HemForbiddenError);
  });
});
