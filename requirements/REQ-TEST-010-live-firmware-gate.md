---
id: REQ-TEST-010
title: The live suites refuse a target whose firmware is not 1.3.x
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (standing approval; decision 2 — firmware 1.3.x only); ref/api/hem-api-1.3.1.yaml (OAS 1622-1634 version needs no token and works in any state and over plain HTTP, 10145-10147 `fwv`, 14 the firmware name); https://github.com/KajtomatO/encedo-hem-c-api (the same gate and vectors for its 2.0.0)
depends_on: ["REQ-TEST-003", "REQ-TEST-008", "REQ-SYS-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones"]
---

# The live suites refuse a target whose firmware is not 1.3.x

When `EHEM_TEST_URL` is set, the global setup of the device projects
SHALL read `GET /api/system/version` before any other device request and
fail the run, naming the reported `fwv` and the required 1.3.x, when that
string carries no version 1.3.<n>, unless `EHEM_TEST_ANY_FIRMWARE=1` is
set.

- **Order:** `EHEM_TEST_URL` unset → nothing (REQ-TEST-003); then the
  hosted-module refusal (REQ-TEST-008); then this gate; then the key sweep
  (REQ-TEST-006). The integration, attended and disposable projects share
  the global setup, so all three are gated.
- **The probe:** one `system.version()` on a client with the trust the
  environment asks for, `clockRecovery: false` and no check-in relay, so
  that a TLS failure stays a failure and never becomes a check-in. The
  version call needs no token and answers in any device state and over
  plain HTTP [OAS] 1622-1634.
- **The rule** (a pure function in the test support): the last
  `v<major>.<minor>.<patch>` token of `fwv`, optionally followed by a
  `-suffix`, has major 1 and minor 3. `fwv` is the firmware footer name,
  for example `Encedo nGINE FW v1.3.1` [OAS] 10145-10147, with build
  suffixes such as `-DIAG` or the virtual HEM's `-sim`. The gate is
  stricter than the library's compatibility check (REQ-SYS-033, which
  accepts later minors): a later minor is a contract this suite has not
  been checked against.
- **A failed probe** (unreachable, TLS failure, malformed reply) also fails
  the run, with the error: a configured but unusable target is a failure,
  not a skip.
- **Override:** `EHEM_TEST_ANY_FIRMWARE=1` (exactly `1`) writes a line to
  stderr saying the gate is off and sends no probe.

**Rationale:** From 1.0.0 the library speaks firmware 1.3.x only (user
decision 2026-11-29). Against another firmware most live tests fail for
reasons that say nothing about the library, and some create and delete
keys on a device that is out of scope — the physical unit stays on 1.2.2
until the user upgrades it at M4B. The developer's shared `hem.env` names
that unit, so until then the gate's one unauthenticated, read-only version
request is the only request a mis-aimed run sends to it. A failure rather
than a skip, so that a wrong target turns the run red instead of green
with skips. The C client of the same API uses the same gate and vectors
[C-SDK]. Introduced in M4. Approved: user decision 2026-11-29 (standing
approval).

**Acceptance criteria:**
- [x] Unit (node): the rule accepts `Encedo nGINE FW v1.3.0`, `… v1.3.1`,
      `… v1.3.1-sim`, `… v1.3.2-sim`, `… v1.3.1-DIAG-DEBUG` and refuses
      `… v1.2.2-DIAG`, `… v1.4.0`, `… v1.30.0`, `… v11.3.1`, `v1.3`,
      `v1.3.1.4`, `''` and `garbage`. — STEP-M4A-060 (2026-11-29): `firmwareIs13x` in `tests/support/target-guard.ts`; every vector in `tests/unit/live-guards.node.test.ts`.
- [x] Unit (node): the global setup, against a fake transport serving a
      1.2.2 `fwv`, throws with the refusal message after exactly one
      request, `GET /api/system/version` without `Authorization`; with
      `EHEM_TEST_ANY_FIRMWARE=1` it sends no version request and writes the
      stderr line; with an unreachable target it throws with the transport
      error. — STEP-M4A-060 (2026-11-29): `tests/unit/live-guards.node.test.ts`: 1.2.2-DIAG → refusal after exactly `GET /api/system/version` without Authorization; `EHEM_TEST_ANY_FIRMWARE=1` → no request and the stderr line (any other value keeps the gate); an unreachable target → HemUnreachableError.
- [x] Live on the local virtual HEM: the gate logs the module's `fwv` once
      per run and the suites run (run log). — STEP-M4A-060 (2026-11-29): baseline run 20261129T045940Z, hem-playground f475f49, both policy legs: `[gate] target fwv "Encedo nGINE FW v1.3.1-sim"` once per device project (integration, disposable) of each leg, then the suites ran.
- [x] (M4B) after the upgrade the physical unit passes the gate with its
      own `fwv` (recorded in REQ-TEST-009). — STEP-M4B-010, every run with
      a surviving log, 2026-12-05 to 2026-12-08 (the USB-mode attempt of
      2026-12-07 left no log): the gate logged `fwv` `Encedo nGINE FW
      v1.3.1-DIAG-DEBUG` and passed.
- [x] `tests/README.md` documents the gate, the rule and the override. — STEP-M4A-060 (2026-11-29): "Guards, in the order of the global setup", item 3.
