---
id: STEP-M4A-280
title: "CI live job on a self-hosted virtual HEM: workflow_dispatch and v* tags, policy matrix, pinned hem-playground commit, logs checked for the passphrase"
milestone: M4A
implements: ["REQ-OPS-010", "REQ-BUILD-005", "REQ-BUILD-008", "REQ-TEST-003", "REQ-TEST-004", "REQ-TEST-012", "REQ-TEST-014", "REQ-TEST-015"]
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#81-the-virtual-hem-tier-m4-onwards", "ARCHITECTURE.md#1-decisions-fixed"]
depends_on: ["STEP-M4A-060"]
evidence:
  commits: []
  tests: []
  notes: null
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
- [ ] `live.yml` committed; its text test and `ci.node.test.ts` pass.
- [ ] Local replay of both legs passes with a clean leak check (log quoted in the evidence).
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live: the local replay of the workflow's steps passes on both policy legs (`npm run test:integration` and `npm run test:disposable` on fresh modules); the GitHub-hosted run is first evidenced at the RC tag push (STEP-M4A-290).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
