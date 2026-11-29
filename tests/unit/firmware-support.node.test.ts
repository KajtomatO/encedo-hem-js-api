// The firmware compatibility check is explicit: no other call of the library
// runs it (REQ-SYS-033). Checked on
// the library source text (comments stripped), plus one behavioural sweep of
// the client's own start-up and login.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loggedInClient, loginDevice } from '../support/device.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? sources(path) : path.endsWith('.ts') ? [path] : [];
  });
}

/** Source text without comments, so documentation that names the call does not count. */
const code = (path: string): string => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const files = sources(join(root, 'src')).map((path) => ({ file: relative(root, path), text: code(path) }));

describe('the firmware compatibility check', () => {
  // verifies: REQ-SYS-033
  it('is run by checkFirmwareSupport only: the path and the operation description appear nowhere else, and the parsing and the range check have one caller', () => {
    const path = files.filter((f) => f.text.includes('/api/system/version')).map((f) => f.file);
    expect(path).toEqual(['src/api/system.ts']);
    const system = files.find((f) => f.file === 'src/api/system.ts')?.text ?? '';
    // SYSTEM_VERSION: its definition, the operations list and the version() binding — nothing else.
    expect(system.match(/\bSYSTEM_VERSION\b/g)).toHaveLength(3);
    const elsewhere = files.filter((f) => f.file !== 'src/api/system.ts' && /\bSYSTEM_VERSION\b/.test(f.text) && !f.file.endsWith('operations.ts')).map((f) => f.file);
    expect(elsewhere).toEqual([]);
    // The check itself (parse fwv, compare with 1.3.0) is called from checkFirmwareSupport alone.
    const check = system.slice(system.indexOf('async checkFirmwareSupport('));
    for (const helper of ['parseFirmwareVersion', 'supportedFirmware']) {
      const uses = files.flatMap((f) => [...f.text.matchAll(new RegExp(`\\b${helper}\\(`, 'g'))].map(() => f.file));
      // The definition and one call.
      expect(uses, helper).toEqual(['src/api/system.ts', 'src/api/system.ts']);
      expect(check, helper).toContain(`${helper}(`);
    }
    expect(system).toMatch(/async checkFirmwareSupport\([^)]*\)[^{]*\{[^}]*this\.version\(options\)/);
  });

  // The version read inside recoverTls (REQ-SYS-032: the EPA refusal by `hwv`) is the one other reader of
  // `GET /api/system/version`. It conflicts with the wording of REQ-SYS-033 criterion 2, which stays unticked
  // until the user decides (STEP-M4A-290 review list); this test keeps the reader set exact meanwhile.
  // verifies: REQ-SYS-032
  it('has exactly one other version reader inside the library: recoverTls, for the hardware build', () => {
    const system = files.find((f) => f.file === 'src/api/system.ts')?.text ?? '';
    const calls = files.flatMap((f) => [...f.text.matchAll(/\.version\(/g)].map(() => f.file));
    expect(calls).toEqual(['src/api/system.ts', 'src/api/system.ts']);
    const recoverTls = system.slice(system.indexOf('async recoverTls('), system.indexOf('async selftest('));
    expect(recoverTls).toContain('this.version(options)');
    expect(recoverTls).not.toMatch(/parseFirmwareVersion|supportedFirmware/);
  });

  // verifies: REQ-SYS-033
  it('is not run by client construction, login, status, health or check-in', async () => {
    const fake = loginDevice()
      .always('GET', '/api/system/status', { body: { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0, time: 1 } })
      .always('GET', '/api/system/checkin', { body: { check: 'c' } })
      .always('POST', '/api/system/checkin', { body: { status: 'OK' } });
    const client = loggedInClient(fake, { checkinRelay: { exchange: () => Promise.resolve('r') } });
    await client.auth.login('system:config');
    await client.system.status();
    await client.system.health();
    await client.system.checkin();
    expect(fake.requests.some((r) => r.path === '/api/system/version')).toBe(false);
  });
});
