---
id: STEP-M4A-280
title: "CI live job on a self-hosted virtual HEM: workflow_dispatch and v* tags, policy matrix, pinned hem-playground commit, logs checked for the passphrase"
milestone: M4A
implements: ["REQ-OPS-010", "REQ-BUILD-005", "REQ-BUILD-008", "REQ-TEST-003", "REQ-TEST-004", "REQ-TEST-012", "REQ-TEST-014", "REQ-TEST-015"]
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#81-the-virtual-hem-tier-m4-onwards", "ARCHITECTURE.md#1-decisions-fixed"]
depends_on: ["STEP-M4A-060"]
evidence:
  commits: ["2f98a15", "6583539", "21ba00e"]
  tests: ["verifies: REQ-BUILD-008, REQ-BUILD-005, REQ-TEST-003, REQ-TEST-004, REQ-TEST-012, REQ-TEST-014, REQ-TEST-015, REQ-OPS-010, REQ-API-009 (tests/unit/live-workflow.node.test.ts: 32 tests over live.yml read structurally and as text, the YAML-subset reader and its refusals, the replay's expressions, command files and hosts stand-in)", "verifies: REQ-BUILD-008, REQ-TEST-007, REQ-TEST-015 (tests/unit/live-scripts.node.test.ts: --only 127.0.0.1 rule and CLI exit codes, network_mode host refused, the pin read by live.yml and no ref of its own in any harness file, URL for port 443, the loopback-mode refusal, the data key)", "tests/unit/ci.node.test.ts unchanged and passing (ci.yml untouched)", "npm run check: 183 files, 7289 passed, 2 skipped (Node 24 and Chromium), 2026-11-30", "static: actionlint 1.7.7 (rhysd/actionlint container) clean on live.yml and ci.yml; scripts/workflow-yaml.mjs output equal to PyYAML 6.0.1 (BaseLoader) on live.yml, ci.yml and release.yml", "live: npm run live:replay -- --policy both, run 20261130T012459Z of 21ba00e, PASSED (both legs: integration 26 files / 170 passed, disposable 12 files / 42 passed, 2 skipped; leak check clean)", "live: npm run live:local -- --policy both, run 20261130T013755Z, PASSED (both legs, same counts, leak check clean)"]
  notes: "Implementation (2026-11-30): `.github/workflows/live.yml` — `on: push: tags: ['v*']` and `workflow_dispatch`; `permissions: contents: read`; `concurrency: live-${{ github.ref }}` (no cancel); one job `live` on `ubuntu-24.04`, `timeout-minutes: 45`, matrix `policy: [none, all]`, `fail-fast: false`, `shell: bash`; job env LEG, EHEM_PLAYGROUND_PORT=443, EHEM_PLAYGROUND_LOOPBACK=127.0.0.1, EHEM_TEST_URL=https://test.localhost, EHEM_TEST_CACERT (Caddy root under the workspace), EHEM_TEST_PACE_MS=150. Steps: checkout (persist-credentials false); the pin read from scripts/hem-playground.pin (40 hex or fail) into an output; actions/checkout of encedo/hem-playground at that output into tmp/hem-playground (persist-credentials false; scripts/playground.sh then verifies HEAD against the pin and inits manager + manager/sdk over HTTPS); setup-node 24; npm ci && npm run build; passphrases into 0600 files under $RUNNER_TEMP/live-pass, ::add-mask::; `127.0.0.1 test.localhost` to /etc/hosts with a loopback-only resolution check; scripts/playground.sh up (IPv4 override, port check --only 127.0.0.1, .env with session secret, PG_DATA_KEY and attestation pair); the init helper with EHEM_TEST_DISPOSABLE=1 and the leg's policy, then again (must exit 1 'not a fresh module'); test:integration, then test:disposable (EHEM_TEST_DISPOSABLE=1), both `if: ${{ !cancelled() && steps.init.outcome == 'success' }}`, output tee'd to $RUNNER_TEMP/live-logs; the leak check (grep -F -f, both passphrases, every log) before upload-artifact (live-logs-<policy>, *.log only, 7 days, skipped unless the leak step succeeded); job summary (commit, submodules, published address, image ids and RepoDigests, app base image from the plain build log, policy read back, counts, leak line, step times); `scripts/playground.sh down` + passphrase directory removal under always(). Header lists the outbound hosts. Harness changes: scripts/playground.sh EHEM_PLAYGROUND_LOOPBACK (both | 127.0.0.1), URL without :443, PG_DATA_KEY, `--progress plain` build log with the resolved base image, `digests` command; scripts/playground.compose.ipv4.yaml; scripts/compose-ports-check.mjs `--only` and the network_mode host refusal. Replay: scripts/live-replay.mjs (npm run live:replay) runs the committed live.yml per leg on a fresh clone of HEAD: run steps with bash --noprofile --norc -eo pipefail, if: (status functions, steps.*.outcome), env:, GITHUB_OUTPUT/ENV/STEP_SUMMARY/PATH, ::add-mask::; stand-ins for checkout, setup-node, upload-artifact; clean environment; refuses port 443 and a URL the guards refuse; scripts/workflow-yaml.mjs is the YAML-subset reader shared with the unit test; scripts/replay-hosts.mjs stands in for the runner's /etc/hosts line in Node. Live (2026-11-30), hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde878d1b816d5a02736b7c4c67da8477b3f9, manager/sdk 612d14c86d346dd9b9c7ab3ef5c3f35589c4aa4f), fwv 'Encedo nGINE FW v1.3.1-sim': first replay 20261130T010733Z of 6583539 FAILED on both legs with one test, tests/integration/reach.test.ts 'answers by IP address …' (ECONNREFUSED ::1:18443): without the runner's hosts line the dev host answers test.localhost with ::1 first and that test uses the first address, while nothing is published on ::1 in the job's IPv4 mode; the rest of both legs passed, and the summary's digests were empty (`join` on RepoDigests). Fixed in 21ba00e (scripts/replay-hosts.mjs preloaded after the hosts step; `{{json .RepoDigests}}`). Replay 20261130T012459Z of 21ba00e PASSED: leg none 380 s (module 4 s, init 6 s, integration 26 files / 170 passed 287 s, disposable 12 files / 42 passed, 2 skipped 78 s), leg all 382 s (5 s, 5 s, 170 passed 290 s, 42 passed / 2 skipped 78 s); policy read back [] and [raw_ecdh_enabled, pubkey_in_search, pubkey_in_list]; reinit refused on both; summary lines 'published on loopback only (127.0.0.1): caddy 127.0.0.1:18443->443' and 'leak check clean (5 logs, both passphrases, fixed-string)' on both legs; images caddy:2.10-alpine sha256:4c6e91c6ed0e…, redis:7.4-alpine sha256:7f7d30b7fdd0…, app base docker.io/library/node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5; artifacts live-logs-none / live-logs-all with the five logs only; no masked value in the console logs or artifacts; no container or volume of project hem-js left. Declared replay differences: port 18443 (job 443), no /etc/hosts write, clone from the local hem-playground clone (EHEM_PLAYGROUND_SOURCE). The 2 skipped disposable tests are D-25 and D-27 (15-tls-import-recovery). Local harness after the playground.sh changes: npm run live:local -- --policy both, run 20261130T013755Z PASSED (377 s / 380 s, same counts, leak check clean). GitHub-hosted run: none yet (never pushed; a manual run needs the file on main) — first at the v1.0.0-rc.1 push (STEP-M4A-290). REQ boxes ticked (revision bumped): REQ-BUILD-008 rev 3 (boxes 1, 2, 4, 7), REQ-TEST-015 rev 3 (box 1); REQ-TEST-012 rev 3 (box 5 annotated as partial: local script and replay; the CI run comes at STEP-M4A-290). Not ticked: REQ-BUILD-008 box 3 (RC push), box 5 (whether release.yml waits for live.yml: user decision, the two run independently), box 6 (pin review, STEP-M4B-020); REQ-TEST-015 boxes 3-4 (gate run log, release pin); REQ-TEST-014 box 3 (STEP-M4A-290); REQ-TEST-004 box 6 (m3b-cycle decision); REQ-BUILD-005, REQ-TEST-003 already complete; REQ-OPS-010 only (M4B) open. Surface: npm run surface:update — tests/surface/public-api.txt unchanged (no library change), so no migration-notes item; CHANGELOG Unreleased 'CI — live job on a virtual HEM'; tests/README.md 'The live job in CI' section. Trace matrix not regenerated in this pass (reviewers next). Decisions (standing approval; appended to the STEP-M4A-290 review list): conservative 127.0.0.1-only publication in CI as REQ-BUILD-008 is written, while the local harness keeps 127.0.0.1 + ::1 pending the STEP-M4A-060 wording item; the hosts check tolerates a synthesised ::1 but no other address; NODE_EXTRA_CA_CERTS left unset (EHEM_TEST_CACERT the only anchor, so reach.test's default-trust refusal runs); ubuntu-24.04, @v4 actions, 45 min, non-cancelling concurrency, port 443 on the runner; PG_DATA_KEY in every generated .env; release.yml independent of live.yml; the evidence is a replay of the committed file by a small runner with a YAML-subset reader instead of a YAML dependency or `act`. Observed: on the dev host Node does connect to 127.0.0.1 after a refused ::1 (contrary to the STEP-M4A-060 README paragraph, which held for a ::1-only answer)."
reopened: []
cancelled: null
---

**Goal:** `.github/workflows/live.yml` runs the integration and disposable suites on Linux for both policy legs against a fresh hem-playground module it starts on the runner's loopback at the pinned commit, on `workflow_dispatch` and `v*` tags only; `ci.yml` stays unit-only; a unit test holds the workflow to its rules and a local replay of the workflow passes.

**Notes:**
- Shape per REQ-BUILD-008: `on: push: tags: ['v*']` and
  `workflow_dispatch`; `permissions: contents: read`; a concurrency group;
  `ubuntu-24.04`; matrix `policy: [none, all]`, `fail-fast: false`;
  hem-playground checked out at the commit of `scripts/hem-playground.pin`
  (REQ-TEST-015) with `persist-credentials: false`, the `manager`
  submodule over HTTPS; the job stops when `docker compose config`
  publishes a port on anything but `127.0.0.1`; `.env` generated in the
  job (session secret, data key, a self-signed attestation pair);
  `127.0.0.1 test.localhost` added to `/etc/hosts`; Caddy's root taken
  from the container as `EHEM_TEST_CACERT` (and `NODE_EXTRA_CA_CERTS`);
  `npm ci && npm run build`; passphrases generated into 0600 files under
  `$RUNNER_TEMP`, masked, never in `$GITHUB_ENV` or an artifact; the init
  helper with `EHEM_TEST_DISPOSABLE=1` (REQ-TEST-012); `test:integration`,
  then `test:disposable` (each runs when the one before failed); a
  fixed-string leak check of the logs before any upload, the upload
  skipped on a hit; logs only, short retention; the commit, image digests
  and timings in the job summary; `docker compose down -v` and file
  removal in an `always()` step. The hosted modules are never configured
  (the harness refuses them).
- `ci.yml` untouched; `tests/unit/ci.node.test.ts` (REQ-BUILD-005, no
  integration test, no `env:`) still passes. New
  `tests/unit/live-workflow.node.test.ts` reads `live.yml` as text:
  triggers, permissions, no `secrets.`, a loopback `EHEM_TEST_URL` only,
  the pin read from the pin file, the 127.0.0.1 assertion, the leak check
  before the upload, the upload path.
- REQ-TEST-014 / REQ-OPS-010: the policy-gated tests (raw ECDH, `/pubkey`,
  `return_pubkey`) assert their branch per leg in CI as locally.
- GitHub offers a manual run only for a workflow on the default branch;
  `main` gets it only with a release, so the first CI evidence is the push
  of `v1.0.0-rc.1` (STEP-M4A-290). Until then a local replay
  (`scripts/live-local.sh --policy both` with a fresh clone, the same
  steps) is the evidence; the outbound hosts (github.com, registries,
  npm, `api.encedo.com`) are listed in the workflow header. Size M.

**Definition of done**
- [x] `live.yml` committed; its text test and `ci.node.test.ts` pass.
- [x] Local replay of both legs passes with a clean leak check (log quoted in the evidence).
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live: the local replay of the workflow's steps passes on both policy legs (`npm run test:integration` and `npm run test:disposable` on fresh modules); the GitHub-hosted run is first evidenced at the RC tag push (STEP-M4A-290).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
