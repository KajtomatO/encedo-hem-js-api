---
id: REQ-SYS-003
title: Single health operation
status: verified
priority: must
revision: 8
source: start_point M1.5; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 1554-1557 status access, 357 503 soft brick, 10073-10093 `fls_state`, 10113-10121 `defrag`, 10122-10135 `keystore`)
depends_on: ["REQ-SYS-001", "REQ-NET-006", "REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Single health operation

The library SHALL provide one health call that reports whether the device is
reachable, initialised, free of a latched self-test fault, has its clock set
and has its key storage usable.

**Rationale:** A consumer's circuit breaker needs one cheap answer to "can I
use the device now". All five facts come from the status call; the health
call saves every consumer from re-deriving them. Firmware 1.3.1 adds two
states in which `fls_state` can be 0 and the device still is not usable for
keys: a reclaim that could not finish locks the key storage (`defrag:
"service"`, key operations fail, recovered only by Encedo with a service
firmware) [OAS] 10113-10121. A broken key chain (`keystore: "broken"`)
leaves the storage usable — only the keys in the broken ranges are lost
[OAS] 10122-10135 — so it is reported as a fact but does not make the
device unhealthy; neither does an audit-logger problem. A remotely
soft-bricked device answers the status request with 503 [OAS] 357,
1554-1557: it is reachable but unusable, so health reports it instead of
throwing. These choices were made by Claude under the standing approval
(user decision 2026-11-29) and are on the STEP-M4A-290 review list.
Introduced in M1; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The call makes exactly one request, the status request.
- [x] An unreachable device or an elapsed time limit yields a result with
      reachable false; the call does not throw for these.
- [x] A caller abort still raises `HemAbortError`.
- [x] The five facts map from the status result: initialised, `fls_state`
      equal to 0, clock set, key storage usable (`defrag` absent); a summary
      flag is true only when the device is reachable and all four others
      hold. `keystore: "broken"` and a `logger` problem are reported as
      separate facts and leave the summary flag unchanged (unit test per
      field). — STEP-M4A-080 (2026-11-29): `HealthReport.keyStorageUsable` / `keyChainBroken` / `loggerOk`; `tests/unit/health.test.ts` (matrix per field).
- [x] A 503 to the status request yields a result with reachable true, a
      remote-lock fact true and the summary flag false; the call does not
      throw for it (unit test). — STEP-M4A-080 (2026-11-29): `HealthReport.remoteLocked`; `tests/unit/health.test.ts`.
- [x] (M1B) a healthy device reports all four true; with the device
      unplugged the call reports unreachable within the time limit —
      firmware 1.2.2 record, kept as history. Healthy half, 2026-10-07:
      `{reachable, initialised, selfTestOk, clockSet, healthy}` all true on
      the test device (tests/integration/checkin-health.test.ts). Unplugged
      half, 2026-10-12: `health()` resolved with reachable false, healthy
      false after 3.1 s, without throwing; cause `ENETUNREACH`
      (tests/attended/power-cycle.test.ts).
- [x] Live on the local virtual HEM: an initialised module with its clock
      set reports healthy; a freshly created (uninitialised) module reports
      initialised false and healthy false. — STEP-M4A-080 (2026-11-29): run 20261129T071600Z, pin f475f49f0d85c915977a7e0544720f994b75ea17, both legs: healthy on the initialised module (`tests/integration/system.test.ts`); the freshly created module reported reachable true, initialised false, healthy false (the init helper `scripts/playground-init.mjs` stops unless it does); the same after the classic wipe (`tests/disposable/10-wipe-reinit.test.ts`).
- [x] (M4B) the physical unit on 1.3.1 reports healthy after initialisation
      and check-in; with the unit unplugged the call reports unreachable
      within the time limit. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/checkin-health.test.ts`, `system.test.ts`): healthy
      after check-in (reachable, initialised, self-test ok, clock set);
      STEP-M4B-010, attended run 2026-12-05
      (`tests/attended/power-cycle.test.ts`): unplugged, `reachable: false`,
      `healthy: false` after 2079 ms, cause `ENETUNREACH`.
