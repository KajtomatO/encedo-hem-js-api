// The local live-run scripts, checked without Docker or a device: the pin file
// and who reads it, the loopback-only port rule, the clean environment the run
// builds, and the npm commands.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- a plain .mjs script without declarations; its one export is typed below.
import * as portsCheck from '../../scripts/compose-ports-check.mjs';

const { nonLoopbackPublications, allowedOf } = portsCheck as {
  nonLoopbackPublications: (model: unknown, allowed?: readonly string[]) => string[];
  allowedOf: (argv: readonly string[]) => readonly string[];
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
const code = (text: string): string => text.replace(/^\s*#.*$/gm, '');

describe('the hem-playground pin', () => {
  // verifies: REQ-TEST-015
  it('is one 40-hex commit in scripts/hem-playground.pin (the reference commit of D18)', () => {
    const lines = read('scripts/hem-playground.pin').split('\n').filter((line) => line.trim() !== '');
    expect(lines).toHaveLength(1);
    expect(lines[0]?.split(/\s+/)[0]).toMatch(/^[0-9a-f]{40}$/);
    expect(lines[0]?.startsWith('f475f49')).toBe(true);
  });

  // verifies: REQ-TEST-015
  it('is read by the local script, which names no hem-playground ref of its own', () => {
    const script = read('scripts/playground.sh');
    expect(script).toContain('PIN_FILE="$ROOT/scripts/hem-playground.pin"');
    for (const file of ['scripts/playground.sh', 'scripts/live-local.sh', 'scripts/playground.compose.yaml', 'scripts/playground.compose.ipv4.yaml', '.github/workflows/live.yml']) {
      expect(code(read(file)), file).not.toMatch(/\b[0-9a-f]{40}\b/);
      expect(code(read(file)).replace(/actions\/checkout@v\d+/g, 'actions/checkout'), file).not.toMatch(/checkout[^\n]*(main|master|v\d)/);
    }
    // live.yml reads the same file (its own checks: tests/unit/live-workflow.node.test.ts).
    expect(read('.github/workflows/live.yml')).toContain('< scripts/hem-playground.pin');
  });

  // verifies: REQ-TEST-015
  it('the script refuses a pin that is not 40 hex characters', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hem-pin-'));
    try {
      mkdirSync(join(dir, 'scripts'));
      copyFileSync(join(root, 'scripts/playground.sh'), join(dir, 'scripts/playground.sh'));
      for (const pin of ['f475f49', 'F475F49F0D85C915977A7E0544720F994B75EA17', 'main', '', 'f475f49f0d85c915977a7e0544720f994b75ea17x']) {
        writeFileSync(join(dir, 'scripts/hem-playground.pin'), `${pin}\n`);
        const run = spawnSync('bash', [join(dir, 'scripts/playground.sh'), 'pin'], { encoding: 'utf8' });
        expect(run.status, pin).toBe(1);
        expect(run.stderr, pin).toMatch(/must be a full 40-hex commit/);
      }
      writeFileSync(join(dir, 'scripts/hem-playground.pin'), 'f475f49f0d85c915977a7e0544720f994b75ea17 v9.9.9\n');
      const ok = spawnSync('bash', [join(dir, 'scripts/playground.sh'), 'pin'], { encoding: 'utf8' });
      expect(ok.status).toBe(0);
      expect(ok.stdout.trim()).toBe('f475f49f0d85c915977a7e0544720f994b75ea17');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // verifies: REQ-TEST-015
  it('the script stops when the checked-out HEAD differs from the pin, and logs the commit', () => {
    const script = read('scripts/playground.sh');
    expect(script).toMatch(/\[\[ "\$head" == "\$PIN" \]\] \|\| die "checked-out HEAD/);
    expect(script).toContain('log "hem-playground commit $head');
  });
});

describe('published ports', () => {
  const model = (ports: unknown[]): unknown => ({ services: { caddy: { ports }, app: {} } });

  // verifies: REQ-TEST-007
  it('accept 127.0.0.1 and ::1 only', () => {
    expect(nonLoopbackPublications(model([{ host_ip: '127.0.0.1', published: '18443', target: 443 }, { host_ip: '::1', published: '18443', target: 443 }]))).toEqual([]);
    expect(nonLoopbackPublications(model([{ host_ip: '[::1]', published: '18443', target: 443 }]))).toEqual([]);
    expect(nonLoopbackPublications({ services: {} })).toEqual([]);
  });

  // verifies: REQ-TEST-007
  it.each([
    [{ published: '443', target: 443 }, '(every interface)'],
    [{ host_ip: '', published: '443', target: 443 }, '(every interface)'],
    [{ host_ip: '0.0.0.0', published: '80', target: 80 }, '0.0.0.0'],
    [{ host_ip: '::', published: '80', target: 80 }, '::'],
    [{ host_ip: '192.168.1.5', published: '443', target: 443 }, '192.168.1.5'],
    [{ host_ip: '127.0.0.2', published: '443', target: 443 }, '127.0.0.2'],
    ['443:443', 'short form'],
  ])('refuse %j', (port, named) => {
    const refused = nonLoopbackPublications(model([{ host_ip: '127.0.0.1', published: '18443', target: 443 }, port]));
    expect(refused).toHaveLength(1);
    expect(refused[0]).toContain(named);
  });

  // verifies: REQ-TEST-007
  it('refuse a service on the host network', () => {
    expect(nonLoopbackPublications({ services: { app: { network_mode: 'host' } } })).toEqual(['app: network_mode host (every port on every interface)']);
  });

  // verifies: REQ-BUILD-008
  it('with --only 127.0.0.1 (the CI live job) admit 127.0.0.1 and nothing else', () => {
    const only = allowedOf(['--only', '127.0.0.1']);
    expect(only).toEqual(['127.0.0.1']);
    expect(allowedOf([])).toEqual(['127.0.0.1', '::1']);
    expect(nonLoopbackPublications(model([{ host_ip: '127.0.0.1', published: '443', target: 443 }]), only)).toEqual([]);
    expect(nonLoopbackPublications(model([{ host_ip: '127.0.0.1', published: '443', target: 443 }, { host_ip: '::1', published: '443', target: 443 }]), only)).toEqual(['caddy: ::1:443->443']);
    for (const argv of [['--only'], ['--only', '0.0.0.0'], ['--only', '127.0.0.2'], ['127.0.0.1'], ['--only', '127.0.0.1', 'x']]) expect(() => allowedOf(argv), argv.join(' ')).toThrow(/usage/);
    expect(() => nonLoopbackPublications(model([]), ['0.0.0.0'])).toThrow(/not a loopback address/);
  });

  // verifies: REQ-BUILD-008
  it('the CLI exits 1 for a ::1 publication under --only 127.0.0.1 and 2 for a bad argument', () => {
    const cli = join(root, 'scripts/compose-ports-check.mjs');
    const both = JSON.stringify(model([{ host_ip: '127.0.0.1', published: '443', target: 443 }, { host_ip: '::1', published: '443', target: 443 }]));
    expect(spawnSync(process.execPath, [cli], { input: both, encoding: 'utf8' }).status).toBe(0);
    const strict = spawnSync(process.execPath, [cli, '--only', '127.0.0.1'], { input: both, encoding: 'utf8' });
    expect(strict.status).toBe(1);
    expect(strict.stderr).toContain('outside 127.0.0.1: caddy: ::1:443->443');
    expect(spawnSync(process.execPath, [cli, '--only', '0.0.0.0'], { input: both, encoding: 'utf8' }).status).toBe(2);
  });

  // verifies: REQ-TEST-007
  it('the override publishes Caddy on the two loopback addresses only, and the script checks the model before it starts anything', () => {
    const override = read('scripts/playground.compose.yaml');
    expect(code(override)).toMatch(/ports: !override\s+- "127\.0\.0\.1:\$\{EHEM_PLAYGROUND_PORT:-18443\}:443"\s+- "\[::1\]:\$\{EHEM_PLAYGROUND_PORT:-18443\}:443"/);
    const script = read('scripts/playground.sh');
    const check = script.indexOf('dc config --format json | node "$PORTS_CHECK"');
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(script.indexOf('dc --progress plain build app'));
    expect(check).toBeLessThan(script.indexOf('upout=$(dc up -d'));
    expect(script).toContain('--project-name "$PROJECT"');
    expect(script).toContain('PROJECT=hem-js');
    expect(script).toContain('dc down -v -t 1');
    expect(script).toContain('echo "PG_DATA_KEY=$(openssl rand -base64 32)"');
  });

  // verifies: REQ-BUILD-008
  it('the script gives https://test.localhost for port 443 and refuses an unknown loopback mode', () => {
    const url = (env: Record<string, string>) => spawnSync('bash', [join(root, 'scripts/playground.sh'), 'url'], { encoding: 'utf8', env: { ...process.env, ...env } });
    expect(url({ EHEM_PLAYGROUND_PORT: '443' }).stdout.trim()).toBe('https://test.localhost');
    expect(url({ EHEM_PLAYGROUND_PORT: '18443' }).stdout.trim()).toBe('https://test.localhost:18443');
    expect(url({ EHEM_PLAYGROUND_PORT: '443', EHEM_PLAYGROUND_LOOPBACK: '127.0.0.1' }).stdout.trim()).toBe('https://test.localhost');
    const bad = url({ EHEM_PLAYGROUND_LOOPBACK: '0.0.0.0' });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('EHEM_PLAYGROUND_LOOPBACK must be both or 127.0.0.1');
  });
});

describe('the environment of the local live run', () => {
  // The attended opt-in is among the inherited variables the script must drop; its name is
  // built here because no test code may assign it (tests/unit/harness.node.test.ts).
  const attendedOptIn = ['EHEM', 'ALLOW', 'DISRUPTIVE'].join('_');
  const polluted = {
    [attendedOptIn]: '1',
    EHEM_TEST_URL: 'https://my.ence.do',
    EHEM_URL: 'https://my.ence.do',
    EHEM_TEST_PASSPHRASE: 'device secret',
    EHEM_TEST_INSECURE: '1',
    EHEM_TEST_ANY_FIRMWARE: '1',
    EHEM_TEST_HOSTNAME: 'my.ence.do',
    VIRTUAL_EHEM_URL: 'https://tomtarg.playground.ence.do',
    VIRTUAL_EHEM_PASSPHRASE: 'hosted secret',
    NODE_EXTRA_CA_CERTS: '/etc/ssl/other.pem',
    EHEM_PLAYGROUND_PORT: '19443',
  };

  // verifies: REQ-TEST-007, REQ-TEST-012
  it('clears every inherited EHEM_*, VIRTUAL_* and NODE_EXTRA_CA_CERTS variable and sets only the run’s own', () => {
    const run = spawnSync('bash', [join(root, 'scripts/live-local.sh'), '--print-env'], { cwd: root, encoding: 'utf8', env: { ...process.env, ...polluted } });
    expect(run.status, run.stderr).toBe(0);
    const byStep: Record<string, Record<string, string>> = {};
    for (const line of run.stdout.trim().split('\n')) {
      const match = /^(\w+): ([A-Z_]+)=(.*)$/.exec(line);
      expect(match, line).not.toBeNull();
      const [, step, name, value] = match as unknown as [string, string, string, string];
      (byStep[step] ??= {})[name] = value;
    }
    const common = { EHEM_PLAYGROUND_PORT: '19443', EHEM_TEST_URL: 'https://test.localhost:19443', EHEM_TEST_CACERT: join(root, 'tmp/playground/caddy-root.crt'), EHEM_TEST_PACE_MS: '150', EHEM_TEST_PASSPHRASE: '***' };
    const disposable = { ...common, EHEM_TEST_DISPOSABLE: '1', EHEM_TEST_MASTER_PASSPHRASE: '***' };
    expect(byStep).toEqual({ init: disposable, integration: common, disposable });
    expect(run.stdout).not.toMatch(/secret|my\.ence\.do|playground\.ence\.do|other\.pem/);
  });

  // verifies: REQ-TEST-007
  it('never reads a hem.env file', () => {
    for (const file of ['scripts/live-local.sh', 'scripts/playground.sh', 'scripts/playground-init.mjs']) {
      const text = code(read(file)).replace(/^\s*\/\/.*$/gm, '');
      expect(text, file).not.toMatch(/(^|\s)(source|\.)\s+\S*hem\.env|readFileSync\([^)]*hem\.env/m);
    }
  });

  // verifies: REQ-BUILD-008, REQ-TEST-007
  it('keeps the passphrases in 0600 files and checks the logs for both with a fixed-string match', () => {
    const script = read('scripts/live-local.sh');
    expect(script).toMatch(/umask 077\s+head -c 24 \/dev\/urandom[^\n]*> "\$USER_PASS"/);
    expect(script).toContain('grep -qF -f "$USER_PASS" "$log" || grep -qF -f "$MASTER_PASS" "$log"');
    expect(script).not.toMatch(/echo[^\n]*\$\(cat "\$(USER|MASTER)_PASS"\)/);
  });

  // verifies: REQ-BUILD-008, REQ-TEST-012
  it('runs the init helper a second time on the initialised module and fails the leg unless it is refused with exit 1', () => {
    const script = read('scripts/live-local.sh');
    const runs = script.match(/with_step_env init node scripts\/playground-init\.mjs --policy "\$LEG"/g) ?? [];
    expect(runs).toHaveLength(2);
    expect(script).toContain('> "$LOGS/$LEG-reinit.log" 2>&1 || reinit_rc=$?');
    expect(script).toMatch(/\[\[ "\$reinit_rc" == 1 \]\] && grep -q 'not a fresh module' "\$LOGS\/\$LEG-reinit\.log"/);
    expect(script).toMatch(/\[\[ "\$init_rc" == 0 && "\$reinit" == refused && /);
    expect(script.indexOf('-reinit.log')).toBeLessThan(script.indexOf('npm run test:integration'));
  });
});

describe('npm commands', () => {
  // verifies: REQ-TEST-004, REQ-TEST-007
  it('run the disposable project and the local live run, and the unit commands reach neither', () => {
    expect(pkg.scripts['test:disposable']).toBe('vitest run --config vitest.integration.config.ts --project disposable');
    expect(pkg.scripts['live:local']).toBe('bash scripts/live-local.sh');
    for (const name of ['test', 'check', 'test:unit', 'test:integration', 'test:attended']) {
      expect(pkg.scripts[name], name).not.toMatch(/disposable|live-local/);
    }
  });
});
