// The target guards of the live harness, without a device: the hosted-module
// refusal, the firmware gate, the disposable-module guard, the order of the
// global setup (nothing reaches the network before a refusal) and the init
// helper's refusals.
import { spawnSync } from 'node:child_process';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HemUnreachableError } from '../../src/index.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { NOT_INITIALISED, type GlobalSetupContext, runGlobalSetup } from '../support/integration-global-setup.js';
import {
  type LookupAll,
  disposableRefusal,
  disposableUrlRefusal,
  firmwareIs13x,
  firmwareRefusal,
  hostedRefusal,
  isSimFirmware,
  resolvesToLoopbackOnly,
} from '../support/target-guard.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);

const loopback: LookupAll = async (host) => (host === '::1' ? [{ address: '::1', family: 6 }] : [{ address: '::1', family: 6 }, { address: '127.0.0.1', family: 4 }]);
const v4only: LookupAll = async () => [{ address: '127.0.0.1', family: 4 }];

describe('hosted-module refusal', () => {
  // verifies: REQ-TEST-008
  it.each(['https://x.playground.ence.do', 'https://X.Playground.Ence.Do/', 'https://x.playground.ence.do./', 'https://playground.ence.do', 'https://a@x.playground.ence.do/', 'https://x.playground.ence.do:8443/', 'https://tomtarg.playground.ence.do'])(
    'refuses %s',
    (url) => {
      expect(hostedRefusal(url)).toMatch(/REQ-TEST-008/);
    },
  );

  // verifies: REQ-TEST-008
  it.each(['https://test.localhost', 'https://my.ence.do', 'https://playground.ence.do.example/', 'https://evil/?h=.playground.ence.do', 'https://xplayground.ence.do', 'not a url'])('accepts %s', (url) => {
    expect(hostedRefusal(url)).toBeNull();
  });
});

describe('firmware gate rule', () => {
  // verifies: REQ-TEST-010
  it.each(['Encedo nGINE FW v1.3.0', 'Encedo nGINE FW v1.3.1', 'Encedo nGINE FW v1.3.1-sim', 'Encedo nGINE FW v1.3.2-sim', 'Encedo nGINE FW v1.3.1-DIAG-DEBUG'])('accepts %s', (fwv) => {
    expect(firmwareIs13x(fwv)).toBe(true);
    expect(firmwareRefusal(fwv)).toBeNull();
  });

  // verifies: REQ-TEST-010
  it.each(['Encedo nGINE FW v1.2.2-DIAG', 'Encedo nGINE FW v1.4.0', 'Encedo nGINE FW v1.30.0', 'Encedo nGINE FW v11.3.1', 'v1.3', 'v1.3.1.4', '', 'garbage'])('refuses %j', (fwv) => {
    expect(firmwareIs13x(fwv)).toBe(false);
    expect(firmwareRefusal(fwv)).toMatch(/1\.3\.x/);
    expect(firmwareRefusal(fwv)).toContain(JSON.stringify(fwv));
  });

  // verifies: REQ-TEST-012
  it('recognises the virtual HEM by the -sim suffix only', () => {
    expect(isSimFirmware('Encedo nGINE FW v1.3.1-sim')).toBe(true);
    expect(isSimFirmware('Encedo nGINE FW v1.3.1')).toBe(false);
    expect(isSimFirmware('Encedo nGINE FW v1.3.1-DIAG')).toBe(false);
    expect(isSimFirmware('-sim')).toBe(false);
  });
});

const ACCEPTED = [
  'https://test.localhost',
  'https://test.localhost:8443/',
  'https://127.0.0.1/',
  'http://localhost:8080',
  'https://[::1]/',
  'https://[::1]:443/',
  'https://LOCALHOST/',
  'https://Test.LocalHost/',
  'https://127.1/',
];
const REFUSED = [
  'https://localhost:x@evil/',
  'https://[::1]@evil/',
  'https://user@test.localhost/',
  'https://evil?.localhost',
  'https://evil#.localhost',
  'https://test.localhost/?x=1',
  'https://test.localhost/#x',
  'https://x.localhost.evil/',
  'https://127.0.0.1.evil/',
  'https://localhost./',
  'https://test.localhost./',
  'https://.localhost/',
  'https://a..localhost/',
  'https://[::ffff:127.0.0.1]/',
  'https://127.0.0.2/',
  'https://my.ence.do',
  'https://x.playground.ence.do',
  'localhost',
  'https://',
  '',
];

describe('disposable-module guard', () => {
  // verifies: REQ-TEST-012
  it('relies on these facts of the WHATWG URL parser', () => {
    expect(new URL('https://localhost:x@evil/').hostname).toBe('evil');
    expect(new URL('https://LOCALHOST/').hostname).toBe('localhost');
    expect(new URL('https://127.1/').hostname).toBe('127.0.0.1');
    expect(new URL('https://[::1]/').hostname).toBe('[::1]');
    expect(new URL('https://[::ffff:127.0.0.1]/').hostname).toBe('[::ffff:7f00:1]');
    expect(new URL('https://evil?.localhost').hostname).toBe('evil');
  });

  // verifies: REQ-TEST-012
  it.each(ACCEPTED)('admits %s with the opt-in and a loopback lookup', async (url) => {
    expect(disposableUrlRefusal(url, '1')).toBeNull();
    expect(await disposableRefusal(url, '1', loopback)).toBeNull();
    expect(await disposableRefusal(url, '1', v4only)).toBeNull();
  });

  // verifies: REQ-TEST-012
  it.each(REFUSED)('refuses %j even with the opt-in and a loopback lookup', async (url) => {
    expect(disposableUrlRefusal(url, '1')).toMatch(/REQ-TEST-012/);
    expect(await disposableRefusal(url, '1', loopback)).toMatch(/REQ-TEST-012/);
  });

  // verifies: REQ-TEST-012
  it.each(ACCEPTED)('refuses %s without exactly "1" as the opt-in, and when one address is not loopback', async (url) => {
    for (const optIn of [undefined, '', '0', 'yes', 'true', '1 ', ' 1']) {
      expect(await disposableRefusal(url, optIn, loopback), JSON.stringify(optIn)).toMatch(/EHEM_TEST_DISPOSABLE/);
    }
    const mixed: LookupAll = async () => [{ address: '127.0.0.1', family: 4 }, { address: '192.0.2.10', family: 4 }];
    expect(await disposableRefusal(url, '1', mixed)).toMatch(/non-loopback address \(192\.0\.2\.10\)/);
  });

  // verifies: REQ-TEST-012
  it('accepts 127.0.0.0/8 and ::1 as resolved addresses and refuses everything else', async () => {
    const answer = (address: string, family: number): LookupAll => async () => [{ address, family }];
    expect(await resolvesToLoopbackOnly('test.localhost', answer('127.0.0.1', 4))).toBeNull();
    expect(await resolvesToLoopbackOnly('test.localhost', answer('127.255.0.9', 4))).toBeNull();
    expect(await resolvesToLoopbackOnly('test.localhost', answer('::1', 6))).toBeNull();
    for (const [address, family] of [['128.0.0.1', 4], ['10.0.0.1', 4], ['::ffff:127.0.0.1', 6], ['fe80::1', 6], ['::2', 6]] as const) {
      expect(await resolvesToLoopbackOnly('test.localhost', answer(address, family)), address).toMatch(/non-loopback/);
    }
    expect(await resolvesToLoopbackOnly('test.localhost', async () => [])).toMatch(/no address/);
    expect(
      await resolvesToLoopbackOnly('test.localhost', async () => {
        throw new Error('ENOTFOUND');
      }),
    ).toMatch(/does not resolve/);
    // An IPv6 literal is looked up without its brackets.
    const seen: string[] = [];
    await resolvesToLoopbackOnly('[::1]', async (host) => {
      seen.push(host);
      return [{ address: '::1', family: 6 }];
    });
    expect(seen).toEqual(['::1']);
  });
});

/** Spies on every network entry point of Node and on fetch; `calls` lists what was used. */
function networkSpies(): { calls: string[]; restore: () => void } {
  const calls: string[] = [];
  const restorers: (() => void)[] = [];
  const patch = (target: Record<string, unknown>, key: string, label: string): void => {
    const original = target[key];
    target[key] = (...args: unknown[]) => {
      calls.push(label);
      return (original as (...a: unknown[]) => unknown)(...args);
    };
    restorers.push(() => {
      target[key] = original;
    });
  };
  for (const name of ['http', 'https']) {
    const mod = require(`node:${name}`) as Record<string, unknown>;
    patch(mod, 'request', `node:${name}.request`);
    patch(mod, 'get', `node:${name}.get`);
  }
  patch(require('node:dns') as Record<string, unknown>, 'lookup', 'node:dns.lookup');
  patch(require('node:dns/promises') as Record<string, unknown>, 'lookup', 'node:dns/promises.lookup');
  patch(globalThis as unknown as Record<string, unknown>, 'fetch', 'fetch');
  syncBuiltinESMExports();
  return {
    calls,
    restore: () => {
      for (const undo of restorers.reverse()) undo();
      syncBuiltinESMExports();
    },
  };
}

const VERSION_131_SIM = { hwv: 'PPA rev 2.2', fwv: 'Encedo nGINE FW v1.3.1-sim', fwk: 'AQI=', fws: 'AwQ=' };
const VERSION_122 = { hwv: 'PPA rev 2.2', fwv: 'Encedo nGINE FW v1.2.2-DIAG', fwk: 'AQI=', fws: 'AwQ=' };

describe('global setup of the device projects', () => {
  let spies: ReturnType<typeof networkSpies>;
  let lines: string[];
  let provided: Record<string, string>;
  const context = (env: Record<string, string | undefined>, project: string, extra: Partial<GlobalSetupContext> = {}): GlobalSetupContext => ({
    env,
    project,
    stderr: (line) => lines.push(line),
    provide: (key, value) => {
      provided[key] = value;
    },
    ...extra,
  });

  beforeEach(() => {
    spies = networkSpies();
    lines = [];
    provided = {};
  });
  afterEach(() => spies.restore());

  // verifies: REQ-TEST-003
  it('does nothing without EHEM_TEST_URL', async () => {
    await runGlobalSetup(context({}, 'integration'));
    expect(spies.calls).toEqual([]);
    expect(lines).toEqual([]);
    expect(provided).toEqual({ ehemFirmware: '', ehemDisposableRefusal: '', ehemProtectedKeys: '' });
  });

  // verifies: REQ-TEST-008
  it.each(['integration', 'attended', 'disposable'])('in the %s project fails on a hosted module before any network use, whatever else is set', async (project) => {
    const env = { EHEM_TEST_URL: 'https://x.playground.ence.do', EHEM_TEST_DISPOSABLE: '1', EHEM_TEST_ANY_FIRMWARE: '1', EHEM_TEST_PASSPHRASE: 'p' };
    await expect(runGlobalSetup(context(env, project))).rejects.toThrow(/x\.playground\.ence\.do is a hosted playground module.*REQ-TEST-008/);
    expect(spies.calls).toEqual([]);
  });

  // verifies: REQ-TEST-012
  it('in the disposable project ends with the reason, without any request, when the opt-in is missing', async () => {
    await runGlobalSetup(context({ EHEM_TEST_URL: 'https://test.localhost', EHEM_TEST_PASSPHRASE: 'p' }, 'disposable'));
    expect(spies.calls).toEqual([]);
    expect(provided['ehemDisposableRefusal']).toMatch(/EHEM_TEST_DISPOSABLE/);
    expect(lines.join('\n')).toMatch(/every disposable test is skipped/);
  });

  // verifies: REQ-TEST-012
  it('in the disposable project ends with the reason, without any request, when the host resolves elsewhere', async () => {
    const elsewhere: LookupAll = async () => [{ address: '203.0.113.7', family: 4 }];
    await runGlobalSetup(context({ EHEM_TEST_URL: 'https://test.localhost', EHEM_TEST_DISPOSABLE: '1' }, 'disposable', { lookup: elsewhere }));
    expect(spies.calls).toEqual([]);
    expect(provided['ehemDisposableRefusal']).toMatch(/non-loopback address/);
  });

  // verifies: REQ-TEST-012
  it('in the disposable project refuses a loopback target that is not a virtual HEM after one version read', async () => {
    const fake = new FakeFetch().always('GET', '/api/system/version', { body: { ...VERSION_131_SIM, fwv: 'Encedo nGINE FW v1.3.1' } });
    await runGlobalSetup(context({ EHEM_TEST_URL: 'https://test.localhost', EHEM_TEST_DISPOSABLE: '1' }, 'disposable', { lookup: loopback, fetch: fake.fetch }));
    expect(fake.requests.map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/system/version']);
    expect(provided['ehemDisposableRefusal']).toMatch(/not a virtual HEM \(-sim\)/);
  });

  // verifies: REQ-TEST-012, REQ-TEST-010
  it('in the disposable project admits the run’s own virtual HEM: one version read, the firmware passed on', async () => {
    const fake = new FakeFetch().always('GET', '/api/system/version', { body: VERSION_131_SIM });
    await runGlobalSetup(context({ EHEM_TEST_URL: 'https://test.localhost:18443', EHEM_TEST_DISPOSABLE: '1' }, 'disposable', { lookup: loopback, fetch: fake.fetch }));
    expect(fake.requests).toHaveLength(1);
    expect(provided).toMatchObject({ ehemFirmware: VERSION_131_SIM.fwv, ehemDisposableRefusal: '' });
  });

  // verifies: REQ-TEST-010
  it('fails on firmware 1.2.2 after exactly one request, a version read without Authorization', async () => {
    const fake = new FakeFetch().always('GET', '/api/system/version', { body: VERSION_122 });
    await expect(runGlobalSetup(context({ EHEM_TEST_URL: 'https://my.ence.do', EHEM_TEST_PASSPHRASE: 'p' }, 'integration', { fetch: fake.fetch }))).rejects.toThrow(
      /firmware gate \(REQ-TEST-010\): the target reports fwv "Encedo nGINE FW v1\.2\.2-DIAG"; the live suites need firmware 1\.3\.x/,
    );
    expect(fake.requests.map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/system/version']);
    expect(fake.requests[0]?.headers['authorization']).toBeUndefined();
    expect(lines.join('\n')).toContain('[gate] target fwv "Encedo nGINE FW v1.2.2-DIAG"');
  });

  // verifies: REQ-TEST-010
  it('with EHEM_TEST_ANY_FIRMWARE=1 sends no version request and says that the gate is off', async () => {
    const fake = new FakeFetch();
    await runGlobalSetup(context({ EHEM_TEST_URL: 'https://my.ence.do', EHEM_TEST_ANY_FIRMWARE: '1' }, 'integration', { fetch: fake.fetch }));
    expect(fake.requests).toHaveLength(0);
    expect(lines.join('\n')).toMatch(/EHEM_TEST_ANY_FIRMWARE=1: the firmware gate is off/);
    // Anything but exactly "1" keeps the gate on.
    const strict = new FakeFetch().always('GET', '/api/system/version', { body: VERSION_122 });
    await expect(runGlobalSetup(context({ EHEM_TEST_URL: 'https://my.ence.do', EHEM_TEST_ANY_FIRMWARE: 'true' }, 'integration', { fetch: strict.fetch }))).rejects.toThrow(/firmware gate/);
  });

  // verifies: REQ-TEST-010
  it('fails with the transport error when the target cannot be reached', async () => {
    const fake = new FakeFetch().always('GET', '/api/system/version', new TypeError('fetch failed'));
    await expect(runGlobalSetup(context({ EHEM_TEST_URL: 'https://test.localhost', EHEM_TEST_PASSPHRASE: 'p' }, 'integration', { fetch: fake.fetch }))).rejects.toBeInstanceOf(HemUnreachableError);
    expect(fake.requests).toHaveLength(1);
  });

  // verifies: REQ-TEST-006, REQ-TEST-010
  it('after the gate, a module nobody initialised fails the sweep with the init-helper hint', async () => {
    const fake = new FakeFetch()
      .always('GET', '/api/system/version', { body: VERSION_131_SIM })
      .always('GET', '/api/system/status', { body: { inited: false, ctx: 0, uptime: 3, temp: 30, fls_state: 0, cc_mode: 0 } });
    await expect(runGlobalSetup(context({ EHEM_TEST_URL: 'https://test.localhost', EHEM_TEST_PASSPHRASE: 'p' }, 'integration', { fetch: fake.fetch }))).rejects.toThrow(NOT_INITIALISED);
    expect(NOT_INITIALISED).toContain('scripts/playground-init.mjs');
    expect(fake.requests.map((r) => r.path)).toEqual(['/api/system/version', '/api/system/status']);
  });
});

/** Run the init helper with a network spy preloaded and only the given environment. */
function runInitHelper(env: Record<string, string>): { status: number | null; stdout: string; stderr: string } {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(EHEM_|VIRTUAL_|NODE_EXTRA_CA_CERTS$)/.test(name)));
  const run = spawnSync(process.execPath, ['--import', join(root, 'tests/fixtures/network-spy/preload.mjs'), join(root, 'scripts/playground-init.mjs'), '--policy', 'none'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...clean, ...env },
    timeout: 30_000,
  });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

describe('init helper refusals', () => {
  const passphrases = { EHEM_TEST_PASSPHRASE: 'p', EHEM_TEST_MASTER_PASSPHRASE: 'm' };

  // verifies: REQ-TEST-008
  it('refuses a hosted module before any network use (exit 2), opt-in or not', () => {
    for (const optIn of [{}, { EHEM_TEST_DISPOSABLE: '1' }]) {
      const run = runInitHelper({ EHEM_TEST_URL: 'https://x.playground.ence.do', ...optIn, ...passphrases });
      expect(run.status, run.stderr).toBe(2);
      expect(run.stderr).toMatch(/REQ-TEST-008/);
      expect(run.stderr).not.toContain('NETWORK-SPY');
    }
  });

  // verifies: REQ-TEST-012
  it.each([
    ['no opt-in', { EHEM_TEST_URL: 'https://test.localhost' }, /EHEM_TEST_DISPOSABLE/],
    ['a non-loopback host', { EHEM_TEST_URL: 'https://my.ence.do', EHEM_TEST_DISPOSABLE: '1' }, /not a loopback host/],
    ['userinfo', { EHEM_TEST_URL: 'https://localhost:x@evil/', EHEM_TEST_DISPOSABLE: '1' }, /userinfo/],
    ['no URL', { EHEM_TEST_DISPOSABLE: '1' }, /EHEM_TEST_URL is not set/],
  ])('refuses %s before any network use (exit 2)', (_, env, reason) => {
    const run = runInitHelper({ ...env, ...passphrases });
    expect(run.status, run.stderr).toBe(2);
    expect(run.stderr).toMatch(reason);
    expect(run.stderr).not.toContain('NETWORK-SPY');
    expect(`${run.stdout}${run.stderr}`).not.toMatch(/\bp\b.*\bm\b/);
  });

  // verifies: REQ-TEST-012
  it('the spy itself sees a request (control: an admitted loopback target reaches the DNS lookup)', () => {
    const run = runInitHelper({ EHEM_TEST_URL: 'https://test.localhost', EHEM_TEST_DISPOSABLE: '1', ...passphrases });
    expect(run.stderr).toContain('NETWORK-SPY node:dns/promises.lookup');
    expect(run.status).toBe(2);
  });
});
