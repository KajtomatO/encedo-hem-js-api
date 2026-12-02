---
id: REQ-TEST-007
title: Unattended live runs use a fresh local virtual HEM started for the run
status: verified
priority: must
revision: 4
source: user decision 2026-11-29 (standing approval; decisions 4 and 5 — M4A live runs on a local disposable hem-playground module run by Docker Compose, a fresh module per run, contact with api.encedo.com allowed); https://github.com/encedo/hem-playground (reference commit f475f49, reporting "Encedo nGINE FW v1.3.1-sim"); ref/api/hem-api-1.3.1.yaml (OAS 863-866 auth/init needs a set clock, 1800-1812 check-in in any state, 157-166 the busy window after init); https://github.com/KajtomatO/encedo-hem-c-api (the same target for its 2.0.0)
depends_on: ["REQ-TEST-003", "REQ-TEST-004"]
supersedes: REQ-TEST-005
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones", "ARCHITECTURE.md#1-decisions-fixed"]
---

# Unattended live runs use a fresh local virtual HEM started for the run

An unattended local live run SHALL target a hem-playground module that a
committed repository script started for that run on this machine's
loopback, with its own Compose project and fresh volumes, and stopped and
removed afterwards.

- **The module:** hem-playground (https://github.com/encedo/hem-playground)
  at the commit of REQ-TEST-015, started by Docker Compose under a project
  name of this repository's own, so that its volumes are separate from any
  other checkout's; its ports are published on `127.0.0.1` only; it is
  reached as `https://test.localhost` (the module the playground seeds at
  start).
- **Trust:** the playground's TLS front end signs with a local root that
  is new with every fresh volume. The script copies that root out of the
  container into a git-ignored file and the run passes it as
  `EHEM_TEST_CACERT` (the README's custom-trust path); `EHEM_TEST_INSECURE`
  is never used for the module.
- **Init:** a fresh module is not initialised and has no clock; `auth/init`
  answers 403 until a check-in has set it [OAS] 863-866, and a check-in
  works in any state [OAS] 1800-1812. The init helper of REQ-TEST-012
  checks in, initialises with the run's policy (REQ-TEST-014) and a
  generated passphrase, and waits until the post-init disk format has
  ended (every other endpoint answers 409 while it runs, [OAS] 157-166).
- **What a run may do** to its own module: every operation of the
  integration suite, unattended; the disposable suite (REQ-TEST-004) behind
  the guard of REQ-TEST-012; contact with `api.encedo.com` for check-in and
  for the approval broker (user decision 2026-11-29).
- **Environment:** the run starts from a clean environment: no inherited
  `EHEM_*` variable and no sourced `hem.env`, so that it cannot be aimed at
  another device by accident.
- **Not the contract:** the module is a test vehicle; where it answers
  differently from the vendored reference, the difference is logged
  (REQ-TEST-016) and settled on the physical unit (REQ-TEST-009).

**Rationale:** The release candidate of 1.0.0 is cut at the M4A gate on
the strength of live runs on a virtual HEM rather than hardware (user
decision 2026-11-29). A module started for the run on this machine is
nobody else's device: the suite can run unattended, the policy branches
can be covered by initialising it twice, and the disruptive operations can
be exercised there (REQ-TEST-004). A fresh module per run makes the
results independent of earlier runs. The C client of the same API uses the
same target for its port to firmware 1.3.1 [C-SDK]. Introduced in M4;
successor of REQ-TEST-005 for the virtual HEM (the physical unit:
REQ-TEST-009). Approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The repository has a script that brings a fresh module up (checkout
      at the pinned commit, own Compose project, fresh volumes), exports
      the root certificate to a git-ignored file, and brings it down again
      with its volumes removed; `tests/README.md` documents it. — STEP-M4A-060 (2026-11-29): `scripts/playground.sh up|down|reset|root|status` (pin checkout, Compose project `hem-js`, fresh volumes, `tmp/playground/caddy-root.crt`, `down -v`), documented in `tests/README.md`.
- [ ] The script refuses to start when the Compose model publishes a port
      on any address other than `127.0.0.1` (unit test over the script's
      check, or a run log in the step evidence). — Not ticked by STEP-M4A-060 (2026-11-29): `scripts/compose-ports-check.mjs` runs on `docker compose config` before build and start (vectors in `tests/unit/live-scripts.node.test.ts`), but it admits 127.0.0.1 **and ::1**: on the dev host `test.localhost` resolves to ::1 only, so Caddy is published on both loopback addresses, on port 18443 (`https://test.localhost:18443`). The code does not meet this text as written; the wording (loopback 127.0.0.1 and ::1, a dedicated port) awaits the user's decision on the STEP-M4A-290 review list.
- [x] The script clears every `EHEM_*` variable it did not set before it
      starts a suite (unit test of the environment it builds). — STEP-M4A-060 (2026-11-29): `scripts/live-local.sh` removes every inherited `EHEM_*`, `VIRTUAL_*` and `NODE_EXTRA_CA_CERTS`; `tests/unit/live-scripts.node.test.ts` runs `--print-env` under a polluted environment and checks the exact variables of each step.
- [x] A local run of the integration suite against a fresh module,
      initialised by the helper, passes, with the module's `fwv` and the
      playground commit in the run log (STEP-M4A-060 baseline; final run
      at the M4A gate). — Final run STEP-M4A-290 (2026-11-30): gate run 20261130T025205Z on 061df80 (version 1.0.0-rc.1), re-run 20261130T032432Z on the final candidate commit 791813a with the same results, hem-playground f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), both legs PASSED, integration 170 passed and disposable 42 passed / 2 skipped per leg, no `todo`, module fwv "Encedo nGINE FW v1.3.1-sim" and the playground commit in the run log; "down: no container and no volume of project hem-js left" after each leg. STEP-M4A-060 (2026-11-29): baseline run 20261129T045940Z, hem-playground f475f49, both policy legs: 60 passed and 10 todo (later steps) on each leg, module fwv "Encedo nGINE FW v1.3.1-sim" and commit f475f49f0d85c915977a7e0544720f994b75ea17 in the run log; the final run is the M4A gate.
- [x] After the run the module's containers and volumes are gone (run log). — STEP-M4A-060 (2026-11-29): baseline run 20261129T045940Z, hem-playground f475f49, both policy legs: "down: no container and no volume of project hem-js left" after each leg.
