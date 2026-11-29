// The firmware compatibility check is explicit: no other call of the library
// sends `GET /api/system/version` as a side effect (REQ-SYS-033). Checked on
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
  it('is the only caller of the version binding: the path, its operation description and version() appear nowhere else', () => {
    const path = files.filter((f) => f.text.includes('/api/system/version')).map((f) => f.file);
    expect(path).toEqual(['src/api/system.ts']);
    const system = files.find((f) => f.file === 'src/api/system.ts')?.text ?? '';
    // SYSTEM_VERSION: its definition, the operations list and the version() binding — nothing else.
    expect(system.match(/\bSYSTEM_VERSION\b/g)).toHaveLength(3);
    const elsewhere = files.filter((f) => f.file !== 'src/api/system.ts' && /\bSYSTEM_VERSION\b/.test(f.text) && !f.file.endsWith('operations.ts')).map((f) => f.file);
    expect(elsewhere).toEqual([]);
    // Inside the library, `.version(` is called twice: by checkFirmwareSupport, and by recoverTls, which
    // reads the hardware build (`hwv`) to refuse an EPA before any relay request (REQ-SYS-032). Neither
    // runs the compatibility check of the other, and no other call reads the version.
    const calls = files.flatMap((f) => [...f.text.matchAll(/\.version\(/g)].map(() => f.file));
    expect(calls).toEqual(['src/api/system.ts', 'src/api/system.ts']);
    expect(system).toMatch(/async checkFirmwareSupport\([^)]*\)[^{]*\{[^}]*this\.version\(options\)/);
    const recoverTls = system.slice(system.indexOf('async recoverTls('), system.indexOf('async selftest('));
    expect(recoverTls).toContain('this.version(options)');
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
