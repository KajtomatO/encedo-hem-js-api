// The six destructive actions are reachable only through dedicated calls
// (REQ-API-012): each is its own named method, the general configuration
// write cannot send wipeout, and no other method's input carries an option
// that would turn it into one of these actions. Where tests and scripts may
// call them (tests/attended/, tests/disposable/, the init helper) is checked
// in tests/unit/harness.node.test.ts (REQ-TEST-004).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HemClient, HemValidationError } from '../../src/index.js';
import { loggedInClient, loginDevice, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

/** A reclaim report (the example of OAS 3987-3998). */
const REPORT = { used: 114848, keys: 243, deleted: 46, deleted_size: 12352, invalid: 0, duplicates: 0, reclaimable: true, reclaimable_size: 12352, broken: 0, broken_size: 0, reserved: 'idle' };

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const dist = join(root, 'dist');

function declarationFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? declarationFiles(path) : path.endsWith('.d.ts') ? [path] : [];
  });
}

/** Exported interfaces of the declarations: name → member names. */
function exportedInterfaces(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const file of declarationFiles(dist)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/export interface (\w+)[^{]*\{([\s\S]*?)\n\}/g)) {
      const members = [...(match[2] as string).matchAll(/^\s+(?:readonly )?(\w+)\??[:(]/gm)].map((m) => m[1] as string);
      out.set(match[1] as string, members);
    }
  }
  return out;
}

/** The six actions and the one method each is reachable through (REQ-API-012). */
const DEDICATED: Record<string, (client: HemClient) => unknown> = {
  wipe: (c) => c.system.wipe,
  provisioning: (c) => c.auth.provision,
  'attestation-certificate write': (c) => c.system.writeAttestationCertificate,
  'firmware install': (c) => c.system.installFirmware,
  shutdown: (c) => c.system.shutdown,
  'key-storage reclaim': (c) => c.system.defragStart,
};

describe('destructive actions', () => {
  const client = new HemClient({ url: 'https://my.ence.do', fetch: new FakeFetch().fetch, passphrase: 'p' });

  // verifies: REQ-API-012
  it.each(Object.entries(DEDICATED))('%s is its own named method', (_, method) => {
    expect(typeof method(client)).toBe('function');
  });

  // verifies: REQ-API-012
  it('the reclaim check and the reclaim start are separate methods; the check takes only call options', async () => {
    expect(typeof client.system.defragCheck).toBe('function');
    expect(client.system.defragCheck).not.toBe(client.system.defragStart);
    expect(client.system.defragCheck.length).toBeLessThanOrEqual(1);
    // Whatever it is given, the check logs in, sends the check and nothing else.
    const fake = loginDevice().on('GET', '/api/system/defrag/check', { body: REPORT });
    await loggedInClient(fake).system.defragCheck({ start: true, restart: true } as never);
    expect(operationRequests(fake).map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/system/defrag/check']);
  });

  // verifies: REQ-API-012
  it('the general configuration write refuses wipeout and every other non-setting field without sending', async () => {
    const fake = new FakeFetch();
    const c = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, passphrase: 'p' });
    for (const field of ['wipeout', 'userkey', 'tls', 'gen_csr']) {
      const error = await c.system.updateConfig({ [field]: true } as never).catch((e: unknown) => e);
      expect(error, field).toBeInstanceOf(HemValidationError);
      expect((error as HemValidationError).parameter).toBe(field);
    }
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-API-012
  it('no input type of any public method carries an option named for one of these actions', () => {
    expect(existsSync(dist), 'run `npm run build` first').toBe(true);
    const interfaces = exportedInterfaces();
    expect(interfaces.size).toBeGreaterThan(30);
    const forbidden = /wipe|provision|install|shutdown|reboot|attest|defrag|reclaim/i;
    // Inputs are every exported interface except the namespaces (`*Api`: the
    // dedicated methods live there) and the results (`*Result`, which report
    // `rebootRequired`; `*Report` and `*Status`, the reclaim report's
    // `reclaimable` and the status's `defrag` fault string).
    // The input of the dedicated certificate write names its own fields
    // (genuine, crt); nothing else may name an action.
    const inputs = [...interfaces].filter(([name]) => !name.endsWith('Api') && !name.endsWith('Result') && !name.endsWith('Report') && !name.endsWith('Status'));
    expect(inputs.length).toBeGreaterThan(20);
    const offenders = inputs.flatMap(([name, members]) => members.filter((m) => forbidden.test(m)).map((m) => `${name}.${m}`));
    expect(offenders, offenders.join(', ')).toEqual([]);
  });
});
