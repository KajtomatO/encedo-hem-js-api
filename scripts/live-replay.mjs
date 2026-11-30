#!/usr/bin/env node
// A local replay of the CI live job (.github/workflows/live.yml, REQ-BUILD-008),
// step by step, from the committed HEAD: per matrix leg a fresh clone of this
// repository as the workspace and a fresh runner temp directory, then every
// step of the job as GitHub runs it — `run:` scripts with `bash --noprofile
// --norc -eo pipefail`, the step's `if:`, the workflow, job and step `env:`,
// `$GITHUB_OUTPUT`, `$GITHUB_ENV`, `$GITHUB_STEP_SUMMARY` and `::add-mask::`
// (masked values are printed as ***).
//
//   npm run live:replay -- [--policy none|all|both] [--keep]
//
// The actions are stood in for: actions/checkout of this repository is the
// fresh clone; actions/checkout of hem-playground clones EHEM_PLAYGROUND_SOURCE
// (default https://github.com/<repository>) and checks out the step's `ref`;
// actions/setup-node checks the local Node major; actions/upload-artifact copies
// the matched files to the run directory. Three declared differences from a
// GitHub runner, printed at the start: the module's port is
// EHEM_PLAYGROUND_PORT (default 18443, never 443: another playground stack may
// hold it here) with EHEM_TEST_URL to match; the `hosts` step does not write
// /etc/hosts on this machine — instead the Node processes of that step (its
// resolution check, which requires Node to answer 127.0.0.1 only) and of the
// later steps preload scripts/replay-hosts.mjs, which answers test.localhost
// with 127.0.0.1 only, as the runner's resolver does with the job's /etc/hosts
// line (curl and getent still see this machine's answer; the step only prints
// getent's); and
// EHEM_PLAYGROUND_SOURCE is passed to the steps when set (a local clone, no
// network for the checkout).
//
// The inherited environment is cleaned first (every EHEM_*, VIRTUAL_*, GITHUB_*,
// RUNNER_* and NODE_EXTRA_CA_CERTS variable removed; no hem.env is read), and
// the job's URL must pass the hosted refusal and the disposable host rule
// before anything starts. Output: tmp/replay/<UTC time>/ (console.log and
// summary.md per leg, the uploaded artifacts; git-ignored).
//
// implements: REQ-BUILD-008 — the local replay of the committed job.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { disposableUrlRefusal, hostedRefusal } from '../tests/support/target-guard.ts';
import { parseWorkflowYaml } from './workflow-yaml.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WORKFLOW = '.github/workflows/live.yml';
const REPOSITORY = 'KajtomatO/encedo-hem-js-api';

// --- expressions (${{ … }}) -------------------------------------------------------

/** Tokens of an expression: strings, numbers, names, operators, parentheses, commas. */
function tokenize(text) {
  const out = [];
  const re = /\s*(?:('(?:[^']|'')*')|(\d+(?:\.\d+)?)|([A-Za-z_][\w-]*(?:\.[A-Za-z_*][\w-]*)*)|(==|!=|&&|\|\||!|\(|\)|,))/y;
  let match;
  re.lastIndex = 0;
  while (re.lastIndex < text.length) {
    if (/^\s*$/.test(text.slice(re.lastIndex))) break;
    match = re.exec(text);
    if (match === null) throw new SyntaxError(`expression ${JSON.stringify(text)}: cannot read at ${re.lastIndex}`);
    if (match[1] !== undefined) out.push({ kind: 'value', value: match[1].slice(1, -1).replace(/''/g, "'") });
    else if (match[2] !== undefined) out.push({ kind: 'value', value: Number(match[2]) });
    else if (match[3] !== undefined) out.push({ kind: 'name', value: match[3] });
    else out.push({ kind: 'op', value: match[4] });
  }
  return out;
}

const STATUS_FUNCTIONS = ['always', 'success', 'failure', 'cancelled'];

/**
 * Evaluate a GitHub Actions expression over `context` ({ matrix, steps, runner, github, job, env, status }).
 * Supports literals, context paths, !, ==, !=, &&, ||, parentheses and the functions
 * always, success, failure, cancelled, startsWith, endsWith, contains. Anything else throws.
 */
export function evaluate(text, context) {
  const tokens = tokenize(text);
  let i = 0;
  const peek = () => tokens[i];
  const take = (value) => {
    const token = tokens[i];
    if (value !== undefined && (token === undefined || token.value !== value)) throw new SyntaxError(`expression ${JSON.stringify(text)}: expected ${value}`);
    i++;
    return token;
  };
  const loose = (v) => (v === null || v === undefined ? '' : v);
  function or() {
    let left = and();
    while (peek()?.kind === 'op' && peek().value === '||') {
      take();
      const right = and();
      left = left || right;
    }
    return left;
  }
  function and() {
    let left = unary();
    while (peek()?.kind === 'op' && peek().value === '&&') {
      take();
      const right = unary();
      left = left && right;
    }
    return left;
  }
  function unary() {
    if (peek()?.kind === 'op' && peek().value === '!') {
      take();
      return !unary();
    }
    return compare();
  }
  function compare() {
    const left = primary();
    const op = peek();
    if (op?.kind === 'op' && (op.value === '==' || op.value === '!=')) {
      take();
      const right = primary();
      const equal = typeof left === 'string' && typeof right === 'string' ? left.toLowerCase() === right.toLowerCase() : loose(left) === loose(right);
      return op.value === '==' ? equal : !equal;
    }
    return left;
  }
  function primary() {
    const token = take();
    if (token === undefined) throw new SyntaxError(`expression ${JSON.stringify(text)}: unexpected end`);
    if (token.kind === 'value') return token.value;
    if (token.kind === 'op' && token.value === '(') {
      const value = or();
      take(')');
      return value;
    }
    if (token.kind !== 'name') throw new SyntaxError(`expression ${JSON.stringify(text)}: unexpected ${token.value}`);
    if (token.value === 'true') return true;
    if (token.value === 'false') return false;
    if (token.value === 'null') return null;
    if (peek()?.kind === 'op' && peek().value === '(') {
      take('(');
      const args = [];
      while (!(peek()?.kind === 'op' && peek().value === ')')) {
        args.push(or());
        if (peek()?.kind === 'op' && peek().value === ',') take(',');
      }
      take(')');
      return call(token.value, args);
    }
    const [head, ...path] = token.value.split('.');
    if (!Object.hasOwn(context, head) || head === 'status') throw new SyntaxError(`expression ${JSON.stringify(text)}: unknown context ${head}`);
    let value = context[head];
    for (const key of path) value = value === null || value === undefined ? undefined : value[key];
    return value === undefined ? null : value;
  }
  function call(name, args) {
    const status = context.status ?? { failed: false, cancelled: false };
    switch (name) {
      case 'always':
        return true;
      case 'success':
        return !status.failed && !status.cancelled;
      case 'failure':
        return status.failed;
      case 'cancelled':
        return status.cancelled;
      case 'startsWith':
        return String(loose(args[0])).toLowerCase().startsWith(String(loose(args[1])).toLowerCase());
      case 'endsWith':
        return String(loose(args[0])).toLowerCase().endsWith(String(loose(args[1])).toLowerCase());
      case 'contains':
        return String(loose(args[0])).toLowerCase().includes(String(loose(args[1])).toLowerCase());
      default:
        throw new SyntaxError(`expression ${JSON.stringify(text)}: unknown function ${name}`);
    }
  }
  const value = or();
  if (i !== tokens.length) throw new SyntaxError(`expression ${JSON.stringify(text)}: unexpected ${tokens[i].value}`);
  return value;
}

/** Replace every `${{ … }}` in `text` by its value. */
export function interpolate(text, context) {
  if (typeof text !== 'string') return text;
  return text.replace(/\$\{\{([\s\S]*?)\}\}/g, (_, expr) => {
    const value = evaluate(expr, context);
    return value === null || value === undefined ? '' : String(value);
  });
}

/** Whether a step runs: its `if:` (with or without `${{ }}`), implicitly `success() && (…)` without a status function. */
export function stepRuns(condition, context) {
  if (condition === undefined || condition === null) return evaluate('success()', context);
  let expr = String(condition).trim();
  const wrapped = /^\$\{\{([\s\S]*)\}\}$/.exec(expr);
  if (wrapped) expr = wrapped[1];
  const usesStatus = STATUS_FUNCTIONS.some((name) => new RegExp(`\\b${name}\\s*\\(`).test(expr));
  return Boolean(evaluate(usesStatus ? expr : `success() && (${expr})`, context));
}

/** `name=value` lines and `name<<DELIM … DELIM` blocks of a GITHUB_OUTPUT / GITHUB_ENV file. */
export function readCommandFile(text) {
  const out = {};
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === '') continue;
    const heredoc = /^([^=<]+)<<(.+)$/.exec(line);
    if (heredoc) {
      const body = [];
      for (i++; i < lines.length && lines[i] !== heredoc[2]; i++) body.push(lines[i]);
      if (i >= lines.length) throw new SyntaxError(`unterminated ${heredoc[1]}<<${heredoc[2]}`);
      out[heredoc[1]] = body.join('\n');
      continue;
    }
    const eq = line.indexOf('=');
    if (eq <= 0) throw new SyntaxError(`not name=value: ${line}`);
    out[line.slice(0, eq)] = line.slice(eq + 1);
  }
  return out;
}

// --- the runner -------------------------------------------------------------------

function git(args, options = {}) {
  const run = spawnSync('git', args, { encoding: 'utf8', ...options });
  if (run.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${run.stderr.trim()}`);
  return run.stdout.trim();
}

/** The inherited environment without anything that could aim a step at another device or runner. */
function cleanEnvironment() {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(EHEM_|VIRTUAL_|GITHUB_|RUNNER_|ACTIONS_)/.test(name) && name !== 'NODE_EXTRA_CA_CERTS' && name !== 'CI'));
}

/** Files matching `pattern` (a path whose last segment may hold `*`). */
function glob(pattern) {
  const dir = dirname(pattern);
  const re = new RegExp(`^${basename(pattern).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => re.test(name)).map((name) => join(dir, name));
}

async function runLeg({ job, workflow, policy, runDir, head, branch, overrides, keep }) {
  const legDir = join(runDir, policy);
  const workspace = join(legDir, 'workspace');
  const runnerTemp = join(legDir, 'runner-temp');
  mkdirSync(runnerTemp, { recursive: true });
  const consolePath = join(legDir, 'console.log');
  const summaryPath = join(legDir, 'summary.md');
  writeFileSync(consolePath, '');
  writeFileSync(summaryPath, '');
  const masks = [];
  const mask = (line) => masks.reduce((text, value) => (value === '' ? text : text.split(value).join('***')), line);
  const print = (line) => {
    const shown = mask(line);
    appendFileSync(consolePath, `${shown}\n`);
    process.stdout.write(`[${policy}] ${shown}\n`);
  };
  const started = Date.now();
  const deadline = started + (Number(job['timeout-minutes'] ?? 360) * 60_000);

  print(`fresh clone of ${head} as the workspace`);
  git(['clone', '-q', '--no-hardlinks', ROOT, workspace]);
  git(['-C', workspace, '-c', 'advice.detachedHead=false', 'checkout', '-q', '--detach', head]);

  const github = { workspace, ref: `refs/heads/${branch}`, ref_name: branch, event_name: 'workflow_dispatch', sha: head, repository: REPOSITORY, run_id: `replay-${basename(runDir)}` };
  const runner = { temp: runnerTemp, os: 'Linux' };
  const steps = {};
  const status = { failed: false, cancelled: false };
  const context = () => ({ matrix: { policy }, steps, runner, github, job: { status: status.failed ? 'failure' : 'success' }, env: {}, status });

  const base = {
    ...cleanEnvironment(),
    CI: 'true',
    GITHUB_ACTIONS: 'true',
    GITHUB_WORKSPACE: workspace,
    GITHUB_REPOSITORY: REPOSITORY,
    GITHUB_SHA: head,
    GITHUB_REF: github.ref,
    GITHUB_REF_NAME: branch,
    GITHUB_EVENT_NAME: github.event_name,
    GITHUB_RUN_ID: github.run_id,
    RUNNER_TEMP: runnerTemp,
    RUNNER_OS: 'Linux',
    ...(overrides.source ? { EHEM_PLAYGROUND_SOURCE: overrides.source } : {}),
  };
  const fromMap = (map) => Object.fromEntries(Object.entries(map ?? {}).map(([k, v]) => [k, interpolate(String(v), context())]));
  const jobEnv = { ...fromMap(workflow.env), ...fromMap(job.env), EHEM_PLAYGROUND_PORT: overrides.port, EHEM_TEST_URL: overrides.url };
  const addedEnv = {};
  const results = [];

  for (const [n, step] of job.steps.entries()) {
    const label = step.name ?? step.uses ?? `step ${n + 1}`;
    if (Date.now() > deadline) {
      status.cancelled = true;
      print(`job timeout (${job['timeout-minutes']} min) reached before "${label}"`);
    }
    if (step['continue-on-error'] !== undefined || step['working-directory'] !== undefined || step.shell !== undefined) throw new Error(`step "${label}": continue-on-error, working-directory and shell are not supported by this replay`);
    const name = interpolate(label, context());
    if (!stepRuns(step.if, context())) {
      print(`::: ${name} — skipped (if: ${step.if})`);
      if (step.id) steps[step.id] = { outcome: 'skipped', conclusion: 'skipped', outputs: {} };
      results.push([name, 'skipped', 0]);
      continue;
    }
    print(`::: ${name}`);
    const stepStart = Date.now();
    if (step.id === 'hosts') {
      // The runner's /etc/hosts line, written by this step, for the Node processes of this step's
      // resolution check and of every later step (scripts/replay-hosts.mjs).
      const shim = `--import=${pathToFileURL(join(workspace, 'scripts/replay-hosts.mjs')).href}`;
      addedEnv.NODE_OPTIONS = [base.NODE_OPTIONS, shim].filter(Boolean).join(' ');
      print(`replay: from this step on, Node resolves test.localhost to 127.0.0.1 only (NODE_OPTIONS ${shim})`);
    }
    const env = { ...base, ...jobEnv, ...addedEnv, ...fromMap(step.env) };
    let ok = true;
    let outputs = {};
    try {
      if (step.uses !== undefined) {
        ok = await useAction(step, { workspace, context: context(), env, print, legDir, overrides });
      } else {
        let script = String(step.run);
        if (step.id === 'hosts') {
          const kept = script.split('\n').filter((line) => !/sudo tee -a \/etc\/hosts/.test(line));
          if (kept.length !== script.split('\n').length - 1) throw new Error('the hosts step must write /etc/hosts in exactly one line');
          print('replay: /etc/hosts is not written on this machine; the resolution check runs in Node through the stand-in');
          script = kept.join('\n');
        }
        script = interpolate(script, context());
        const files = { GITHUB_OUTPUT: join(runnerTemp, `_output-${n}`), GITHUB_ENV: join(runnerTemp, `_env-${n}`), GITHUB_STEP_SUMMARY: join(runnerTemp, `_summary-${n}`), GITHUB_PATH: join(runnerTemp, `_path-${n}`) };
        for (const file of Object.values(files)) writeFileSync(file, '');
        const scriptPath = join(runnerTemp, `_step-${n}.sh`);
        writeFileSync(scriptPath, script);
        const code = await runScript(scriptPath, { cwd: workspace, env: { ...env, ...files }, print, masks, deadline });
        ok = code === 0;
        if (!ok) print(`exit ${code}`);
        outputs = readCommandFile(readFileSync(files.GITHUB_OUTPUT, 'utf8'));
        Object.assign(addedEnv, readCommandFile(readFileSync(files.GITHUB_ENV, 'utf8')));
        const paths = readFileSync(files.GITHUB_PATH, 'utf8').split('\n').filter(Boolean);
        if (paths.length > 0) base.PATH = [...paths.reverse(), base.PATH].join(':');
        appendFileSync(summaryPath, mask(readFileSync(files.GITHUB_STEP_SUMMARY, 'utf8')));
      }
    } catch (error) {
      ok = false;
      print(`error: ${error instanceof Error ? error.message : String(error)}`);
    }
    const seconds = Math.round((Date.now() - stepStart) / 1000);
    if (!ok) status.failed = true;
    if (step.id) steps[step.id] = { outcome: ok ? 'success' : 'failure', conclusion: ok ? 'success' : 'failure', outputs };
    results.push([name, ok ? 'success' : 'failure', seconds]);
  }

  // Beyond the job: no masked value in the console log or in an uploaded file.
  const artifacts = join(legDir, 'artifacts');
  const uploaded = existsSync(artifacts) ? readdirSync(artifacts, { recursive: true }).map((p) => join(artifacts, String(p))).filter((p) => statSync(p).isFile()) : [];
  const leaks = [consolePath, ...uploaded].filter((file) => masks.some((value) => value !== '' && readFileSync(file, 'utf8').includes(value)));
  const passed = !status.failed && leaks.length === 0;
  print('');
  print(`=== leg ${policy}: ${passed ? 'PASSED' : 'FAILED'} in ${Math.round((Date.now() - started) / 1000)} s`);
  for (const [name, outcome, seconds] of results) print(`  ${outcome.padEnd(8)} ${String(seconds).padStart(4)} s  ${name}`);
  print(`  replay check: ${masks.length} masked values; ${leaks.length === 0 ? 'none appears in the console log or the uploaded files' : `LEAK in ${leaks.map((f) => basename(f)).join(', ')}`}`);
  if (!keep) rmSync(workspace, { recursive: true, force: true });
  rmSync(runnerTemp, { recursive: true, force: true });
  return passed;
}

/** Run one `run:` script as GitHub's `shell: bash` does, streaming merged output through the mask. */
function runScript(scriptPath, { cwd, env, print, masks, deadline }) {
  return new Promise((resolvePromise) => {
    const child = spawn('bash', ['--noprofile', '--norc', '-eo', 'pipefail', scriptPath], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let pending = '';
    const onData = (chunk) => {
      pending += chunk.toString('utf8');
      let nl;
      while ((nl = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, nl).replace(/\r$/, '');
        pending = pending.slice(nl + 1);
        const command = /^::add-mask::(.*)$/.exec(line);
        if (command) masks.push(command[1]);
        else print(line);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    const timer = setTimeout(() => child.kill('SIGTERM'), Math.max(1, deadline - Date.now()));
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (pending !== '') print(pending);
      resolvePromise(code ?? (signal ? 128 : 1));
    });
  });
}

async function useAction(step, { workspace, context, env, print, legDir, overrides }) {
  const [action] = String(step.uses).split('@');
  const withs = Object.fromEntries(Object.entries(step.with ?? {}).map(([k, v]) => [k, interpolate(String(v), context)]));
  switch (action) {
    case 'actions/checkout': {
      if (withs['persist-credentials'] !== 'false') throw new Error('actions/checkout without persist-credentials: false');
      if (withs.repository === undefined) {
        print(`replay: the workspace is the fresh clone at ${context.github.sha}`);
        return true;
      }
      const target = join(workspace, withs.path ?? '.');
      const source = overrides.source || `https://github.com/${withs.repository}`;
      if (!/^[0-9a-f]{40}$/.test(withs.ref ?? '')) throw new Error(`checkout of ${withs.repository}: ref ${JSON.stringify(withs.ref)} is not a 40-hex commit`);
      print(`replay: clone ${withs.repository} from ${source} into ${withs.path} at ${withs.ref}`);
      git(['clone', '-q', '--no-checkout', source, target]);
      git(['-C', target, '-c', 'advice.detachedHead=false', 'checkout', '-q', '--force', '--detach', withs.ref]);
      const headNow = git(['-C', target, 'rev-parse', 'HEAD']);
      print(`HEAD ${headNow}`);
      return headNow === withs.ref;
    }
    case 'actions/setup-node': {
      const major = process.versions.node.split('.')[0];
      print(`replay: local Node ${process.versions.node}; the job asks for ${withs['node-version']}`);
      return major === withs['node-version'];
    }
    case 'actions/upload-artifact': {
      const files = glob(withs.path);
      const into = join(legDir, 'artifacts', withs.name);
      mkdirSync(into, { recursive: true });
      for (const file of files) copyFileSync(file, join(into, basename(file)));
      print(`replay: artifact ${withs.name} (retention ${withs['retention-days']} days): ${files.map((f) => basename(f)).join(', ') || '(no files)'}`);
      return files.length > 0 || withs['if-no-files-found'] !== 'error';
    }
    default:
      void env;
      throw new Error(`action ${step.uses} has no stand-in in this replay`);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  let policy = 'both';
  let keep = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--policy') policy = argv[++i] ?? '';
    else if (argv[i].startsWith('--policy=')) policy = argv[i].slice('--policy='.length);
    else if (argv[i] === '--keep') keep = true;
    else {
      process.stderr.write('usage: scripts/live-replay.mjs [--policy none|all|both] [--keep]\n');
      process.exit(2);
    }
  }
  const head = git(['-C', ROOT, 'rev-parse', 'HEAD']);
  const branch = git(['-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD']);
  const dirty = git(['-C', ROOT, 'status', '--porcelain', '--untracked-files=no']);
  const workflow = parseWorkflowYaml(git(['-C', ROOT, 'show', `${head}:${WORKFLOW}`]));
  const [jobName, job] = Object.entries(workflow.jobs)[0];
  if (Object.keys(workflow.jobs).length !== 1) throw new Error('the replay expects one job');
  if (job.defaults?.run?.shell !== 'bash') throw new Error('the replay runs steps as shell: bash; the job must say so');
  const legsOfMatrix = job.strategy?.matrix?.policy ?? [];
  const legs = policy === 'both' ? legsOfMatrix : [policy];
  for (const leg of legs) if (!legsOfMatrix.includes(leg)) throw new Error(`policy ${leg} is not in the matrix ${JSON.stringify(legsOfMatrix)}`);

  const port = process.env.EHEM_PLAYGROUND_PORT || '18443';
  if (!/^[0-9]{1,5}$/.test(port) || port === '443') throw new Error(`EHEM_PLAYGROUND_PORT must be a port other than 443 here, not ${port}`);
  const url = `https://test.localhost:${port}`;
  const refusal = hostedRefusal(url) ?? disposableUrlRefusal(url, '1');
  if (refusal) throw new Error(`refused: ${refusal}`);
  const overrides = { port, url, source: process.env.EHEM_PLAYGROUND_SOURCE || '' };

  const runId = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const runDir = join(ROOT, 'tmp', 'replay', runId);
  mkdirSync(runDir, { recursive: true });
  const note = (line) => {
    appendFileSync(join(runDir, 'replay.log'), `${line}\n`);
    process.stdout.write(`[replay] ${line}\n`);
  };
  note(`run ${runId}: ${WORKFLOW} job ${jobName} at ${head} (${branch})${dirty ? ' — uncommitted changes are NOT replayed' : ''}, legs ${legs.join(' ')}`);
  note(`differences from a GitHub runner: EHEM_PLAYGROUND_PORT=${port} and EHEM_TEST_URL=${url} (the job: ${job.env?.EHEM_PLAYGROUND_PORT} and ${job.env?.EHEM_TEST_URL}); no /etc/hosts line, Node resolves test.localhost to 127.0.0.1 through scripts/replay-hosts.mjs from the hosts step on; hem-playground from ${overrides.source || 'github.com'}`);
  note('environment: no EHEM_*, VIRTUAL_*, GITHUB_*, RUNNER_* or NODE_EXTRA_CA_CERTS inherited; hem.env not read');
  let failed = 0;
  for (const leg of legs) {
    const passed = await runLeg({ job, workflow, policy: leg, runDir, head, branch, overrides, keep });
    note(`leg ${leg}: ${passed ? 'PASSED' : 'FAILED'} (tmp/replay/${runId}/${leg}/console.log, summary.md)`);
    if (!passed) failed++;
  }
  note(`run ${runId}: ${failed === 0 ? 'PASSED' : 'FAILED'}`);
  process.exit(failed === 0 ? 0 : 1);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    process.stderr.write(`[replay] ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
