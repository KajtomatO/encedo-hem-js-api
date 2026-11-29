---
id: REQ-TEST-007
title: Unattended live runs use a fresh local virtual HEM started for the run
status: approved
priority: must
revision: 1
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
- [ ] The repository has a script that brings a fresh module up (checkout
      at the pinned commit, own Compose project, fresh volumes), exports
      the root certificate to a git-ignored file, and brings it down again
      with its volumes removed; `tests/README.md` documents it.
- [ ] The script refuses to start when the Compose model publishes a port
      on any address other than `127.0.0.1` (unit test over the script's
      check, or a run log in the step evidence).
- [ ] The script clears every `EHEM_*` variable it did not set before it
      starts a suite (unit test of the environment it builds).
- [ ] A local run of the integration suite against a fresh module,
      initialised by the helper, passes, with the module's `fwv` and the
      playground commit in the run log (STEP-M4A-060 baseline; final run
      at the M4A gate).
- [ ] After the run the module's containers and volumes are gone (run log).
