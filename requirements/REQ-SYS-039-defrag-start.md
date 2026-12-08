---
id: REQ-SYS-039
title: Request the key-storage reclaim
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (standing approval; every non-DIAG operation bound — defrag named; disposable virtual HEM policy); ref/api/hem-api-1.3.1.yaml (OAS 216-221 tokens invalid after a restart, 341 202, 4016-4120 operation, 4019-4033 what the reclaim does, 4034-4050 broken ranges and boot result, 4055-4063 check order and bodies, 4068-4114 statuses, 11169-11216 report); https://github.com/KajtomatO/encedo-hem-c-api (its defrag start, 2.0.0)
depends_on: ["REQ-SYS-038", "REQ-API-012", "REQ-API-013", "REQ-AUTH-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Request the key-storage reclaim

The library SHALL provide a dedicated call for `GET
/api/system/defrag/start` that requests the key-storage reclaim and reports
whether the device accepted it and will restart.

- **202:** reclaim requested; the result says started, carries the report
  when the body arrived, and the session drops every cached token, because
  the device restarts about 2 s later [OAS] 216-221, 4019-4024, 4074-4076.
- **200:** nothing to reclaim; the result says not started and carries the
  report; no restart [OAS] 4068-4072.
- **409 with a report body:** records fail their check (`invalid` > 0) and
  the reclaim is refused; the error is `HemDeviceStateError` with the parsed
  report available on it. A 409 without a body is an FLS state, an install
  or disk format, a device that is not initialised or a key storage that is
  not ready [OAS] 4055-4063, 4099-4108.
- **Dropped connection after sending:** handled per REQ-API-013 (treated as
  a restart, report unknown).

**Rationale:** Deleted keys keep their space until a reclaim runs
(REQ-SYS-038). The reclaim runs at the next boot: live records slide over
the holes, KIDs, labels and key material stay, keys inside broken ranges are
lost for good, and a reclaim that cannot finish safely locks the key
storage (`defrag: "service"` in status) [OAS] 4019-4050. It rewrites the
whole key storage and restarts the device, so it is a dedicated call
(REQ-API-012) and never a side effect of the check. It is a GET, as reboot
and shutdown are [OAS] 4050. Unlike the other restart calls it has a
non-restarting success (200) and bodies on 200, 202 and one 409, so the
binding needs its own outcome handling. A 503 means not enough RAM now
(retry), as in REQ-SYS-038. On a disposable virtual-HEM module the call runs
automatically (user decision 2026-11-29); on the physical unit it stays
attended. The [C-SDK] proved the 202 path on the virtual HEM (keys kept,
deleted count back to zero). Introduced in M4.

**Acceptance criteria:**
- [x] Unit (substituted `fetch`): a 202 with a report resolves as started
      with the report and empties the token cache; a 202 without a body
      resolves as started without a report; a 200 resolves as not started
      with the report and leaves the cache unchanged. — STEP-M4A-240 (2026-11-29):
      `tests/unit/defrag.test.ts`.
- [x] Unit: a 409 with a report raises `HemDeviceStateError` exposing the
      parsed report; a 409 without a body raises it without one; a dropped
      connection after sending resolves per REQ-API-013 and empties the
      cache. — STEP-M4A-240 (2026-11-29): `tests/unit/defrag.test.ts` (`HemDefragRefusedError`
      with `report`).
- [x] The call is listed among the dedicated destructive calls of
      REQ-API-012 and its tests are in the disposable or attended projects
      only (grep-style unit check). — STEP-M4A-240 (2026-11-29): `tests/unit/destructive-calls.node.test.ts`,
      `tests/unit/harness.node.test.ts` ("disruptive calls", `defragStart` in the list).
- [x] The TSDoc states the boot-time reclaim, what is kept and lost, the
      restart, the statuses and the `defrag: "service"` risk. — STEP-M4A-240 (2026-11-29):
      `tests/unit/defrag-docs.node.test.ts`.
- [x] Live on a disposable local virtual-HEM module: after keys were created
      and deleted, the start reports started, the module comes back, a key
      created before is still usable and the next check shows fewer
      deleted records; a start with nothing to reclaim reports not started.
      — STEP-M4A-240 (2026-11-29): run 20261129T205029Z, hem-playground f475f49, both legs,
      `tests/disposable/35-defrag.test.ts` (40 holes, 202, `deleted` 40 → 0,
      the same HMAC from a key created before; then 200).
- [x] (M4B) attended, only if the user decides to: a reclaim on the physical
      unit completes and the keys created before it are still usable. —
      STEP-M4B-010, the user chose it (2026-12-05); attended run 2026-12-07
      (`tests/attended/passphrase-storage.test.ts`, check-d): report before
      `used` 67200, `keys` 3, `deleted` 177, `deletedSize` 64256, `invalid`
      0, `duplicates` 0, `reclaimable` true (64256), `broken` 0, `reserved`
      `idle`; a test key was created, then the start answered 202 with the
      report (`keys` 4), `started: true`, `acknowledged: true`. The unit
      answered again 22 s after the request with uptime 14 s, clock unset,
      key storage not locked, key chain not broken, disks back `rw` / `-`.
      Afterwards the test key gave the same HMAC, the same 4 keys were listed
      (key id, label and type), and the report read `used` 3040, `deleted`
      0, `deletedSize` 0, `reclaimable` false; the next calls needed 3 new
      logins (one per scope used: `keymgmt:use`, `keymgmt:list`,
      `system:config`).
