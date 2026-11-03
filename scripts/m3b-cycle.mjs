#!/usr/bin/env node
// Manual M3B cycle on a device you name: (wipe first, if the device is
// initialised) → check-in → provisioning → key creation → signing → master
// login → wipe → TLS recovery through the Encedo provisioning cloud and a
// reboot, so the device serves HTTPS again. Every phase is announced and
// confirmed; both wipes need the word WIPE typed in. Nothing here runs
// automatically.
//
// Usage: npm run build && node scripts/m3b-cycle.mjs [--url https://…] [--insecure]
//   EHEM_TEST_URL                device URL (or --url)
//   EHEM_TEST_INSECURE=1         accept the device certificate without verification (or --insecure)
//   EHEM_TEST_CACERT=FILE        verify the device certificate against this CA file
//   EHEM_TEST_PASSPHRASE         current user passphrase (prompted when unset)
//   EHEM_CYCLE_USER_PASSPHRASE   user passphrase for the new provisioning (prompted when unset)
//   EHEM_CYCLE_MASTER_PASSPHRASE master passphrase for the new provisioning (prompted when unset)
//
// Findings go to the console and to tmp/m3b-cycle.log; keep that file for the
// step evidence.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { HemClient, HemError, HemForbiddenError, createNodeFetch } from '../dist/index.js';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

mkdirSync('tmp', { recursive: true });
const LOG = 'tmp/m3b-cycle.log';
const t0 = Date.now();
function log(...parts) {
  const line = `[${new Date().toISOString()}] ${parts.join(' ')}`;
  console.log(line);
  appendFileSync(LOG, `${line}\n`);
}

const rl = createInterface({ input: stdin, output: stdout });
async function ask(question, fallback) {
  const answer = (await rl.question(fallback === undefined ? `${question}: ` : `${question} [${fallback}]: `)).trim();
  return answer === '' ? fallback : answer;
}
async function confirm(question) {
  const answer = (await rl.question(`${question} [y/N]: `)).trim().toLowerCase();
  return answer === 'y' || answer === 'yes';
}
async function confirmWipe(what) {
  const answer = (await rl.question(`Type WIPE to ${what}, anything else to skip: `)).trim();
  return answer === 'WIPE';
}
async function secret(name, envName) {
  const fromEnv = process.env[envName];
  if (fromEnv) return fromEnv;
  const value = await rl.question(`${name} (${envName} is unset; input is visible): `);
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function fetchFor() {
  const insecure = flag('--insecure') || process.env.EHEM_TEST_INSECURE === '1';
  const caFile = process.env.EHEM_TEST_CACERT;
  const options = {};
  if (insecure) options.rejectUnauthorized = false;
  if (caFile) options.ca = readFileSync(caFile);
  return createNodeFetch(options);
}

function client(url, extra = {}) {
  return new HemClient({ url, fetch: fetchFor(), timeoutMs: 60_000, ...extra });
}

function describeError(error) {
  if (error instanceof HemError) return `${error.name} ${error.code}${error.status === undefined ? '' : ` HTTP ${error.status}`}: ${error.message}`;
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

/** Poll the public status until the device answers again (at most `limitMs`). */
async function waitForDevice(url, limitMs = 180_000) {
  const start = Date.now();
  const probe = client(url);
  for (;;) {
    try {
      const status = await probe.system.status({ timeoutMs: 5_000 });
      log(`device answers after ${((Date.now() - start) / 1000).toFixed(1)} s: initialised=${status.initialised} clockSet=${status.clockSet} uptime=${status.uptime}s`);
      return status;
    } catch (error) {
      if (Date.now() - start > limitMs) throw new Error(`the device did not answer within ${limitMs / 1000} s: ${describeError(error)}`);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
}

async function main() {
  const url = option('--url') ?? process.env.EHEM_TEST_URL;
  if (!url) throw new Error('give the device URL with --url or EHEM_TEST_URL');
  log(`M3B cycle against ${url}; log file ${LOG}`);
  log('Phases: A capture config and wipe (only if initialised) · B check-in and provisioning · C key creation and signing · D master login · E wipe · F TLS recovery and reboot');

  // ---- Phase A: the device as found
  let status = await client(url).system.status();
  log(`status: initialised=${status.initialised} clockSet=${status.clockSet} flsState=${status.flsState} storage=${JSON.stringify(status.storage ?? null)}`);
  const version = await client(url).system.version();
  log(`version: hwv="${version.hwv}" fwv="${version.fwv}"`);

  let defaults = { user: 'owner', email: 'owner@example.com', hostname: 'my.ence.do', origin: '*', trustedTime: true, trustedBackend: true, allowKeysearch: true };
  let storageDefaults;
  let deviceUrl = url;

  if (status.initialised) {
    log('Phase A: the device is initialised. Initialisation needs a factory-fresh device, so it has to be wiped first.');
    const current = await secret('Current user passphrase', 'EHEM_TEST_PASSPHRASE');
    const hem = client(url, { passphrase: current });
    const config = await hem.system.config();
    defaults = {
      user: config.user,
      email: config.email,
      hostname: config.hostname,
      origin: config.origin,
      trustedTime: config.trustedTime,
      trustedBackend: config.trustedBackend,
      allowKeysearch: config.allowKeysearch,
    };
    if (config.storageMode !== undefined || config.storageDisk0Size !== undefined) {
      storageDefaults = { ip: config.ip, storageMode: config.storageMode, storageDisk0Size: config.storageDisk0Size, dnsd: config.dnsd };
    }
    log(`captured configuration: ${JSON.stringify({ ...defaults, storage: storageDefaults ?? null, ctx: config.ctx })}`);
    const keysBefore = await hem.keys.list();
    log(`keys on the device before the wipe: ${keysBefore.total}`);
    if (!(await confirmWipe('WIPE THIS DEVICE NOW (every key and the configuration are erased)'))) {
      log('wipe skipped; the cycle cannot continue on an initialised device');
      return;
    }
    const started = Date.now();
    const wiped = await hem.system.wipe();
    log(`system.wipe resolved: acknowledged=${wiped.acknowledged} after ${Date.now() - started} ms`);
    deviceUrl = await ask('URL of the device after the wipe (a wipe may remove its TLS material)', url);
    status = await waitForDevice(deviceUrl);
  } else {
    log('Phase A: the device is factory-fresh; nothing to wipe.');
    if (await confirm('Does this device have mass storage (ip, storage mode, disk 0 size and dnsd are then required)?')) {
      storageDefaults = { ip: '192.168.7.1/24', storageMode: undefined, storageDisk0Size: undefined, dnsd: false };
    }
  }

  // ---- Phase B: check-in and provisioning
  log('Phase B: check-in (sets the clock) and provisioning.');
  const fresh = client(deviceUrl);
  if (!status.clockSet) {
    const started = Date.now();
    const checkin = await fresh.system.checkin();
    log(`system.checkin: status=${checkin.status} in ${Date.now() - started} ms`);
  }
  const challenge = await fresh.auth.initChallenge();
  log(`auth.initChallenge: eid=${challenge.eid} spk=${challenge.spk.slice(0, 8)}… jti=${challenge.jti} exp=${challenge.exp} genuine=${challenge.genuine.slice(0, 16)}…`);

  const config = {
    user: await ask('user label', defaults.user),
    email: await ask('e-mail', defaults.email),
    hostname: await ask('hostname', defaults.hostname),
    origin: await ask('origin allow-list', defaults.origin),
    trustedTime: defaults.trustedTime,
    trustedBackend: defaults.trustedBackend,
    allowKeysearch: defaults.allowKeysearch,
  };
  if (storageDefaults) {
    config.storage = {
      ip: await ask('ip (CIDR)', storageDefaults.ip),
      storageMode: Number(await ask('storage_mode', storageDefaults.storageMode)),
      storageDisk0Size: Number(await ask('storage_disk0size (sectors)', storageDefaults.storageDisk0Size)),
      dnsd: (await ask('dnsd (true/false)', String(storageDefaults.dnsd))) === 'true',
    };
  }
  const userPassphrase = await secret('New user passphrase', 'EHEM_CYCLE_USER_PASSPHRASE');
  const masterPassphrase = await secret('New master passphrase', 'EHEM_CYCLE_MASTER_PASSPHRASE');
  log(`provisioning with ${JSON.stringify(config)}`);
  if (!(await confirm('Provision the device now (one shot; these passphrases are the only ones that will ever log in)?'))) {
    log('provisioning skipped; stopping');
    return;
  }
  const startedInit = Date.now();
  const result = await fresh.auth.provision({ userPassphrase, masterPassphrase, config });
  log(`auth.provision: ${JSON.stringify(result)} in ${Date.now() - startedInit} ms`);
  status = await waitForDevice(deviceUrl);
  if (result.rebootRequired) log('the device asked for a reboot (network or storage settings); reboot it when the cycle is over');

  // ---- Phase C: key creation and signing with the user passphrase
  log('Phase C: login as user, create an Ed25519 key, sign and verify.');
  const user = client(deviceUrl, { passphrase: userPassphrase });
  const session = await user.auth.login('keymgmt:gen');
  log(`user login: role=${JSON.stringify(session.role)} expiresAt=${session.expiresAt}`);
  const kid = await user.keys.create({ label: 'EHEMTEST-cycle', type: 'ED25519', descr: new TextEncoder().encode('m3b cycle') });
  log(`keys.create: kid=${kid}`);
  const msg = new TextEncoder().encode(`m3b cycle ${new Date().toISOString()}`);
  const signature = await user.crypto.sign({ kid, msg, alg: 'Ed25519' });
  log(`crypto.sign: ${signature.length}-byte signature`);
  const ok = await user.crypto.verify({ kid, msg, sign: signature, alg: 'Ed25519' });
  const tampered = await user.crypto.verify({ kid, msg: new TextEncoder().encode('other'), sign: signature, alg: 'Ed25519' });
  log(`crypto.verify: genuine=${ok} tampered=${tampered}`);
  const listed = await user.keys.search({ descr: new TextEncoder().encode('m3b cycle') });
  log(`keys.search by description: ${listed.keys.map((k) => `${k.kid} ${k.label} ${k.type.raw}`).join('; ')}`);

  // ---- Phase D: master login
  log('Phase D: login with the master passphrase (REQ-AUTH-010: the master role, never exercised before).');
  const master = client(deviceUrl, { passphrase: masterPassphrase });
  try {
    const masterSession = await master.auth.login('system:config');
    log(`master login: role=${JSON.stringify(masterSession.role)}`);
    try {
      await master.keys.list();
      log('master keys.list: ALLOWED (the reference says the master role is denied on key management)');
    } catch (error) {
      log(`master keys.list: ${error instanceof HemForbiddenError ? 'denied with 403, as the reference says' : describeError(error)}`);
    }
  } catch (error) {
    log(`master login failed: ${describeError(error)}`);
  }

  // ---- Phase E: wipe
  log('Phase E: wipe the device again.');
  if (!(await confirmWipe('WIPE THE DEVICE NOW (the key just created and the configuration are erased)'))) {
    log('final wipe skipped; the device keeps the new provisioning');
    return;
  }
  const startedWipe = Date.now();
  const wiped = await user.system.wipe();
  log(`system.wipe resolved: acknowledged=${wiped.acknowledged} after ${Date.now() - startedWipe} ms`);
  const afterUrl = await ask('URL of the device after the wipe', deviceUrl);
  const after = await waitForDevice(afterUrl);
  log(`after the wipe: initialised=${after.initialised} clockSet=${after.clockSet} https=${after.https ?? 'n/a'}`);

  // ---- Phase F: TLS recovery, the way hem-tool's recovery does it
  log('Phase F: restore the TLS material through the Encedo provisioning cloud (attestation → api.encedo.com/domain/register/my → config write), then reboot.');
  if (after.https === true) {
    log('the device still serves HTTPS (the wipe kept its TLS material); nothing to recover');
  } else if (await confirm('Recover the TLS material now (needs outbound HTTPS to api.encedo.com)?')) {
    const bare = client(afterUrl);
    if (!after.clockSet) {
      const checkin = await bare.system.checkin();
      log(`system.checkin: status=${checkin.status}`);
    }
    const startedRecover = Date.now();
    const recovered = await bare.system.recoverTls();
    log(`system.recoverTls: rebootRequired=${recovered.rebootRequired} in ${Date.now() - startedRecover} ms`);
    if (recovered.rebootRequired && (await confirm('Reboot the device now so it serves the new material?'))) {
      const rebooted = await bare.system.reboot();
      log(`system.reboot: acknowledged=${rebooted.acknowledged}`);
      const back = await waitForDevice(afterUrl);
      log(`after the reboot: https=${back.https ?? 'n/a'} (reported only when asked over plain HTTP)`);
      const httpsUrl = await ask('HTTPS URL to probe', afterUrl.replace(/^http:/, 'https:'));
      try {
        const over = await client(httpsUrl).system.status({ timeoutMs: 10_000 });
        log(`HTTPS probe at ${httpsUrl}: answered, uptime=${over.uptime}s — recovered`);
      } catch (error) {
        log(`HTTPS probe at ${httpsUrl} failed: ${describeError(error)} (use --insecure if the certificate is not trusted here)`);
      }
    }
  } else {
    log('recovery skipped; the device serves plain HTTP only — run hem-tool recovery or this phase later');
  }
  log(`cycle complete in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

main()
  .catch((error) => {
    log(`FAILED: ${describeError(error)}`);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
