---
id: REQ-BUILD-008
title: Live CI job against a virtual HEM the job starts itself
status: approved
priority: must
revision: 2
source: "user decision 2026-11-29 (standing approval; decisions 4–6: unattended live runs on a local disposable hem-playground module in M4A, a fresh self-hosted module per CI job on Linux with the policy matrix 0x0 / 0x7, disruptive tests only against the job's own loopback module behind EHEM_TEST_DISPOSABLE=1, api.encedo.com contact allowed, the hosted *.playground.ence.do modules never a target, the live job on workflow_dispatch and v* tags only, hem-playground pinned before the M4B gate, reference commit f475f49 until then); ref/api/hem-api-1.3.1.yaml (OAS 380-384 device policy, 863-905 auth/init needs a set clock); https://github.com/encedo/hem-playground; https://github.com/KajtomatO/encedo-hem-c-api (the same job shape, prototyped and replayed locally for its 2.0.0)"
depends_on: ["REQ-BUILD-005", "REQ-BUILD-007", "REQ-TEST-003", "REQ-TEST-004", "REQ-API-009"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones", "ARCHITECTURE.md#1-decisions-fixed"]
---

# Live CI job against a virtual HEM the job starts itself

On `workflow_dispatch` and on pushes of `v*` tags only, a CI workflow SHALL
run the live suites on Linux once per device policy — none, and
`raw_ecdh_enabled` + `pubkey_in_search` + `pubkey_in_list` — each leg
against a fresh hem-playground module it starts on the runner's loopback at
a pinned commit and initialises itself with a generated passphrase.

- **Placement:** a workflow of its own, `.github/workflows/live.yml`, so
  that `ci.yml` stays the unit-only workflow of REQ-BUILD-005 and its
  check stays as it is (a decision taken under user decision 2026-11-29,
  standing approval). GitHub offers a manual run only for a workflow
  present on the default branch (docs.github.com, "Manually running a
  workflow"), and `main` receives it only with a release, so the first CI
  evidence is the push of the tag `v1.0.0-rc.1`; a tag push runs the
  tagged commit's workflow.
- **The module:** hem-playground checked out at a full 40-hex commit
  without persisted credentials — f475f49f0d85c915977a7e0544720f994b75ea17,
  which reports `Encedo nGINE FW v1.3.1-sim`, until a step changes it; the
  job refuses to start when the Compose model publishes any port on an
  address other than `127.0.0.1`; its `.env` (session secret, data key, a
  self-signed attestation pair) is generated in the job; the module is
  reached as `https://test.localhost` (an `/etc/hosts` line to
  `127.0.0.1`) with Caddy's local root, taken from the container, as the
  only extra trust anchor; `docker compose down -v` and the removal of the
  generated files run in an `always()` step. The commit, the resolved image
  digests and the time of each leg go to the job summary.
- **The init:** a fresh module has no clock and refuses `auth/init` with
  403 until one is set [OAS] 863-905, so the committed init helper checks
  in through `api.encedo.com`, initialises with the leg's policy
  [OAS] 380-384, waits for the post-init disk format and reads the policy
  back; it runs only with `EHEM_TEST_DISPOSABLE=1` and a parsed loopback
  host and refuses an initialised module. The passphrases are generated in
  the job into 0600 files under `$RUNNER_TEMP`, masked, and never written
  to `$GITHUB_ENV` or to an artifact.
- **The suites**, one attempt per test, each step running even when the one
  before failed: the integration suite, then the disposable suite (wipe,
  re-init, reboot, defrag, upgrade on the job's own module) last.
- **Secrets and logs:** no repository secret and no device credential; the
  job has `permissions: contents: read`; before any upload a step searches
  the suite logs for the generated passphrases (fixed-string match) and
  fails the job without uploading on a hit; only the suite logs are
  uploaded, with a short retention.
- **Targets:** the job talks to its own module only; the hosted
  `*.playground.ence.do` modules are refused by the harness by default and
  never configured here. Other outbound hosts: github.com, the container
  registries and package mirrors, the npm registry and `api.encedo.com`
  (user decision 2026-11-29).

**Rationale:** The release candidate of 1.0.0 is cut at the M4A gate on the
strength of live runs against a virtual HEM rather than hardware (user
decision 2026-11-29), so those runs must be reproducible by anyone from a
clean checkout, not only on the dev host. A module the job creates and
throws away is nobody else's device, so the tests that the brief keeps away
from a real device — init, wipe, reboot, upgrade — can run unattended there
and only there, and the two policy legs cover both branches of the
policy-gated behaviour (raw ECDH, public keys in search and list). Ordinary
pushes and pull requests stay unit-only and cheap. The hosted playground
module is a shared service and is never a test target. The C client of the
same API prototyped this job shape for its firmware 1.3.1 release and
replayed it locally, both policies green [C-SDK]; this repo's job has yet
to run on GitHub-hosted runners. hem-playground is pinned so a run is
repeatable; the pin is reviewed before the release gate (user note
2026-11-29). Introduced in M4.

**Acceptance criteria:**
- [ ] A unit test in the style of `tests/unit/ci.node.test.ts` checks
      `live.yml`: triggers `workflow_dispatch` and `push` of tags `v*`
      only; a Linux `runs-on`; the policy matrix with both legs and
      `fail-fast: false`; the hem-playground `ref` a 40-hex commit;
      `permissions: contents: read`; no `secrets.` reference; the
      integration step before the disposable step, `EHEM_TEST_DISPOSABLE`
      only on the init and disposable steps; the leak check before the
      upload; the teardown under `always()`.
- [ ] `ci.yml` and its check are unchanged: pushes and pull requests run
      no live test (REQ-BUILD-005).
- [x] The init helper, on a fresh local module, checks in, initialises with
      the given policy, waits for the format and reads the policy back
      (exit 0); on an initialised module, a non-loopback host or without
      `EHEM_TEST_DISPOSABLE=1` it exits non-zero without an init; its
      output carries no passphrase. — STEP-M4A-060 (2026-11-29): `scripts/playground-init.mjs` (baseline run 20261129T045940Z, hem-playground f475f49, both policy legs): exit 0 with check-in, provisioning, format wait and policy read back on both legs; exit 1 "not a fresh module" on an initialised module, with no check-in or init request (final run 20261129T052737Z, both legs: `scripts/live-local.sh` runs the helper a second time on each leg's initialised module and fails the leg otherwise; `tests/unit/live-scripts.node.test.ts`); exit 2 for a non-loopback host, without the opt-in and for a hosted module, before any network use (`tests/unit/live-guards.node.test.ts`, network spy preloaded); the leak check found neither passphrase in its log.
- [ ] A local replay of the committed job on the dev host — fresh clone of
      hem-playground at the pinned commit, a fresh module per policy, both
      legs green on both suites, leak check clean — with per-suite results
      and timings recorded (STEP-M4A-280).
- [ ] The push of `v1.0.0-rc.1` runs both legs green; the run id, per-leg
      times, the leak-check lines, the playground commit and the image
      digests are recorded (STEP-M4A-290).
- [ ] Whether the release workflow on a tag waits for this job is decided
      by the user and recorded; until then the two run independently.
- [ ] Before the release gate the playground pin is reviewed and set to a
      recorded commit or tag, and the local harness uses the same pin
      (STEP-M4B-020).
- [ ] `tests/README.md` documents the job: triggers, what it contacts, what
      it uploads, and how to replay it locally.
