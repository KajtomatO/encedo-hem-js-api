#!/usr/bin/env node
// Initialise a fresh local virtual-HEM module for the live suites, through the
// library's own provisioning: guard → version → status and health → check-in →
// clock read back → provision
// with the leg's policy → wait for the disk format → read the policy back.
//
// Usage: npm run build && node scripts/playground-init.mjs --policy none|all|<name,name,…>
//   EHEM_TEST_URL                the module, for example https://test.localhost:18443
//   EHEM_TEST_DISPOSABLE=1       required: says the module is the run's own (REQ-TEST-012)
//   EHEM_TEST_PASSPHRASE         the user passphrase to provision
//   EHEM_TEST_MASTER_PASSPHRASE  the master passphrase to provision
//   EHEM_TEST_CACERT=FILE        the module's Caddy root (scripts/playground.sh root)
//
// Exit 0: initialised and the policy read back equals the requested one.
// Exit 2: refused before any request (hosted, not the run's own loopback module)
//         or after the version read (not firmware 1.3.x of the virtual HEM).
// Exit 1: anything else — an initialised module ("not a fresh module"), a fresh
//         module not reported initialised false and healthy false, a failed
//         check-in or a clock still not set after it, provisioning or format
//         wait, or a policy that differs.
// Prints findings only (fwv, status reply field names, health facts, clock,
// timings, policy), never a passphrase or token.
//
// implements: REQ-TEST-012 — the guard runs before the first request; an initialised module is refused.
// implements: REQ-TEST-014 — the policy is an argument, provisioned and read back.
// implements: REQ-TEST-008 — a hosted module is refused before anything else.
// implements: REQ-TEST-007 — the init of the run's fresh module: check-in, provisioning, format wait.
// implements: REQ-BUILD-008 — the committed init helper of the live job.
import { readFileSync } from 'node:fs';
import { disposableRefusal, firmwareIs13x, hostedRefusal, isSimFirmware } from '../tests/support/target-guard.ts';

const POLICY_NAMES = ['raw_ecdh_enabled', 'pubkey_in_search', 'pubkey_in_list'];

const t0 = Date.now();
const since = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
const say = (line) => process.stdout.write(`[init] ${line}\n`);
function stop(code, line) {
  process.stderr.write(`[init] ${code === 2 ? 'REFUSED' : 'FAILED'}: ${line}\n`);
  process.exit(code);
}

/** The policy names of `--policy`, in device order. */
function requestedPolicy(argv) {
  const i = argv.indexOf('--policy');
  const value = i >= 0 ? argv[i + 1] : undefined;
  if (value === undefined) stop(1, 'give --policy none|all|<name,name,…>');
  if (value === 'none') return [];
  if (value === 'all') return [...POLICY_NAMES];
  const names = value.split(',').map((name) => name.trim()).filter((name) => name !== '');
  for (const name of names) if (!POLICY_NAMES.includes(name)) stop(1, `unknown policy name ${JSON.stringify(name)} (known: ${POLICY_NAMES.join(', ')})`);
  return POLICY_NAMES.filter((name) => names.includes(name));
}

const describeError = (error) =>
  error instanceof Error ? `${error.name}${error.status === undefined ? '' : ` ${error.status}`}: ${error.message}` : String(error);

async function main() {
  const policy = requestedPolicy(process.argv.slice(2));
  const url = process.env.EHEM_TEST_URL;

  // (1) The guards, before any request.
  if (url !== undefined && url !== '') {
    const hosted = hostedRefusal(url);
    if (hosted !== null) stop(2, hosted);
  }
  const refusal = await disposableRefusal(url, process.env.EHEM_TEST_DISPOSABLE);
  if (refusal !== null) stop(2, refusal);
  const userPassphrase = process.env.EHEM_TEST_PASSPHRASE;
  const masterPassphrase = process.env.EHEM_TEST_MASTER_PASSPHRASE;
  if (!userPassphrase || !masterPassphrase) stop(1, 'EHEM_TEST_PASSPHRASE and EHEM_TEST_MASTER_PASSPHRASE must both be set');

  // Imported only now: nothing above may depend on the library.
  const { HemClient, HemForbiddenError, HemDeviceStateError, createNodeFetch } = await import('../dist/index.js');
  const caFile = process.env.EHEM_TEST_CACERT;
  const transport = caFile ? createNodeFetch({ ca: readFileSync(caFile) }) : createNodeFetch();
  let proofs = 0;
  /** The member names of the last 200 status reply, as the module sent them (the parser drops unknown members). */
  let statusFields = [];
  const fetch = async (input, init) => {
    const path = new URL(input).pathname;
    if (init.method === 'POST' && path === '/api/auth/token') proofs += 1;
    const response = await transport(input, init);
    if ((init.method ?? 'GET') === 'GET' && path === '/api/system/status' && response.status === 200) {
      statusFields = Object.keys(await response.clone().json()).sort();
    }
    return response;
  };
  const client = (extra = {}) => new HemClient({ url, fetch, timeoutMs: 60_000, ...extra });

  // (2) The firmware: 1.3.x of the virtual HEM, read without a token and without any recovery.
  const version = await client({ clockRecovery: false, checkinRelay: null }).system.version();
  say(`fwv ${JSON.stringify(version.fwv)} hwv ${JSON.stringify(version.hwv)}`);
  if (!firmwareIs13x(version.fwv) || !isSimFirmware(version.fwv)) stop(2, `the target reports fwv ${JSON.stringify(version.fwv)}; the init helper initialises only a virtual HEM (-sim) on firmware 1.3.x`);

  // (3) A fresh module only.
  const fresh = client();
  const status = await fresh.system.status();
  say(`status: initialised ${status.initialised}, clock ${status.clockSet ? 'set' : 'not set'}, uptime ${status.uptime} s`);
  if (status.initialised) stop(1, 'not a fresh module: it is initialised already (start a new one with scripts/playground.sh down && scripts/playground.sh up)');
  say(`status reply fields of the fresh module: ${JSON.stringify(statusFields)}`);
  // The health facts of the freshly created module (REQ-SYS-003): not initialised, so not healthy.
  const health = await fresh.system.health();
  say(
    `health of the fresh module: reachable ${health.reachable}, initialised ${health.initialised}, selfTestOk ${health.selfTestOk}, clockSet ${health.clockSet}, ` +
      `keyStorageUsable ${health.keyStorageUsable}, keyChainBroken ${health.keyChainBroken}, loggerOk ${health.loggerOk}, remoteLocked ${health.remoteLocked}, healthy ${health.healthy}`,
  );
  if (health.initialised !== false || health.healthy !== false) stop(1, 'the fresh module does not report initialised false and healthy false');

  // (4) The clock: a fresh module refuses auth/init with 403 until a check-in has set it (OAS 863-866).
  if (!status.clockSet) {
    try {
      await fresh.auth.initChallenge();
      say('init challenge before the check-in: obtained (the reference expects 403 while the clock is not set)');
    } catch (error) {
      say(`init challenge before the check-in: ${describeError(error)}${error instanceof HemForbiddenError ? ' (as the reference says, OAS 863-866)' : ''}`);
    }
    const started = Date.now();
    try {
      const checkin = await fresh.system.checkin();
      say(`check-in through api.encedo.com: ${checkin.status} in ${Date.now() - started} ms`);
    } catch (error) {
      stop(1, `the check-in through api.encedo.com failed: ${describeError(error)}`);
    }
    // The clock after the check-in (REQ-SYS-005): the next status reports it set.
    const after = await fresh.system.status();
    say(`status after the check-in: clock ${after.clockSet ? 'set' : 'not set'}, initialised ${after.initialised}`);
    say(`status reply fields after the check-in: ${JSON.stringify(statusFields)}`);
    if (!after.clockSet) stop(1, 'the clock is still not set after the check-in');
  }

  // (5) Provisioning with the leg's policy.
  const hostname = new URL(url).hostname;
  const config = {
    user: 'SDK CI playground',
    email: 'test@playground.local',
    hostname,
    origin: '*',
    trustedTime: true,
    trustedBackend: true,
    allowKeysearch: true,
    storage: { ip: '192.168.7.1/24', storageMode: 81, storageDisk0Size: 8_388_608, dnsd: false },
    policy,
  };
  say(`provisioning: user ${JSON.stringify(config.user)}, hostname ${hostname}, storage mode 81, policy ${JSON.stringify(policy)}`);
  const provisionStarted = Date.now();
  let result;
  try {
    result = await fresh.auth.provision({ userPassphrase, masterPassphrase, config });
  } catch (error) {
    stop(1, `provisioning failed: ${describeError(error)}`);
  }
  say(
    `provisioned in ${Date.now() - provisionStarted} ms: tokenIssued ${result.tokenIssued}, csr ${result.csr === undefined ? 'none' : `${result.csr.length} B DER`}, ` +
      `genuine ${result.genuine === undefined ? 'none' : 'present'}, rebootRequired ${result.rebootRequired ?? 'absent'}`,
  );

  // (6) The post-init disk format: every call but status and version answers 409 until it is done (OAS 157-166, 966-967).
  const formatStarted = Date.now();
  let probed = false;
  for (;;) {
    const now = await fresh.system.status();
    if (now.format === undefined || now.format === 'done') {
      say(`format ${now.format ?? 'absent'} after ${Date.now() - formatStarted} ms`);
      break;
    }
    if (!probed) {
      probed = true;
      try {
        await fresh.system.config();
        say(`configuration read during the format (${now.format}): 200`);
      } catch (error) {
        say(`configuration read during the format (${now.format}): ${describeError(error)}${error instanceof HemDeviceStateError ? ' (busy, as the reference says)' : ''}`);
      }
    }
    if (Date.now() - formatStarted > 120_000) stop(1, `the disk format did not finish within 120 s (last ${now.format})`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (result.tokenIssued) {
    const before = proofs;
    await fresh.system.config();
    say(`configuration read with the provisioning token: ${proofs === before ? 'no login' : 'a login was needed'}`);
  }

  // (7) A new client with the user passphrase reads the policy back.
  const user = client({ passphrase: userPassphrase });
  // The device policy as the library reads it (DeviceConfig.policy, OAS 10373-10377).
  const readBack = (await user.system.config()).policy;
  say(`user login: role ${JSON.stringify(user.auth.role)}`);
  say(`policy read back ${JSON.stringify(readBack)}, requested ${JSON.stringify(policy)}`);
  const same = Array.isArray(readBack) && readBack.length === policy.length && POLICY_NAMES.every((name) => readBack.includes(name) === policy.includes(name));
  if (!same) stop(1, `the policy read back ${JSON.stringify(readBack)} differs from the requested ${JSON.stringify(policy)}`);
  say(`done in ${since()}: initialised with policy ${JSON.stringify(policy)}`);
}

main().catch((error) => stop(1, describeError(error)));
