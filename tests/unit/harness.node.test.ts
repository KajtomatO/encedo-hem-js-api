// The device-test harness, checked without a device: the separate configuration
// and commands, the gates, the environment parsing, and the label hygiene rule.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import unitConfig from '../../vitest.config.js';
import deviceConfig, { DeviceSequencer } from '../../vitest.integration.config.js';
import { HemClient } from '../../src/index.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { DEFAULT_PACE_MS, readDeviceEnv } from '../support/integration-env.js';
import { TEST_LABEL_PREFIX } from '../support/test-keys.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string>; dependencies?: unknown; devDependencies: Record<string, string> };

interface Project {
  test: { name: string; include?: string[]; environment?: string; setupFiles?: string[]; globalSetup?: string[] };
}
interface Config {
  test: { projects: Project[]; setupFiles: string[]; globalSetup?: string[]; fileParallelism?: boolean };
}

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

const unit = unitConfig as unknown as Config;
const device = deviceConfig as unknown as Config;
const deviceTestFiles = [...listFiles(join(root, 'tests/integration')), ...listFiles(join(root, 'tests/attended')), ...listFiles(join(root, 'tests/disposable'))];
const liveFiles = (dir: string): string[] => listFiles(join(root, dir)).filter((file) => file.endsWith('.ts'));
/** Source without comments, for checks that allow a comment to explain what code may not do. */
const codeOf = (file: string): string => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

describe('device tests are separate from the unit suite', () => {
  // verifies: REQ-TEST-003
  it('the default configuration includes only tests/unit, so `vitest run` never reaches tests/integration, tests/disposable or tests/attended', () => {
    for (const project of unit.test.projects) {
      expect(project.test.include, project.test.name).toEqual(['tests/unit/**/*.test.ts']);
    }
    expect(pkg.scripts['test']).not.toMatch(/integration|attended|disposable/);
    expect(pkg.scripts['check']).not.toMatch(/integration|attended|disposable/);
    expect(pkg.scripts['test:unit']).not.toMatch(/integration|attended|disposable/);
  });

  // verifies: REQ-TEST-003
  it('a separate command runs the integration project from its own configuration', () => {
    expect(pkg.scripts['test:integration']).toBe('vitest run --config vitest.integration.config.ts --project integration');
    const integration = device.test.projects.find((project) => project.test.name === 'integration');
    expect(integration?.test.include).toEqual(['tests/integration/**/*.test.ts']);
    expect(integration?.test.environment).toBe('node');
    expect(device.test.fileParallelism).toBe(false);
  });

  // verifies: REQ-TEST-003
  it('the device projects do not load the unit network guard', () => {
    expect(device.test.setupFiles).toEqual(['tests/support/integration-setup.ts']);
    expect(device.test.setupFiles).not.toContain('tests/support/setup.ts');
    for (const project of device.test.projects) expect(project.test.setupFiles ?? device.test.setupFiles).not.toContain('tests/support/setup.ts');
  });

  // verifies: REQ-TEST-003
  it('device credentials come from the environment or the git-ignored hem.env, never from a committed file', () => {
    const ignored = readFileSync(join(root, '.gitignore'), 'utf8').split('\n');
    expect(ignored).toContain('hem.env');
    expect(existsSync(join(root, 'hem.env')) ? 'present locally' : 'absent').toBeTypeOf('string'); // may exist locally; never committed
    const tracked = [...listFiles(join(root, 'tests')), join(root, 'package.json'), join(root, 'vitest.integration.config.ts')];
    for (const file of tracked) {
      expect(readFileSync(file, 'utf8'), relative(root, file)).not.toMatch(/EHEM_TEST_PASSPHRASE\s*=\s*['"]?\S/);
    }
  });

  // verifies: REQ-TEST-003
  it('needs no HTTP library: TLS trust goes through the library’s own createNodeFetch', () => {
    expect(pkg.devDependencies['undici']).toBeUndefined();
    expect(pkg.dependencies).toBeUndefined();
    expect(readFileSync(join(root, 'tests/support/device-env.ts'), 'utf8')).toContain('createNodeFetch(');
  });
});

describe('attended tests', () => {
  // verifies: REQ-TEST-004
  it('live under tests/attended, in their own project, excluded from the default, integration and disposable commands and from every workflow', () => {
    const attended = device.test.projects.find((project) => project.test.name === 'attended');
    expect(attended?.test.include).toEqual(['tests/attended/**/*.test.ts']);
    expect(pkg.scripts['test:attended']).toBe('vitest run --config vitest.integration.config.ts --project attended');
    expect(pkg.scripts['test:integration']).toBe('vitest run --config vitest.integration.config.ts --project integration');
    expect(pkg.scripts['test:disposable']).toBe('vitest run --config vitest.integration.config.ts --project disposable');
    for (const project of device.test.projects.filter((p) => p.test.name !== 'attended')) expect(project.test.include?.join(), project.test.name).not.toContain('attended');
    const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8').replace(/^\s*#.*$/gm, '');
    expect(ci).not.toMatch(/attended|integration/i);
    for (const file of listFiles(join(root, '.github/workflows'))) {
      const workflow = readFileSync(file, 'utf8').replace(/^\s*#.*$/gm, '');
      expect(workflow, relative(root, file)).not.toMatch(/test:attended|--project attended|tests\/attended/);
    }
    expect(readFileSync(join(root, 'scripts/live-local.sh'), 'utf8')).not.toMatch(/test:attended/);
  });

  // verifies: REQ-TEST-004
  it('no script, hook, workflow or test code sets the opt-in variable', () => {
    for (const [name, command] of Object.entries(pkg.scripts)) expect(command, `script ${name}`).not.toContain('EHEM_ALLOW_DISRUPTIVE');
    for (const file of [...listFiles(join(root, '.github')), ...listFiles(join(root, '.husky'))]) {
      expect(readFileSync(file, 'utf8').replace(/^\s*#.*$/gm, ''), relative(root, file)).not.toContain('EHEM_ALLOW_DISRUPTIVE');
    }
    // Code may read the variable and comments may explain it; nothing may assign it.
    const self = fileURLToPath(import.meta.url);
    const code = [join(root, 'vitest.config.ts'), join(root, 'vitest.integration.config.ts'), ...listFiles(join(root, 'tests'))].filter((file) => file !== self);
    for (const file of code) {
      const source = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(source, relative(root, file)).not.toMatch(/EHEM_ALLOW_DISRUPTIVE['"\]]*\s*[=:]\s*['"]?1/);
    }
  });
});

describe('disposable tests', () => {
  const files = liveFiles('tests/disposable');

  // verifies: REQ-TEST-004
  it('live under tests/disposable, in their own project, excluded from the default and integration commands and from ci.yml', () => {
    const disposable = device.test.projects.find((project) => project.test.name === 'disposable');
    expect(disposable?.test.include).toEqual(['tests/disposable/**/*.test.ts']);
    expect(disposable?.test.environment).toBe('node');
    const integration = device.test.projects.find((project) => project.test.name === 'integration');
    expect(integration?.test.include?.join()).not.toContain('disposable');
    const workflow = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8').replace(/^\s*#.*$/gm, '');
    expect(workflow).not.toMatch(/disposable|live-local|live:local/i);
    expect(files.length).toBeGreaterThanOrEqual(4);
  });

  // verifies: REQ-TEST-004, REQ-TEST-012
  it('every file opens with the guarded describe and uses no other', () => {
    for (const file of files) {
      const source = codeOf(file);
      const name = relative(root, file);
      expect(source, name).toMatch(/import \{[^}]*\bdescribeDisposable\b[^}]*\} from '\.\.\/support\/disposable-env\.js';/);
      const firstBlock = /^(describe\w*)(\.\w+)*\(/m.exec(source);
      expect(firstBlock?.[1], name).toBe('describeDisposable');
      expect(source, name).not.toMatch(/^(describe|describeDevice|describeAttended|it|test)\b[.(]/m);
    }
  });

  // verifies: REQ-TEST-004
  it('run in name order after every other device test file, the shutdown file last', () => {
    const names = files.map((file) => relative(join(root, 'tests/disposable'), file)).sort();
    expect(names.at(-1)).toMatch(/^\d+-shutdown\.test\.ts$/);
    expect(names.every((name) => /^\d{2}-[a-z0-9-]+\.test\.ts$/.test(name))).toBe(true);
    const spec = (path: string) => ({ moduleId: join(root, path) });
    const sorted = new DeviceSequencer().sort([spec('tests/disposable/90-shutdown.test.ts'), spec('tests/integration/device-policy.test.ts'), spec('tests/disposable/10-wipe-reinit.test.ts'), spec('tests/integration/keys.test.ts')]);
    expect(sorted.map((s) => relative(root, s.moduleId))).toEqual(['tests/integration/keys.test.ts', 'tests/integration/device-policy.test.ts', 'tests/disposable/10-wipe-reinit.test.ts', 'tests/disposable/90-shutdown.test.ts']);
    expect(readFileSync(join(root, 'vitest.integration.config.ts'), 'utf8')).toContain('sequence: { sequencer: DeviceSequencer }');
  });

  // verifies: REQ-TEST-012
  it('the init helper calls the guard before it loads the library or sends anything', () => {
    const source = readFileSync(join(root, 'scripts/playground-init.mjs'), 'utf8');
    const guard = source.indexOf('await disposableRefusal(');
    const hosted = source.indexOf('hostedRefusal(url)');
    expect(hosted).toBeGreaterThan(0);
    expect(guard).toBeGreaterThan(hosted);
    for (const later of ["await import('../dist/index.js')", '.system.version()', '.system.status()', 'createNodeFetch(']) {
      expect(source.indexOf(later), later).toBeGreaterThan(guard);
    }
    expect(source).not.toMatch(/^import [^\n]*dist\/index\.js/m);
  });
});

describe('no device-identity pins in live tests', () => {
  const files = ['tests/integration', 'tests/attended', 'tests/disposable'].flatMap(liveFiles);
  // A version number, not the name of the difference log (FW-1.3.1-DIFFERENCES) and not an IPv4 address.
  const VERSION_LITERAL = /(?<![\w.-])v?\d+\.\d+\.\d+(?![\d.])/;

  // verifies: REQ-TEST-011
  it('no live test compares with my.ence.do or with a firmware version (comments may mention them)', () => {
    expect(files.length).toBeGreaterThan(15);
    const offenders = files.filter((file) => /my\.ence\.do/.test(codeOf(file)) || VERSION_LITERAL.test(codeOf(file))).map((file) => relative(root, file));
    expect(offenders).toEqual([]);
  });

  // verifies: REQ-TEST-011
  it('the check sees a pin in code but not in a comment (negative case)', () => {
    expect(VERSION_LITERAL.test("expect(version.fwv).toContain('1.2.2');")).toBe(true);
    expect(VERSION_LITERAL.test("const ip = '192.168.7.1';")).toBe(false);
    expect(VERSION_LITERAL.test("'docs/FW-1.3.1-DIFFERENCES.md D-04'")).toBe(false);
    expect(VERSION_LITERAL.test("fwv: 'Encedo nGINE FW v1.3.1-sim'")).toBe(true);
    expect(/my\.ence\.do/.test("deviceClient({ url: 'https://my.ence.do' })")).toBe(true);
    const commented = '// the 1.2.2 record on https://my.ence.do\nconst x = 1;';
    expect(commented.replace(/(^|[^:'"`])\/\/.*$/gm, '$1')).not.toMatch(/1\.2\.2|my\.ence\.do/);
  });
});

/**
 * The library's disruptive operations (REQ-TEST-004): provisioning, wipe,
 * reboot, shutdown, firmware and dashboard install, USB mode, and the
 * key-storage reclaim start (`defragStart`, bound in STEP-M4A-240).
 */
const DISRUPTIVE_METHODS: Record<string, (client: HemClient) => unknown> = {
  provision: (c) => c.auth.provision,
  wipe: (c) => c.system.wipe,
  reboot: (c) => c.system.reboot,
  shutdown: (c) => c.system.shutdown,
  installFirmware: (c) => c.system.installFirmware,
  activateDashboard: (c) => c.system.activateDashboard,
  rebootIntoUsbMode: (c) => c.system.rebootIntoUsbMode,
};
const PLANNED_DISRUPTIVE_METHODS = ['defragStart'];
const DISRUPTIVE_CALL = new RegExp(`\\.(${[...Object.keys(DISRUPTIVE_METHODS), ...PLANNED_DISRUPTIVE_METHODS].join('|')})\\s*\\(`);

/**
 * Where such a call may appear outside tests/unit/: the attended class, the
 * disposable class, and the init helper of the local virtual HEM, which the
 * disposable-module guard protects (REQ-TEST-012, STEP-M4A-060).
 * `scripts/m3b-cycle.mjs` is the attended M3B cycle the user runs by hand
 * (every phase confirmed); it stays allowed until the user decides its fate
 * (review list of STEP-M4A-290).
 */
const DISRUPTIVE_PLACES = ['tests/attended/', 'tests/disposable/', 'scripts/playground-init.mjs', 'scripts/m3b-cycle.mjs'];

describe('disruptive calls', () => {
  // verifies: REQ-TEST-004
  it('the list of disruptive methods names real methods of the client', () => {
    const client = new HemClient({ url: 'https://my.ence.do', fetch: new FakeFetch().fetch, passphrase: 'p' });
    for (const [name, method] of Object.entries(DISRUPTIVE_METHODS)) expect(typeof method(client), name).toBe('function');
  });

  // verifies: REQ-TEST-004, REQ-API-012
  it('outside tests/unit/ appear only under tests/attended/, tests/disposable/ and in the init helper script', () => {
    const files = [...listFiles(join(root, 'tests')), ...listFiles(join(root, 'scripts'))]
      .map((file) => relative(root, file).split('\\').join('/'))
      .filter((file) => !file.startsWith('tests/unit/') && /\.(ts|mts|js|mjs|cjs)$/.test(file));
    expect(files.length).toBeGreaterThan(10);
    const offenders = files.filter((file) => !DISRUPTIVE_PLACES.some((place) => file === place || file.startsWith(place)) && DISRUPTIVE_CALL.test(readFileSync(join(root, file), 'utf8')));
    expect(offenders).toEqual([]);
  });

  // verifies: REQ-TEST-004
  it('the check sees a call in a disallowed place (negative case)', () => {
    expect(DISRUPTIVE_CALL.test('await client.auth.provision({ userPassphrase })')).toBe(true);
    expect(DISRUPTIVE_CALL.test('await hem.system.defragStart()')).toBe(true);
    expect(DISRUPTIVE_CALL.test('await hem.system.status()')).toBe(false);
    expect(DISRUPTIVE_CALL.test('const provisioned = true;')).toBe(false);
  });
});

describe('device environment', () => {
  // verifies: REQ-TEST-003
  it('is absent without EHEM_TEST_URL and parsed with defaults otherwise', () => {
    expect(readDeviceEnv({})).toBeUndefined();
    expect(readDeviceEnv({ EHEM_TEST_URL: '' })).toBeUndefined();
    expect(readDeviceEnv({ EHEM_TEST_URL: 'https://my.ence.do' })).toEqual({
      url: 'https://my.ence.do',
      passphrase: undefined,
      insecure: false,
      caCert: undefined,
      paceMs: DEFAULT_PACE_MS,
      allowDisruptive: false,
      disposable: false,
      masterPassphrase: undefined,
      anyFirmware: false,
      hostname: undefined,
    });
    expect(
      readDeviceEnv({
        EHEM_TEST_URL: 'https://192.168.7.1',
        EHEM_TEST_PASSPHRASE: 'p',
        EHEM_TEST_INSECURE: '1',
        EHEM_TEST_CACERT: 'ca.pem',
        EHEM_TEST_PACE_MS: '0',
        EHEM_ALLOW_DISRUPTIVE: '1',
        EHEM_TEST_DISPOSABLE: '1',
        EHEM_TEST_MASTER_PASSPHRASE: 'm',
        EHEM_TEST_ANY_FIRMWARE: '1',
        EHEM_TEST_HOSTNAME: 'test.localhost',
      }),
    ).toEqual({ url: 'https://192.168.7.1', passphrase: 'p', insecure: true, caCert: 'ca.pem', paceMs: 0, allowDisruptive: true, disposable: true, masterPassphrase: 'm', anyFirmware: true, hostname: 'test.localhost' });
    expect(() => readDeviceEnv({ EHEM_TEST_URL: 'https://x', EHEM_TEST_PACE_MS: 'fast' })).toThrow(/EHEM_TEST_PACE_MS/);
  });

  // verifies: REQ-TEST-012, REQ-TEST-010, REQ-TEST-011
  it('takes the opt-ins only as exactly "1", and the optional host name and master passphrase as given', () => {
    for (const value of ['', '0', 'yes', 'true', '1 ', ' 1', 'TRUE']) {
      const env = readDeviceEnv({ EHEM_TEST_URL: 'https://test.localhost', EHEM_TEST_DISPOSABLE: value, EHEM_TEST_ANY_FIRMWARE: value });
      expect(env?.disposable, JSON.stringify(value)).toBe(false);
      expect(env?.anyFirmware, JSON.stringify(value)).toBe(false);
    }
    const empty = readDeviceEnv({ EHEM_TEST_URL: 'https://test.localhost', EHEM_TEST_HOSTNAME: '', EHEM_TEST_MASTER_PASSPHRASE: '' });
    expect(empty?.hostname).toBeUndefined();
    expect(empty?.masterPassphrase).toBeUndefined();
  });
});

describe('test-key hygiene', () => {
  // verifies: REQ-TEST-006
  it('sweeps leftover EHEMTEST keys once per device project, through the global setup', () => {
    // Per project: Vitest runs a root-level global setup with no project name, and the disposable guard needs it.
    expect(device.test.globalSetup).toBeUndefined();
    for (const project of device.test.projects) expect(project.test.globalSetup, project.test.name).toEqual(['tests/support/integration-global-setup.ts']);
    const source = readFileSync(join(root, 'tests/support/integration-global-setup.ts'), 'utf8');
    expect(source).toContain('sweepTestKeys(');
    expect(source).not.toMatch(/from 'vitest'/);
  });

  // verifies: REQ-TEST-006
  it(`no device test creates a key with a literal label; every literal label under tests/integration and tests/attended starts with ${TEST_LABEL_PREFIX}`, () => {
    const offenders: string[] = [];
    for (const file of deviceTestFiles) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\blabel:\s*(['"`])([^'"`]*)\1/g)) {
        if (!(match[2] as string).startsWith(TEST_LABEL_PREFIX)) offenders.push(`${relative(root, file)}: label ${match[2]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
