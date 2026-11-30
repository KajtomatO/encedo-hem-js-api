// The CI live job (.github/workflows/live.yml), checked without GitHub, Docker or
// a device: read structurally by the same YAML reader its local replay uses
// (scripts/workflow-yaml.mjs, cross-checked against PyYAML in the STEP-M4A-280
// evidence) and as text for what its scripts do. ci.yml stays unit-only
// (tests/unit/ci.node.test.ts).
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain .mjs scripts without declarations; their exports are typed below.
import * as yamlReader from '../../scripts/workflow-yaml.mjs';
// @ts-expect-error -- as above.
import * as replay from '../../scripts/live-replay.mjs';
import { disposableUrlRefusal, hostedRefusal } from '../support/target-guard.js';

const parseWorkflowYaml = (yamlReader as { parseWorkflowYaml: (text: string) => unknown }).parseWorkflowYaml;
interface Context {
  readonly [name: string]: unknown;
}
const { evaluate, interpolate, stepRuns, readCommandFile } = replay as {
  evaluate: (text: string, context: Context) => unknown;
  interpolate: (text: string, context: Context) => string;
  stepRuns: (condition: unknown, context: Context) => boolean;
  readCommandFile: (text: string) => Record<string, string>;
};

interface Step {
  readonly name?: string;
  readonly id?: string;
  readonly if?: string;
  readonly uses?: string;
  readonly run?: string;
  readonly env?: Record<string, string>;
  readonly with?: Record<string, unknown>;
}
interface Job {
  readonly 'runs-on': string;
  readonly 'timeout-minutes': number;
  readonly strategy: { 'fail-fast': boolean; matrix: Record<string, unknown> };
  readonly defaults: { run: { shell: string } };
  readonly env: Record<string, string>;
  readonly steps: readonly Step[];
  readonly permissions?: unknown;
}
interface Workflow {
  readonly name: string;
  readonly on: Record<string, unknown>;
  readonly permissions: Record<string, string>;
  readonly concurrency: { group: string; 'cancel-in-progress': boolean };
  readonly env?: unknown;
  readonly jobs: Record<string, Job>;
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const text = read('.github/workflows/live.yml');
const workflow = parseWorkflowYaml(text) as Workflow;
const job = workflow.jobs['live'] as Job;
const steps = job.steps;
// The workflow without its comments (YAML's rule outside block scalars; the shell's inside them).
const code = text.replace(/(^|\s)#.*$/gm, '$1');
const stepById = (id: string): Step => {
  const step = steps.find((s) => s.id === id);
  if (step === undefined) throw new Error(`no step ${id}`);
  return step;
};
const indexOf = (id: string): number => steps.findIndex((s) => s.id === id);
const uploadIndex = steps.findIndex((s) => s.uses?.startsWith('actions/upload-artifact@') === true);
const upload = steps[uploadIndex] as Step;
const teardown = steps[steps.length - 1] as Step;

describe('live.yml: when it runs and with what rights', () => {
  // verifies: REQ-BUILD-008, REQ-BUILD-005
  it('runs on workflow_dispatch and on pushes of v* tags only, never on branch pushes or pull requests', () => {
    expect(workflow.on).toEqual({ push: { tags: ['v*'] }, workflow_dispatch: null });
    expect(code).not.toMatch(/pull_request|schedule:|branches:|workflow_run/);
  });

  // verifies: REQ-BUILD-008
  it('has contents: read only, a concurrency group, one Linux job with the policy matrix and fail-fast off', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(job.permissions).toBeUndefined();
    expect(workflow.concurrency.group).toMatch(/^live-\$\{\{ github\.ref \}\}$/);
    expect(Object.keys(workflow.jobs)).toEqual(['live']);
    expect(job['runs-on']).toBe('ubuntu-24.04');
    expect(job['timeout-minutes']).toBeGreaterThan(0);
    expect(job.strategy).toEqual({ 'fail-fast': false, matrix: { policy: ['none', 'all'] } });
    expect(job.defaults).toEqual({ run: { shell: 'bash' } });
  });

  // verifies: REQ-BUILD-008, REQ-TEST-003
  it('uses no repository secret, no device credential and no hosted or physical target', () => {
    expect(code).not.toMatch(/secrets\./);
    expect(code).not.toMatch(/playground\.ence\.do|my\.ence\.do|hem\.env|VIRTUAL_/);
    expect(code).not.toMatch(/EHEM_TEST_INSECURE|EHEM_TEST_ANY_FIRMWARE|NODE_EXTRA_CA_CERTS/);
    expect(code).not.toMatch(/test:attended|tests\/attended/);
    for (const step of steps.filter((s) => s.uses?.startsWith('actions/checkout@') === true)) expect(step.with?.['persist-credentials'], step.name ?? step.uses).toBe(false);
  });

  // verifies: REQ-TEST-003, REQ-TEST-012
  it('sets a loopback EHEM_TEST_URL for its own module, which the hosted refusal and the disposable host rule admit', () => {
    const url = job.env['EHEM_TEST_URL'] as string;
    expect(url).toBe('https://test.localhost');
    expect(hostedRefusal(url)).toBeNull();
    expect(disposableUrlRefusal(url, '1')).toBeNull();
    expect(code.match(/EHEM_TEST_URL:/g)).toHaveLength(1);
    expect(job.env['EHEM_TEST_CACERT']).toBe('${{ github.workspace }}/tmp/playground/caddy-root.crt');
    // The module step checks that the scripts' URL for the job's port is the same one.
    expect(stepById('module').run).toContain('test "$(scripts/playground.sh url)" = "$EHEM_TEST_URL"');
    for (const other of ['ci.yml', 'release.yml']) expect(read(`.github/workflows/${other}`), other).not.toMatch(/EHEM_|live\.yml|test:integration|test:disposable/);
  });
});

describe('live.yml: the module', () => {
  // verifies: REQ-TEST-015, REQ-BUILD-008
  it('checks hem-playground out at the commit read from scripts/hem-playground.pin and names no ref of its own', () => {
    const pin = stepById('pin');
    expect(pin.run).toContain('read -r commit tag < scripts/hem-playground.pin');
    expect(pin.run).toContain('=~ ^[0-9a-f]{40}$ ]]');
    expect(pin.run).toContain('echo "commit=$commit" >> "$GITHUB_OUTPUT"');
    const checkout = steps.find((s) => s.with?.['repository'] === 'encedo/hem-playground') as Step;
    expect(checkout.uses).toMatch(/^actions\/checkout@v\d+$/);
    expect(checkout.with).toEqual({ repository: 'encedo/hem-playground', ref: '${{ steps.pin.outputs.commit }}', path: 'tmp/hem-playground', 'persist-credentials': false });
    expect(steps.indexOf(checkout)).toBe(indexOf('pin') + 1);
    // No commit, branch or tag of hem-playground in the file itself.
    expect(code).not.toMatch(/\b[0-9a-f]{40}\b/);
    expect(code).not.toMatch(/ref: (?!\$\{\{ steps\.pin\.outputs\.commit \}\})/);
    // The module step's scripts/playground.sh checks the HEAD against the same pin (tests/unit/live-scripts.node.test.ts).
    expect(stepById('module').run).toContain('scripts/playground.sh up');
  });

  // verifies: REQ-BUILD-008
  it('publishes on 127.0.0.1 only: the job selects the IPv4 override, the port check admits nothing else, and test.localhost is named on 127.0.0.1', () => {
    expect(job.env['EHEM_PLAYGROUND_LOOPBACK']).toBe('127.0.0.1');
    expect(job.env['EHEM_PLAYGROUND_PORT']).toBe('443');
    const script = read('scripts/playground.sh');
    expect(script).toContain('127.0.0.1) OVERRIDE="$ROOT/scripts/playground.compose.ipv4.yaml"; PORTS_ONLY=(--only 127.0.0.1) ;;');
    expect(script).toContain('dc config --format json | node "$PORTS_CHECK" "${PORTS_ONLY[@]}" >&2 || die');
    const override = read('scripts/playground.compose.ipv4.yaml').replace(/^\s*#.*$/gm, '');
    expect(override).toMatch(/ports: !override\s+- "127\.0\.0\.1:\$\{EHEM_PLAYGROUND_PORT:-18443\}:443"\s*$/);
    expect(override).not.toContain('::1');
    const hosts = stepById('hosts');
    expect(hosts.run).toContain("echo '127.0.0.1 test.localhost' | sudo tee -a /etc/hosts");
    // Node's resolver (what the tests connect with) must answer 127.0.0.1 and nothing else: no ::1 beside it.
    expect(hosts.run).toContain("require('node:dns').lookup('test.localhost', { all: true }");
    expect(hosts.run).toContain('[[ "$addresses" == 127.0.0.1 ]] || { echo "::error::test.localhost must resolve to 127.0.0.1 only');
    expect(hosts.run).not.toContain('::1');
    expect(indexOf('hosts')).toBeLessThan(indexOf('module'));
  });

  // verifies: REQ-BUILD-008
  it('installs and builds before the init helper, which imports dist/', () => {
    const install = steps.find((s) => s.name === 'Install and build') as Step;
    expect(install.run).toBe('npm ci\nnpm run build\n');
    expect(steps.indexOf(install)).toBeLessThan(indexOf('init'));
    expect(steps.find((s) => s.uses?.startsWith('actions/setup-node@') === true)?.with).toEqual({ 'node-version': 24, cache: 'npm' });
  });
});

describe('live.yml: passphrases, suites, leak check, upload, teardown', () => {
  // verifies: REQ-BUILD-008, REQ-API-009
  it('generates the passphrases into 0600 files under $RUNNER_TEMP, masks them, and never writes them to $GITHUB_ENV, an output or an artifact', () => {
    const generate = steps.find((s) => s.name === 'Generate the passphrases') as Step;
    expect(generate.run).toMatch(/^umask 077\n/);
    expect(generate.run).toContain('> "$RUNNER_TEMP/live-pass/user.pass"');
    expect(generate.run).toContain('> "$RUNNER_TEMP/live-pass/master.pass"');
    expect(generate.run).toContain('echo "::add-mask::$(cat "$RUNNER_TEMP/live-pass/$name.pass")"');
    expect(steps.indexOf(generate)).toBeLessThan(indexOf('init'));
    for (const step of steps) {
      const run = step.run ?? '';
      for (const line of run.split('\n').filter((l) => /GITHUB_ENV|GITHUB_OUTPUT|GITHUB_STEP_SUMMARY/.test(l))) {
        expect(line, step.name).not.toMatch(/PASSPHRASE|\.pass/);
      }
      expect(Object.keys(step.env ?? {}), step.name).not.toContain('EHEM_TEST_PASSPHRASE');
    }
    expect(Object.keys(job.env)).not.toContain('EHEM_TEST_PASSPHRASE');
    expect(String(upload.with?.['path'])).not.toMatch(/pass/);
  });

  // verifies: REQ-TEST-012, REQ-TEST-004
  it('sets EHEM_TEST_DISPOSABLE=1 on the init and disposable steps only', () => {
    const withOptIn = steps.filter((s) => s.env?.['EHEM_TEST_DISPOSABLE'] !== undefined).map((s) => s.id);
    expect(withOptIn).toEqual(['init', 'disposable']);
    for (const step of [stepById('init'), stepById('disposable')]) expect(step.env).toEqual({ EHEM_TEST_DISPOSABLE: '1' });
    expect(code.match(/EHEM_TEST_DISPOSABLE/g)).toHaveLength(2);
    expect(Object.keys(job.env)).not.toContain('EHEM_TEST_DISPOSABLE');
    expect(code).not.toContain('EHEM_ALLOW_DISRUPTIVE');
  });

  // verifies: REQ-BUILD-008, REQ-TEST-014, REQ-TEST-012
  it('initialises with the leg’s policy, then requires the helper to refuse the initialised module', () => {
    expect(job.env['LEG']).toBe('${{ matrix.policy }}');
    const init = stepById('init').run ?? '';
    const runs = init.match(/node scripts\/playground-init\.mjs --policy "\$LEG"/g) ?? [];
    expect(runs).toHaveLength(2);
    expect(init).toContain('if [[ "$rc" != 1 ]] || ! grep -q \'not a fresh module\' "$RUNNER_TEMP/live-logs/reinit.log"; then');
    // The helper's --policy takes exactly the matrix values (scripts/playground-init.mjs).
    const helper = read('scripts/playground-init.mjs');
    expect(helper).toContain("if (value === 'none') return [];");
    expect(helper).toContain("if (value === 'all') return [...POLICY_NAMES];");
  });

  // verifies: REQ-BUILD-008, REQ-TEST-004, REQ-TEST-014, REQ-OPS-010
  it('runs the whole integration suite, then the whole disposable suite, each even when the one before failed', () => {
    const integration = stepById('integration');
    const disposable = stepById('disposable');
    expect(indexOf('init')).toBeLessThan(indexOf('integration'));
    expect(indexOf('integration')).toBeLessThan(indexOf('disposable'));
    expect(integration.run).toContain('npm run test:integration 2>&1 | tee "$RUNNER_TEMP/live-logs/integration.log"');
    expect(disposable.run).toContain('npm run test:disposable 2>&1 | tee "$RUNNER_TEMP/live-logs/disposable.log"');
    // No filter, no retry: every policy-gated test runs and asserts the leg's branch (REQ-TEST-014).
    for (const step of [integration, disposable]) {
      expect(step.run, step.id).not.toMatch(/npm run test:\w+ --|-t |--retry|EHEM_TEST_REPEAT/);
      expect(step.if, step.id).toBe("${{ !cancelled() && steps.init.outcome == 'success' }}");
    }
    expect(integration.env).toBeUndefined();
  });

  // verifies: REQ-BUILD-008, REQ-API-009
  it('searches every log for both passphrases with a fixed-string match before the upload, and skips the upload on a hit', () => {
    const leak = stepById('leak');
    expect(leak.if).toBe('${{ !cancelled() }}');
    expect(leak.run).toContain('for log in "$RUNNER_TEMP"/live-logs/*.log; do');
    expect(leak.run).toContain('for name in user master; do');
    expect(leak.run).toContain('grep -qF -f "$RUNNER_TEMP/live-pass/$name.pass" "$log"');
    expect(leak.run).toContain('exit "$leak"');
    expect(indexOf('leak')).toBeGreaterThan(indexOf('disposable'));
    expect(indexOf('leak')).toBeLessThan(uploadIndex);
    expect(upload.if).toBe("${{ !cancelled() && steps.leak.outcome == 'success' }}");
    expect(steps.filter((s) => s.uses?.startsWith('actions/upload-artifact@') === true)).toHaveLength(1);
  });

  // verifies: REQ-BUILD-008
  it('uploads the suite logs only, with a short retention', () => {
    expect(upload.uses).toMatch(/^actions\/upload-artifact@v\d+$/);
    expect(upload.with).toEqual({ name: 'live-logs-${{ matrix.policy }}', path: '${{ runner.temp }}/live-logs/*.log', 'retention-days': 7, 'if-no-files-found': 'warn' });
    // Only logs go into that directory; the passphrases live in another one.
    const writers = [...code.matchAll(/\$RUNNER_TEMP\/live-logs\/([\w.*-]+)/g)].map((m) => m[1]);
    for (const name of writers) expect(name).toMatch(/^(\*|[\w-]+)\.log$|^$/);
  });

  // verifies: REQ-BUILD-008, REQ-TEST-015
  it('writes the playground commit, the image digests, the policy, the counts, the leak check and the timings to the job summary', () => {
    const summary = steps[steps.length - 2] as Step;
    expect(summary.if).toBe('always()');
    expect(summary.run).toContain('>> "$GITHUB_STEP_SUMMARY"');
    for (const piece of ['hem-playground commit', 'submodules:', 'published on loopback', 'scripts/playground.sh digests', 'policy read back', 'live-leak.txt', 'live-times.txt']) expect(summary.run, piece).toContain(piece);
    for (const id of ['module', 'init', 'integration', 'disposable']) expect(stepById(id).run, id).toContain(`trap 'echo "${id} \${SECONDS} s" >> "$RUNNER_TEMP/live-times.txt"' EXIT`);
    const script = read('scripts/playground.sh');
    expect(script).toContain('digests) cmd_digests ;;');
    expect(script).toContain('{{json .RepoDigests}}');
  });

  // verifies: REQ-BUILD-008
  it('runs the job summary under bash -eo pipefail on coloured vitest logs and on a log without counts', () => {
    // The first tag run (v1.0.0-rc.1, 2026-11-30) failed only here: vitest colours its
    // output on the runner, so the count lines start with escape codes, the grep matched
    // nothing and pipefail ended the step. The local replay logs are not coloured.
    const summary = steps[steps.length - 2] as Step;
    const root = mkdtempSync(join(tmpdir(), 'live-summary-'));
    try {
      const temp = join(root, 'runner-temp');
      const work = join(root, 'work');
      mkdirSync(join(temp, 'live-logs'), { recursive: true });
      mkdirSync(join(work, 'scripts'), { recursive: true });
      writeFileSync(join(work, 'scripts', 'playground.sh'), '#!/bin/sh\necho "digests stub"\n');
      chmodSync(join(work, 'scripts', 'playground.sh'), 0o755);
      const esc = '\x1b';
      writeFileSync(
        join(temp, 'live-logs', 'integration.log'),
        ` ${esc}[32m✓${esc}[39m tests/integration/a.test.ts\n\n${esc}[2m Test Files ${esc}[22m ${esc}[1m${esc}[32m26 passed${esc}[39m${esc}[22m${esc}[90m (26)${esc}[39m\n${esc}[2m      Tests ${esc}[22m ${esc}[1m${esc}[32m170 passed${esc}[39m${esc}[22m${esc}[90m (170)${esc}[39m\n`,
      );
      writeFileSync(join(temp, 'live-logs', 'disposable.log'), 'the suite stopped before vitest printed its counts\n');
      writeFileSync(join(temp, 'live-logs', 'init.log'), '[init] policy read back [], requested []\n');
      writeFileSync(join(temp, 'live-logs', 'reinit.log'), '[init] FAILED: not a fresh module: it is initialised already\n');
      const out = join(root, 'summary.md');
      const run = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', summary.run as string], {
        cwd: work,
        env: { PATH: process.env['PATH'] ?? '/usr/bin:/bin', RUNNER_TEMP: temp, GITHUB_STEP_SUMMARY: out, LEG: 'none' },
        encoding: 'utf8',
      });
      expect(run.status, run.stderr).toBe(0);
      const text = readFileSync(out, 'utf8');
      expect(text).toMatch(/integration: Test Files +26 passed \(26\) Tests +170 passed \(170\)/);
      expect(text).toContain('disposable: not run');
      expect(text).toContain('policy read back [], requested []');
      expect(text).toContain('not a fresh module');
      expect(text).toContain('leak check not run');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  // verifies: REQ-BUILD-008
  it('removes the module, its volumes and the generated files in an always() step, last', () => {
    expect(teardown.if).toBe('always()');
    expect(teardown.run).toContain('scripts/playground.sh down || rc=$?');
    expect(teardown.run).toContain('rm -rf "$RUNNER_TEMP/live-pass"');
    const script = read('scripts/playground.sh');
    expect(script).toContain('dc down -v -t 1 --remove-orphans');
    expect(script).toMatch(/rm -f "\$PG\/\.env" "\$STATE\/att\.key" "\$STATE\/att\.crt" "\$ROOT_CRT"/);
  });

  // verifies: REQ-BUILD-008
  it('writes every status-function if: inside ${{ }} (a plain YAML scalar starting with ! is a tag)', () => {
    for (const step of steps.filter((s) => s.if !== undefined)) expect(step.if, step.name).toMatch(/^\$\{\{ .* \}\}$|^always\(\)$/);
    expect(() => parseWorkflowYaml('a:\n  if: !cancelled()\n')).toThrow(/does not accept/);
  });

  // verifies: REQ-BUILD-008
  it('lists the outbound hosts in its header', () => {
    const header = text.slice(0, text.indexOf('\nname:'));
    for (const host of ['github.com', 'container registries', 'Alpine package mirror', 'npm registry', 'api.encedo.com', '*.playground.ence.do']) expect(header, host).toContain(host);
  });
});

describe('the YAML reader of the workflow tests and the replay', () => {
  // verifies: REQ-BUILD-008
  it('reads mappings, sequences, flow sequences, quoted and plain scalars and literal blocks', () => {
    const doc = parseWorkflowYaml(
      [
        '# comment',
        'on:',
        '  push:',
        "    tags: ['v*', \"x\"]",
        '  workflow_dispatch:',
        'n: 24',
        'b: false',
        's: a # trailing',
        'q: \'it\'\'s # not a comment\'',
        'steps:',
        '  - name: one',
        '    run: |',
        '      echo "#1"',
        '',
        '      echo two',
        '  - uses: x@v1',
        '    with:',
        '      k: v',
        'list:',
        '- a',
        '- b',
        '',
      ].join('\n'),
    );
    expect(doc).toEqual({
      on: { push: { tags: ['v*', 'x'] }, workflow_dispatch: null },
      n: 24,
      b: false,
      s: 'a',
      q: "it's # not a comment",
      steps: [{ name: 'one', run: 'echo "#1"\n\necho two\n' }, { uses: 'x@v1', with: { k: 'v' } }],
      list: ['a', 'b'],
    });
  });

  // verifies: REQ-BUILD-008
  it.each([
    ['a: !tag x\n', /does not accept/],
    ['a: &anchor x\n', /does not accept/],
    ['a: *alias\n', /does not accept/],
    ['a: {b: c}\n', /does not accept/],
    ['a: x\na: y\n', /duplicate key/],
    ['a: b: c\n', /inside a plain scalar/],
    ['a: >\n  x\n', /only the literal block scalars/],
    ['---\na: 1\n', /multi-document/],
    ['a:\n\t- x\n', /tab/],
    ["a: 'open\n", /unterminated|bad single-quoted/],
  ])('refuses %j', (source, message) => {
    expect(() => parseWorkflowYaml(source)).toThrow(message);
  });
});

describe('the replay’s expressions', () => {
  const context = (failed = false): Context => ({
    matrix: { policy: 'none' },
    steps: { init: { outcome: 'success', outputs: {} }, leak: { outcome: 'failure', outputs: {} }, pin: { outcome: 'success', outputs: { commit: 'abc' } } },
    runner: { temp: '/rt' },
    github: { workspace: '/ws', ref: 'refs/tags/v1.0.0-rc.1' },
    job: { status: failed ? 'failure' : 'success' },
    env: {},
    status: { failed, cancelled: false },
  });

  // verifies: REQ-BUILD-008
  it('evaluate the job’s if: conditions as GitHub does, success() implied without a status function', () => {
    expect(stepRuns("${{ !cancelled() && steps.init.outcome == 'success' }}", context(true))).toBe(true);
    expect(stepRuns("${{ !cancelled() && steps.leak.outcome == 'success' }}", context())).toBe(false);
    expect(stepRuns('always()', context(true))).toBe(true);
    expect(stepRuns(undefined, context(true))).toBe(false);
    expect(stepRuns(undefined, context())).toBe(true);
    expect(stepRuns("steps.init.outcome == 'success'", context(true))).toBe(false);
    expect(evaluate("startsWith(github.ref, 'refs/tags/v')", context())).toBe(true);
    expect(interpolate('${{ runner.temp }}/live-logs/*.log ${{ matrix.policy }} ${{ steps.pin.outputs.commit }} ${{ github.workspace }}', context())).toBe('/rt/live-logs/*.log none abc /ws');
    expect(() => evaluate('secrets.TOKEN', context())).toThrow(/unknown context/);
    expect(() => evaluate('fromJSON(x)', context())).toThrow();
  });

  // verifies: REQ-BUILD-008
  it('read GITHUB_OUTPUT and GITHUB_ENV files, heredoc form included', () => {
    expect(readCommandFile('commit=abc\nM<<EOF\nl1\nl2\nEOF\n')).toEqual({ commit: 'abc', M: 'l1\nl2' });
    expect(() => readCommandFile('M<<EOF\nx\n')).toThrow(/unterminated/);
  });

  // verifies: REQ-BUILD-008
  it('the replay script states its differences from a runner and refuses port 443 and a non-loopback URL', () => {
    const source = read('scripts/live-replay.mjs');
    expect(source).toContain("port === '443'");
    expect(source).toContain("hostedRefusal(url) ?? disposableUrlRefusal(url, '1')");
    expect(source).toContain('/sudo tee -a \\/etc\\/hosts/');
    expect(source).toMatch(/!\/\^\(EHEM_\|VIRTUAL_\|GITHUB_\|RUNNER_\|ACTIONS_\)\/\.test\(name\) && name !== 'NODE_EXTRA_CA_CERTS'/);
    expect(read('package.json')).toContain('"live:replay": "node scripts/live-replay.mjs"');
    // From the hosts step on (its own resolution check included), Node answers test.localhost as the runner's /etc/hosts line does.
    expect(source).toMatch(/if \(step\.id === 'hosts'\) \{\n[^]*?addedEnv\.NODE_OPTIONS = [^]*?\n    const env = \{ \.\.\.base, \.\.\.jobEnv, \.\.\.addedEnv/);
    expect(source).toContain("pathToFileURL(join(workspace, 'scripts/replay-hosts.mjs'))");
  });

  // verifies: REQ-BUILD-008
  it('the replay’s hosts stand-in answers test.localhost with 127.0.0.1 only and leaves other names alone', () => {
    const probe = [
      "import dns from 'node:dns';",
      "import { lookup } from 'node:dns/promises';",
      "const all = await lookup('Test.LocalHost', { all: true });",
      "const one = await new Promise((r) => dns.lookup('test.localhost', (e, a, f) => r([a, f])));",
      "const six = await lookup('test.localhost', { family: 6 }).catch((e) => e.code);",
      "const other = await lookup('127.0.0.1');",
      'process.stdout.write(JSON.stringify({ all, one, six, other }));',
    ].join('\n');
    const run = spawnSync(process.execPath, [`--import=${pathToFileURL(join(root, 'scripts/replay-hosts.mjs')).href}`, '--input-type=module', '-e', probe], { encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual({ all: [{ address: '127.0.0.1', family: 4 }], one: ['127.0.0.1', 4], six: 'ENOTFOUND', other: { address: '127.0.0.1', family: 4 } });
    // Only the replay loads it.
    for (const file of ['.github/workflows/live.yml', 'scripts/live-local.sh', 'scripts/playground.sh', 'package.json', 'vitest.integration.config.ts']) expect(read(file), file).not.toContain('replay-hosts');
  });
});
