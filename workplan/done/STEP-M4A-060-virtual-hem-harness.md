---
id: STEP-M4A-060
title: "Local virtual-HEM harness: bring-up scripts, Caddy root trust, init helper, firmware gate, disposable guard, hosted refusal, disposable project, difference log, baseline live run"
milestone: M4A
implements: ["REQ-AUTH-001", "REQ-AUTH-003", "REQ-AUTH-010", "REQ-AUTH-021", "REQ-AUTH-022", "REQ-AUTH-031", "REQ-OPS-005", "REQ-OPS-023", "REQ-SYS-016", "REQ-SYS-017", "REQ-NET-002", "REQ-NET-012", "REQ-BUILD-008", "REQ-TEST-003", "REQ-TEST-004", "REQ-TEST-006", "REQ-TEST-007", "REQ-TEST-008", "REQ-TEST-009", "REQ-TEST-010", "REQ-TEST-011", "REQ-TEST-012", "REQ-TEST-014", "REQ-TEST-015", "REQ-TEST-016"]
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#81-the-virtual-hem-tier-m4-onwards", "ARCHITECTURE.md#9-directory-layout", "ARCHITECTURE.md#1-decisions-fixed"]
depends_on: ["STEP-M4A-050"]
evidence:
  commits: ["f9b45b4", "ec6ac7c", "0c9eed8", "ac91449", "5cfa04a", "d8625c0", "116ed22", "caf5d8a", "97f4545", "3a6dbf2", "f8f1f22"]
  tests: ["verifies: REQ-TEST-008 (tests/unit/live-guards.node.test.ts)", "verifies: REQ-TEST-010 (tests/unit/live-guards.node.test.ts, tests/unit/harness.node.test.ts)", "verifies: REQ-TEST-012 (tests/unit/live-guards.node.test.ts, tests/unit/harness.node.test.ts, tests/unit/live-scripts.node.test.ts)", "verifies: REQ-TEST-003 (tests/unit/live-guards.node.test.ts, tests/unit/harness.node.test.ts)", "verifies: REQ-TEST-004 (tests/unit/harness.node.test.ts, tests/unit/live-scripts.node.test.ts, tests/disposable/90-shutdown.test.ts)", "verifies: REQ-TEST-006 (tests/unit/live-guards.node.test.ts, tests/unit/harness.node.test.ts, tests/integration/device-policy.test.ts)", "verifies: REQ-TEST-007 (tests/unit/live-scripts.node.test.ts)", "verifies: REQ-TEST-009 (tests/integration/device-policy.test.ts)", "verifies: REQ-TEST-011 (tests/unit/harness.node.test.ts, tests/integration/config-logger.test.ts, tests/integration/device-policy.test.ts)", "verifies: REQ-TEST-014 (tests/integration/ecdh.test.ts, tests/disposable/10-wipe-reinit.test.ts)", "verifies: REQ-TEST-015 (tests/unit/live-scripts.node.test.ts)", "verifies: REQ-TEST-016 (tests/unit/differences-log.node.test.ts)", "verifies: REQ-BUILD-008 (tests/unit/live-scripts.node.test.ts)", "verifies: REQ-AUTH-010 (tests/disposable/20-master-role.test.ts, tests/disposable/10-wipe-reinit.test.ts)", "verifies: REQ-AUTH-021 (tests/disposable/10-wipe-reinit.test.ts)", "verifies: REQ-AUTH-022 (tests/disposable/10-wipe-reinit.test.ts)", "verifies: REQ-AUTH-031 (tests/disposable/10-wipe-reinit.test.ts)", "verifies: REQ-SYS-016 (tests/disposable/10-wipe-reinit.test.ts)", "verifies: REQ-SYS-017 (tests/disposable/10-wipe-reinit.test.ts)", "verifies: REQ-SYS-028 (tests/disposable/90-shutdown.test.ts)", "verifies: REQ-SYS-029, REQ-AUTH-009 (tests/disposable/30-reboot.test.ts)", "verifies: REQ-NET-012, REQ-NET-002 (tests/integration/reach.test.ts)", "verifies: REQ-OPS-005 (tests/integration/signatures.test.ts)"]
  notes: "Unit: npm run check on 2026-11-29 after the last code commit (97f4545, review fixes): 136 files, 3741 tests passed (2 skipped, as before) in Node v24.21 and headless Chromium (before the fixes: 3740 at d8625c0). Review fixes: 97f4545 - scripts/live-local.sh runs the init helper a second time on each leg's initialised module and fails the leg unless it exits 1 'not a fresh module' (unit test in tests/unit/live-scripts.node.test.ts; tests/README.md), and the eight verifies: tags on itLater todos became plain comments (a todo is never counted as verification); 3a6dbf2 - REQ-TEST-007 box 2 unticked (the code admits 127.0.0.1 and ::1, the text says 127.0.0.1), STEP-M4A-290 review list completed with decisions (5)-(7) and the corrected scanner bullet; the evidence names no file outside the repository. Rejected: none. Surface: npm run surface:update made no change (the step changes no src/ file), so the migration notes need no entry; CHANGELOG Unreleased has a Tests entry.\n\nImplementation. Pin: scripts/hem-playground.pin (f475f49f0d85c915977a7e0544720f994b75ea17). scripts/playground.sh up|down|reset|root|status (plus url, pin): clone or fetch into tmp/hem-playground, checkout --detach of the pin, refusal of a non-40-hex pin and of a HEAD that differs, manager + manager/sdk submodules (HTTPS with insteadOf and protocol.file.allow=never; or a local clone as the source with protocol.file.allow=always for its two submodule checkouts only), .env with umask 077 (SESSION_SECRET, self-signed P-256 PG_ATT_KEY / PG_ATT_CERT; PG_DATA_KEY unset), docker directly or through sg docker -c, compose -p hem-js with scripts/playground.compose.yaml (app image hem-js-playground:latest so the C SDK's hem-playground:latest is never re-tagged; Caddy ports !override 127.0.0.1:<port>:443 and [::1]:<port>:443, port EHEM_PLAYGROUND_PORT default 18443), scripts/compose-ports-check.mjs on docker compose config before build/start (admits host_ip 127.0.0.1 and ::1 only), refusal when anything else publishes or listens on the port or the hem-js stack exists, build/pull/up, readiness wait <= 60 s, root export (docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt) verified with curl --cacert, logs of commit, submodules, root fingerprint, image ids; down -v -t 1 removes .env, attestation pair, root and passphrase files and checks that no container or volume of hem-js is left; reset deletes the Redis key and restarts app -t 1. scripts/live-local.sh [--policy none|all|both] [--print-env] (npm run live:local): unsets every inherited EHEM_*, VIRTUAL_*, NODE_EXTRA_CA_CERTS (keeps EHEM_PLAYGROUND_PORT / _SOURCE), never reads hem.env, builds once, per leg up -> passphrases (24 random bytes, base64, 0600 files) -> init helper -> init helper again (must exit 1 'not a fresh module', else the leg fails) -> test:integration -> test:disposable -> fixed-string leak check of every log of the leg for both passphrases -> down, summary per leg; EHEM_TEST_DISPOSABLE=1 and the master passphrase only for the init helper and the disposable suite; passphrases exported inside a subshell, never on a command line. scripts/playground-init.mjs --policy none|all|<names>: hosted refusal and disposable guard before the library is imported (exit 2), version on a client without recovery/relay (1.3.x and -sim, else exit 2), initialised -> exit 1, init challenge 403 recorded then system.checkin through api.encedo.com, auth.provision (SDK CI playground, test@playground.local, hostname = parsed URL host, origin *, trusted_ts / trusted_backend / allow_keysearch true, 192.168.7.1/24, mode 81, 8388608 sectors, dnsd false, the policy), format wait <= 120 s with one config read in the window, config with the provisioning token (no login), user-passphrase client reads the policy back (from the raw configuration reply until DeviceConfig.policy, STEP-M4A-080), exit 1 on a difference; prints findings only. Harness: tests/support/target-guard.ts (erasable TS, node: imports only; hostedRefusal, disposableUrlRefusal, isLoopbackAddress, resolvesToLoopbackOnly, disposableRefusal, firmwareIs13x, firmwareRefusal, isSimFirmware; imported by the init helper under Node 24 type stripping); tests/support/integration-global-setup.ts (runGlobalSetup with injectable env / project / fetch / lookup / stderr / provide: URL unset -> nothing; hosted refusal (throws); disposable project: guard (skip reason provided, no request), then one version read with -sim check; firmware gate (one unauthenticated version read, clockRecovery false, checkinRelay null; EHEM_TEST_ANY_FIRMWARE=1 skips it outside the disposable project); sweep with the protected-set listing provided to device-policy.test.ts and the 'module not initialised - run scripts/playground-init.mjs' message); globalSetup moved into each project of vitest.integration.config.ts (Vitest runs a root-level one with an empty project name), new project disposable, DeviceSequencer (paths in order, device-policy.test.ts last in integration, tests/disposable in name order last); npm run test:disposable; tests/support/device-env.ts (disposable, masterPassphrase, anyFirmware, hostname; deviceTransport()), disposable-env.ts (describeDisposable, masterPassphrase, waitForStatus, waitForFormat), policy.ts (PolicyRecorder, readDevicePolicy), simulator.ts (onSimulator, skipOnSimulator), integration-env.ts (itLater), test-keys.ts (cleanup accepts 404, keyListing); recorders of crypto, errors, login-session and device-watch use deviceTransport() (custom trust), so NODE_EXTRA_CA_CERTS is not needed.\n\nLive tests changed: reach.test.ts (no fwv pin, IPv6 address in brackets with the port kept, peer certificate on the URL's port, the CA list from EHEM_TEST_CACERT as the only anchor, a default-trust call without it -> HemUnreachableError); keys-secp-mode.test.ts (1.2.2 record -> todo STEP-M4A-120; agreement with SHA2-256 output when raw_ecdh_enabled is off); ecdh.test.ts (raw tests read the policy: Z with raw_ecdh_enabled, HemForbiddenError without, OAS 6590-6598 - REQ-TEST-014, done here so both legs are green; STEP-M4A-160 adds the library's 403 hint); device-policy.test.ts (protected set = the listing of the same run's global setup); config-logger.test.ts (host-name test, EHEM_TEST_HOSTNAME); signatures.test.ts names D-10. New disposable files: 10-wipe-reinit, 20-master-role, 30-reboot, 90-shutdown. Unit: tests/unit/live-guards.node.test.ts (all vectors of REQ-TEST-008/010/012, parser facts, global-setup order with spies on node:http/https request+get, node:dns lookup, node:dns/promises lookup and fetch via syncBuiltinESMExports, gate with a FakeFetch, init-helper refusals in a child process with tests/fixtures/network-spy/preload.mjs and a control that the spy sees the DNS lookup), tests/unit/live-scripts.node.test.ts (pin, pin refusal by running a copy of playground.sh, ports-check vectors, override, --print-env under a polluted environment, no hem.env, leak check, the second init run before the suites, npm commands), tests/unit/differences-log.node.test.ts (row format, cross-check of skips/rows with negative cases, README / KNOWN-ISSUES / tests/README pointers), tests/unit/harness.node.test.ts (new env vectors, per-project global setup, disposable project and guarded describe, sequencer order, init helper guard order, attended excluded from every workflow and the live script, the my.ence.do / firmware-version grep with negative cases).\n\nLive (2026-11-29, dev host, docker through sg docker). Final baseline run 20261129T045940Z on the committed code (5cfa04a), EHEM_PLAYGROUND_SOURCE = the local hem-playground clone (no GitHub fetch), commit f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde878d1b, manager/sdk 612d14c86d34), images hem-js-playground:latest (rebuilt per leg), caddy:2.10-alpine sha256:4c6e91c6ed0e, redis:7.4-alpine sha256:7f7d30b7fdd0; module https://test.localhost:18443, fwv 'Encedo nGINE FW v1.3.1-sim', hwv 'PPA rev 2.2', a new Caddy root per leg. Leg none: init helper exit 0 (init challenge 403 before the check-in, check-in OK 308 ms, provisioned 260 ms, tokenIssued true, config 409 in the format window (status1), format done after 4068 ms, config with the provisioning token without login, policy read back [] = requested []); integration exit 0: 15 files, 60 passed, 10 todo; disposable exit 0: 4 files, 10 passed (order wipe, master, reboot, shutdown); leak check clean (4 logs); down: no container and no volume of project hem-js left; 157 s. Leg all: init exit 0 (check-in 98 ms, provisioned 261 ms, format done 4071 ms, policy read back ['raw_ecdh_enabled','pubkey_in_search','pubkey_in_list'] = requested); integration 15 files, 60 passed, 10 todo; disposable 4 files, 10 passed; leak check clean; down clean; 157 s. Run PASSED. Gate: '[gate] target fwv \"Encedo nGINE FW v1.3.1-sim\"' once per project. Sweep: 2 non-test keys (TLS PrivateKey, TLS Certificate), compared equal at the end by device-policy.test.ts. Disposable findings (both legs): wipe acknowledged 155 ms, initialised false and clock unset within 0.2 s; self-test and attestation answer without Authorization; login challenge before the check-in 409 (D-03), init challenge 403; check-in OK; re-provisioning with the saved personalisation and policy, format 4.18 s, policy read back equal; user role user, master role master; self-test and attestation with a token afterwards; second provisioning HemDeviceStateError 409; master: configuration read, key list HemForbiddenError 403; API reboot: status again after 0.9 s with uptime 0 and clock unset, a key list then needed 1 login proof and 1 check-in (clock recovery); shutdown: the next status HemDeviceError 502 from the proxy (D-04). Earlier exploratory run 20261129T044538Z (before the ECDH policy branch): leg all green, leg none 5 failures (raw ECDH 403 without raw_ecdh_enabled) -> the ECDH branch above. REQ-TEST-011 host-name runs (hostname-20261129T050534Z, fresh module, policy all): EHEM_TEST_HOSTNAME unset -> passed (printed test.localhost), test.localhost -> passed, wrong.example -> failed (control); on the same module the disposable suite again 10 passed after the storage fix (d8625c0); leak check clean; down clean. Init helper on an initialised module: exit 1 'not a fresh module' with no check-in or init request, on both legs of the final run 20261129T052737Z (see below; `<leg>-reinit.log`). No hosted module, my.ence.do, physical device or hem.env was touched; the C SDK's stack (project hem-playground, volumes hem-playground_*) was neither running nor touched.\n\nFinal run after the review fixes (2026-11-29, run 20261129T052737Z, `npm run live:local -- --policy both` on commit 3a6dbf2, EHEM_PLAYGROUND_SOURCE = the local clone): same pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde878d1b, manager/sdk 612d14c86d34), module https://test.localhost:18443, fwv 'Encedo nGINE FW v1.3.1-sim', a new Caddy root per leg. Leg none: init helper exit 0, policy read back [] = requested []; the helper again on the initialised module exit 1 (refused: 'not a fresh module', after the version and status reads only); integration 15 files, 60 passed, 10 todo; disposable 4 files, 10 passed; leak check clean (5 logs, both passphrases); down: no container and no volume of hem-js left; 158 s. Leg all: init exit 0, policy read back ['raw_ecdh_enabled','pubkey_in_search','pubkey_in_list'] = requested; re-init exit 1 (refused); integration 15 files, 60 passed, 10 todo; disposable 4 files, 10 passed; leak check clean; down clean; 157 s. Run PASSED. Gate line once per project. The C SDK's stack was not running and its volumes were not touched.

Live tests marked todo for later steps (itLater; to be empty by STEP-M4A-290; a todo carries no `verifies:` tag, only a comment naming the REQ and the step, so the trace matrix never counts it - the step that turns it back into it() restores the tag): cipher.test.ts AES256-ECB round-trip, AES256-GCM round-trip, GCM altered tag / other AAD (STEP-M4A-150: ECB removed, 12-byte GCM IV); ecdh.test.ts agreed-key encrypt/decrypt (STEP-M4A-150); keys-m2.test.ts label/description update and unknown-key update (STEP-M4A-110), duplicate import 409 (STEP-M4A-100); keys.test.ts second delete 404 (STEP-M4A-100); signatures.test.ts P-256 DER signature (STEP-M4A-140); keys-secp-mode.test.ts SECP256R1 derive target (STEP-M4A-120). Handed over by 030: signatures/pqc verify true/false and unknown-KID cases passed on both legs; HMAC verify with an asymmetric KID gave HemNotFoundError 404 (row D-10). Handed over by 040: no HemValidationError in any log of the baseline; every 400 is a deliberate probe (REQ-API-018 box 4 ticked). Handed over by 050: the init helper showed the 403 before check-in, tokenIssued with the cached system:config token, the 409 of the format window and the policy read back on both legs; csr is 'none' because the helper does not ask for gen_csr (the DER csr was shown by STEP-M4A-050's smoke test).\n\nREQ-TEST-011 review of every live file: fixed - reach.test.ts (fwv 1.2.2 pin, IPv4-only address, port 443 for the certificate read, Node roots as the explicit CA list), keys-secp-mode.test.ts (the 1.2.2 derive record), device-policy.test.ts (protected labels of one unit -> same-run listing), 10-wipe-reinit.test.ts (storage settings only when the module reports them); justified - login-session.test.ts (the 8 h is the library's requested lifetime, the drift bound follows a check-in), keys.test.ts (paging over its own keys), config-logger.test.ts (optional and build fields by presence only), checkin-health.test.ts (backend status OK), pqc / cipher / crypto / errors / ecdh / signatures (own EHEMTEST keys only), attended power-cycle.test.ts (health within 31 s: the self-test wait of at most 30 s, OAS 48; attended, physical unit), attended mobile-approval / browser / parallel / broker-drift (attended, M4B), disposable reboot (no reboot-time bound) and shutdown (simulator 502 accepted only on -sim, D-04).\n\nDeviations from the step text (recorded in tests/README.md too): the module is https://test.localhost:18443, not https://test.localhost; Caddy is published on 127.0.0.1:18443 and [::1]:18443 (on this host test.localhost resolves to ::1 only and Node does not fall back to IPv4), not 127.0.0.1:443; the port check admits exactly 127.0.0.1 and ::1; the 'another project holds 127.0.0.1:443' check is a check of the chosen port (published by any container, or listened on); Compose project hem-js as planned; the app image renamed. 'up' refuses an existing hem-js stack instead of reusing it (a run needs a fresh module) and removes stale hem-js volumes. EHEM_PLAYGROUND_PORT / EHEM_PLAYGROUND_SOURCE are new script variables kept by live-local.sh.\n\nDecisions taken (conservative, under the standing approval; on the STEP-M4A-290 review list): (1) host / port / loopback-pair as above; REQ-TEST-007 box 2 left unticked, because its text (and the REQ-TEST-007 / REQ-BUILD-008 statements) says '127.0.0.1' and 'https://test.localhost' - the user decides the wording; (2) the raw-ECDH live tests assert the policy branch now (REQ-TEST-014) rather than waiting for STEP-M4A-160; (3) the policy is read from the raw configuration reply until DeviceConfig.policy (STEP-M4A-080); (4) behaviour of later steps is a todo (itLater) with the body kept; (5) globalSetup per project; DeviceSequencer orders all device files by path; (6) a shut-down module's 502 through the proxy is accepted only on the simulator (D-04); (7) the init helper does not ask for gen_csr.\n\nREQ boxes ticked (revision bumped): REQ-AUTH-010 live master box (rev 7); REQ-AUTH-021 live box (rev 5); REQ-AUTH-022 live box (rev 5); REQ-AUTH-031 live box (rev 3); REQ-OPS-005 both live boxes (rev 6); REQ-SYS-016 live wipe box (rev 4); REQ-NET-012 live box (rev 9); REQ-BUILD-008 init-helper box (rev 2); REQ-TEST-004 boxes 1, 2, 7 (rev 6); REQ-TEST-007 boxes 1, 3, 4, 5 (rev 2; box 2 not ticked, see decision 1); REQ-TEST-008 all three (rev 2); REQ-TEST-010 boxes 1, 2, 3, 5 (rev 2); REQ-TEST-011 boxes 1-4 (rev 2); REQ-TEST-012 boxes 1-4, 6 (rev 2); REQ-TEST-014 box 1 (rev 2); REQ-TEST-015 box 2 (rev 2); REQ-TEST-016 boxes 1-3 (rev 2); REQ-API-018 box 4 (handed over by 040; rev 3). Not ticked: REQ-SYS-017 live box (self-test and attestation shown both ways; random bytes waits for STEP-M4A-170) and its operation-list unit box; REQ-OPS-023 (HPKE is bound in STEP-M4A-190; its ED25519 row comes with it); REQ-TEST-004 box 6 (scripts/m3b-cycle.mjs still allowed, open user decision of STEP-M4A-050); REQ-TEST-012 box 5 and REQ-TEST-015 boxes 1 and 3 (need live.yml, STEP-M4A-280 / the M4A gate); REQ-TEST-014 boxes 2-3 (list/search public-key tests of STEP-M4A-130; the both-legs gate run of STEP-M4A-290 - the baseline already passed both legs); REQ-TEST-009 box 3 (review at the M4B gate); REQ-BUILD-008 other boxes (STEP-M4A-280/290, M4B); the (M4B) boxes. REQ-AUTH-001, REQ-AUTH-003, REQ-NET-002, REQ-TEST-003, REQ-TEST-006: no open box (tags only).\n\nOpen items: (a) the trace scanner does not scan scripts/, although REQUIREMENTS-MANAGEMENT.md §4.2 and ARCHITECTURE.md §9 say the virtual-HEM tooling under scripts/ is scanned; the implements tags in scripts/ are therefore not counted, and for REQ-TEST-015 and REQ-BUILD-008 they are the only code tags, so the trace matrix shows no code for them until the scanner is fixed (REQ-TEST-007, -008, -012, -014 also have tags elsewhere); (b) whether REQ-TEST-007 / REQ-BUILD-008 should say 'loopback only (127.0.0.1 and ::1), on a dedicated port' instead of '127.0.0.1' and 'https://test.localhost' (REQ-TEST-007 box 2 open until then); (c) the per-run api.encedo.com traffic (about 6 check-ins per leg: init, re-init, reboot recovery, check-in tests, login-session sync); (d) trace matrix regenerated at the done move (with the scanner gap of (a)). All open items and decisions (1)-(7) are on the STEP-M4A-290 review list."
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
- [x] Pin file, `playground.sh`, `live-local.sh`, init helper and `npm run test:disposable` / `live:local` committed; the scripts work on this machine.
- [x] Unit (node): guard vectors of REQ-TEST-008, REQ-TEST-010 and REQ-TEST-012; the global-setup order with spies on `node:https`, `node:http`, `node:dns` and `fetch` recording no call before a refusal; `device-env.ts` vectors for the new variables.
- [x] Init helper: both legs initialise a fresh module and read the policy back; an initialised module is refused (exit 1), a non-loopback or hosted URL is refused before any request (exit 2).
- [x] `docs/FW-1.3.1-DIFFERENCES.md` and `tests/README.md` exist; the skip/row cross-check passes.
- [x] Baseline run log of both legs (pin commit, policy read back, results, leak check clean) quoted in the evidence.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
