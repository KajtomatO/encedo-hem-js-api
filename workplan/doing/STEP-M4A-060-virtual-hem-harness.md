---
id: STEP-M4A-060
title: "Local virtual-HEM harness: bring-up scripts, Caddy root trust, init helper, firmware gate, disposable guard, hosted refusal, disposable project, difference log, baseline live run"
milestone: M4A
implements: ["REQ-AUTH-001", "REQ-AUTH-003", "REQ-AUTH-010", "REQ-AUTH-021", "REQ-AUTH-022", "REQ-AUTH-031", "REQ-OPS-005", "REQ-OPS-023", "REQ-SYS-016", "REQ-SYS-017", "REQ-NET-002", "REQ-NET-012", "REQ-BUILD-008", "REQ-TEST-003", "REQ-TEST-004", "REQ-TEST-006", "REQ-TEST-007", "REQ-TEST-008", "REQ-TEST-009", "REQ-TEST-010", "REQ-TEST-011", "REQ-TEST-012", "REQ-TEST-014", "REQ-TEST-015", "REQ-TEST-016"]
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#81-the-virtual-hem-tier-m4-onwards", "ARCHITECTURE.md#9-directory-layout", "ARCHITECTURE.md#1-decisions-fixed"]
depends_on: ["STEP-M4A-050"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** One command brings up a fresh hem-playground module on loopback at the pinned commit, initialises it through the SDK's own provisioning with the leg's policy, runs the integration and disposable suites against it, checks the logs for the passphrase and tears it down; the harness refuses hosted modules, non-1.3.x firmware and (for disruptive tests) anything that is not a loopback module the run created; `docs/FW-1.3.1-DIFFERENCES.md` holds the rows of the baseline run.

**Notes:**
Design (from the virtual-HEM study; https://github.com/encedo/hem-playground
is the vehicle, not a source — D16):

- **Pin** (REQ-TEST-015): `scripts/hem-playground.pin`, one line with the
  40-hex commit `f475f49f0d85c915977a7e0544720f994b75ea17` (reports
  `Encedo nGINE FW v1.3.1-sim`), optionally a tag beside it; read by the
  local script and by `live.yml` (STEP-M4A-280), named by neither.
- **`scripts/playground.sh up|down|reset|root|status`** (bash; runs
  `docker`, or `sg docker -c` when the user is not in the docker group):
  - `up`: clone (or fetch) the playground into the git-ignored
    `tmp/hem-playground`, check out the pin (refuse a pin that is not 40
    hex; stop when `HEAD` differs), init only the `manager` submodule over
    HTTPS (`url.https://github.com/.insteadOf=git@github.com:`,
    `protocol.file.allow=never`); write `.env` with `umask 077`
    (`SESSION_SECRET`, a self-signed P-256 attestation pair as
    `PG_ATT_KEY` / `PG_ATT_CERT` so attestation returns a `crt`);
    `COMPOSE_PROJECT_NAME=hem-js` (own volumes); refuse when
    `docker compose config` publishes any port on an address other than
    `127.0.0.1`, and when another Compose project already holds
    `127.0.0.1:443` (never stop someone else's stack); `build app`,
    `pull redis caddy`, `up -d`; wait (≤ 60 s) for
    `GET https://test.localhost/api/system/version` = 200; log the
    checked-out commit.
  - `root`: copy Caddy's local root
    (`caddy:/data/caddy/pki/authorities/local/root.crt`) to
    `tmp/playground/caddy-root.crt`; it is new with every fresh volume, so
    `up` always re-extracts it.
  - `down`: `docker compose down -v -t 1` (the app ignores SIGTERM) and
    remove `.env`, the attestation key and the passphrase files.
  - `reset`: a fresh module without a new root (delete the module's Redis
    key, restart `app` with `-t 1`).
- **`scripts/live-local.sh [--policy none|all|both]`** (`npm run live:local`):
  starts from a clean environment (unsets every `EHEM_*`, `VIRTUAL_*` and
  `NODE_EXTRA_CA_CERTS`; never sources `hem.env`, REQ-TEST-007), per leg:
  `playground.sh up`, generated passphrases in 0600 files under
  `tmp/playground/`, `npm run build`, the init helper, `test:integration`,
  `test:disposable`, a fixed-string leak check of the run logs for both
  passphrases, `playground.sh down`. `both` runs two fresh modules in turn.
- **Host and trust**: `EHEM_TEST_URL=https://test.localhost` (the module is
  chosen by SNI). Node resolves `*.localhost` through the system resolver
  (`::1` first, then `127.0.0.1`; Caddy listens on IPv4 only and Node's
  address-family fallback reaches it); CI adds `127.0.0.1 test.localhost`
  to `/etc/hosts`. Trust is `EHEM_TEST_CACERT=tmp/playground/caddy-root.crt`
  (the README's custom-trust path, `createNodeFetch({ ca })`); the
  recorders that build `createNodeFetch()` without options
  (`tests/integration/crypto.test.ts`, `errors.test.ts`,
  `login-session.test.ts`, `tests/support/device-watch.ts`) switch to
  `deviceFetch(env)` under custom trust, so `NODE_EXTRA_CA_CERTS` is only a
  fallback. `EHEM_TEST_INSECURE` is never used for the module.
- **Environment** (`tests/support/device-env.ts`; the library reads none,
  REQ-TEST-003): existing `EHEM_TEST_URL`, `EHEM_TEST_PASSPHRASE`,
  `EHEM_TEST_CACERT`, `EHEM_TEST_INSECURE`, `EHEM_TEST_PACE_MS`,
  `EHEM_ALLOW_DISRUPTIVE`; new `EHEM_TEST_DISPOSABLE` (exactly `1`),
  `EHEM_TEST_MASTER_PASSPHRASE` (disposable only), `EHEM_TEST_ANY_FIRMWARE`
  (exactly `1`), `EHEM_TEST_HOSTNAME` (optional, REQ-TEST-011).
- **Guards** in `tests/support/target-guard.ts` (erasable TypeScript, only
  `node:` imports, so the `.mjs` helper can import it under Node 24's type
  stripping): `hostedRefusal(url)` (REQ-TEST-008: parsed host
  `playground.ence.do` or `*.playground.ence.do`, trailing dot removed; no
  variable lifts it); `disposableRefusal(url, optIn)` plus
  `resolvesToLoopbackOnly(host)` (REQ-TEST-012: WHATWG `new URL()`; refuse
  userinfo, query, fragment, trailing dot, `.localhost`, empty labels,
  anything but `127.0.0.1`, `[::1]`, `localhost`, `*.localhost`; every
  address of `dns.lookup(host, { all: true })` in `127.0.0.0/8` or `::1`);
  `firmwareIs13x(fwv)` (REQ-TEST-010) and `isSimFirmware(fwv)` (`-sim`).
- **Global setup** (`tests/support/integration-global-setup.ts`, shared by
  `integration`, `attended`, `disposable`): `EHEM_TEST_URL` unset → nothing;
  hosted refusal (fail, not skip); firmware gate — one `system.version()`
  on a client with `clockRecovery: false` and no check-in relay, failure
  or refusal fails the run, `EHEM_TEST_ANY_FIRMWARE=1` skips the probe with
  a stderr line; the key sweep; a 409 at the sweep's login says "module
  not initialised — run scripts/playground-init.mjs".
- **Disposable project**: `vitest.integration.config.ts` gains project
  `disposable` (`tests/disposable/**/*.test.ts`, node, long timeouts, one
  worker, files ordered so that shutdown runs last), `npm run
  test:disposable`; its setup runs `disposableRefusal` before the first
  request; every file opens with `describeDisposable` (guard + both
  passphrases present), which skips with the reason. The unit checks of
  REQ-TEST-004 allow init, wipe, reboot, shutdown, defrag start, upgrade
  and USB mode only under `tests/attended/` and `tests/disposable/`
  (REQ-TEST-009: none of them in `tests/integration/`).
- **Init helper `scripts/playground-init.mjs --policy none|all|<names>`**
  (seeded from `scripts/m3b-cycle.mjs`; imports `../dist/index.js`):
  (1) hosted refusal and disposable guard before any request (exit 2);
  (2) `system.version()` on a client without recovery: `fwv` 1.3.x and
  `-sim`, else exit 2; (3) `system.status()`: initialised → exit 1 "not a
  fresh module"; (4) clock not set → `system.checkin()` through
  `api.encedo.com` (a fresh module answers `auth/init` with 403 until then,
  [OAS] 863; check-in works in any state, [OAS] 1800-1812); (5)
  `auth.provision()` (STEP-M4A-050) with `EHEM_TEST_PASSPHRASE` /
  `EHEM_TEST_MASTER_PASSPHRASE` and the personalisation user `SDK CI
  playground`, email `test@playground.local`, hostname = parsed host of
  `EHEM_TEST_URL`, origin `*`, `trusted_ts`, `trusted_backend`,
  `allow_keysearch` true, storage `192.168.7.1/24`, mode 81, disk0 8 388 608
  sectors, `dnsd` false, the leg's policy; (6) poll status until `format`
  is absent or `done` (≤ 120 s, [OAS] 157-166, 966-967); (7) a new client
  with the user passphrase reads `system.config()` and exits 1 unless the
  policy equals the requested one (REQ-TEST-014). Prints findings only
  (fwv, clock, timings, policy), never a passphrase or token.
- **Existing live tests**: `reach.test.ts` (no `fwv` 1.2.2 pin; IPv4 lookup
  or bracketed IPv6; explicit CA list from `EHEM_TEST_CACERT`),
  `keys-secp-mode.test.ts` (1.2.2 record), `device-policy.test.ts`
  (protected set compared with an earlier listing of the same run), a
  grep-style unit test against `my.ence.do` and firmware pins
  (REQ-TEST-011); `tests/README.md` documents all rules.
- **Disposable baseline tests** (existing bindings as adapted by 010-050):
  classic wipe → not initialised → uninitialised probes (no-token calls of
  REQ-SYS-017, `auth/init` 403 before a check-in) → check-in → re-provision
  with the saved personalisation; master-role login on the run's module
  (REQ-AUTH-010); reboot then a login through the clock recovery; shutdown
  last. Later steps add factory wipe (220), defrag start (240), upgrade and
  USB mode (250).
- **Difference log** `docs/FW-1.3.1-DIFFERENCES.md` (REQ-TEST-016 row
  format: operation, `OAS <line>`, simulator behaviour with the pin, effect,
  state open / settled / simulator only), started from the baseline run;
  expected rows include TLS terminated by the proxy (no TLS import, CSR
  `genuine`, provisioning certificate or recovery), a restart that is not a
  power cycle and a final shutdown, the host clock (no uptime clock, no
  drift), the auth 409-before-403 order, check-in actions and `newcrt`
  never run, no `fwc`/`blc`, self-test statistics, the unchecked
  `storage_mode` enum, and simulator-only limits (request rate, key count).
  A live test skipped on the simulator names its row and is detected by
  the `-sim` suffix; a unit test cross-checks skips and rows.
- **Baseline run**: both legs, the whole live suite incl. the tests written
  by STEP-M4A-020…050; a test for behaviour a later step implements is
  marked `todo` naming that step (list in the evidence; empty by
  STEP-M4A-290).
- **Handed over by STEP-M4A-030** (live verify cases written, not yet run):
  `tests/integration/signatures.test.ts` and `tests/integration/pqc.test.ts`
  verify true/false and unknown-KID cases; record the logged outcome of
  HMAC verify with an asymmetric KID (reference `verified: false`, [OAS]
  5491-5494, or 404 on the simulator) as a difference-log row; mark the
  P-256 DER-signature test `todo` for STEP-M4A-140.
- **Handed over by STEP-M4A-040** (no live test of its own): the baseline
  run shows that the local refusals added there (strict base64 of the
  approval `epk` and the TLS bundle `key`, label 64 / description 128,
  empty optional binaries, UTF-8 byte limits, 128 JSON tokens / depth 8)
  never raise `HemValidationError` on valid traffic, and that the live
  suite has no 400 caused by base64 form (REQ-API-018 box 4).
- **Handed over by STEP-M4A-050** (provisioning on 1.3.1; hand smoke
  test only): the init helper provisions through `auth.provision` on both
  policy legs and shows the 403 before check-in, `tokenIssued` with the
  cached `system:config` token, `csr` as DER bytes, the 409 of the
  post-init format window and the policy read back; this run ticks the
  live boxes of REQ-AUTH-021, REQ-AUTH-022 and REQ-AUTH-031.
- What stays for M4B: the physical unit's policy, the real phone, power
  cycles, drift, load (REQ-TEST-009, REQ-TEST-016 open rows). Size L.

**Definition of done**
- [ ] Pin file, `playground.sh`, `live-local.sh`, init helper and `npm run test:disposable` / `live:local` committed; the scripts work on this machine.
- [ ] Unit (node): guard vectors of REQ-TEST-008, REQ-TEST-010 and REQ-TEST-012; the global-setup order with spies on `node:https`, `node:http`, `node:dns` and `fetch` recording no call before a refusal; `device-env.ts` vectors for the new variables.
- [ ] Init helper: both legs initialise a fresh module and read the policy back; an initialised module is refused (exit 1), a non-loopback or hosted URL is refused before any request (exit 2).
- [ ] `docs/FW-1.3.1-DIFFERENCES.md` and `tests/README.md` exist; the skip/row cross-check passes.
- [ ] Baseline run log of both legs (pin commit, policy read back, results, leak check clean) quoted in the evidence.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
