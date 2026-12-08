---
id: REQ-SYS-038
title: Key-storage reclaim report
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (standing approval; every non-DIAG operation bound — defrag named); ref/api/hem-api-1.3.1.yaml (OAS 397 new route, 524-530 append-only key storage, 3946-4015 operation, 3953-3963 broken key chain, 3965-3976 builds, check order, RAM and lock, 4000-4014 statuses, 11169-11216 `SystemOpsDefragReport`); https://github.com/KajtomatO/encedo-hem-c-api (its defrag check, 2.0.0)
depends_on: ["REQ-AUTH-005", "REQ-API-006", "REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Key-storage reclaim report

The library SHALL provide a call for `GET /api/system/defrag/check` that
returns the device's key-storage reclaim report without changing anything.

- **Report** [OAS] 11169-11216: `used`, `keys`, `deleted`, `deletedSize`,
  `invalid`, `duplicates`, `reclaimable`, `reclaimableSize`, `broken`,
  `brokenSize` (numbers and one boolean) and `reserved` (`idle`, `ours`,
  `erased`, `foreign`; another string is passed through). The eleven fields
  are required by the reference; a missing one raises `HemProtocolError`
  (REQ-API-006).
- **Access:** exactly `system:config`, any role, plain HTTP allowed, both
  builds [OAS] 3965-3973.

**Rationale:** The key storage is an append-only log: deleted keys leave
holes until a reclaim runs, and 1.3.0 added the reclaim with this dry run
(DEV-437) [OAS] 397, 3946-3952; 1.3.1 also reports broken key-chain ranges
that only a reclaim removes [OAS] 3953-3963. The report is the only way to
see whether a reclaim would run (`reclaimable`) and what it would free
before requesting it (REQ-SYS-039). The device holds the key-storage lock
while it walks the log (key operations wait) and needs about 144 KB of free
RAM: 503 means "not now, retry later" — the status the dispatcher also uses
for a soft-bricked device [OAS] 357, so the error raised is the 503 class of
REQ-API-002 and its message names both causes. A 409 means install
or disk format, a device that is not initialised, or a key storage that is
not ready [OAS] 3970-3976, 4000-4014. The [C-SDK] binds the same route and
recorded that the virtual HEM's deleted-record count grows with every suite
run, which this report makes visible. Introduced in M4.

**Acceptance criteria:**
- [x] Unit (substituted `fetch`): the example of [OAS] 3987-3998 parses into
      every field; the request is `GET /api/system/defrag/check` with scope
      `system:config` and no body; a report missing any of the eleven
      fields raises `HemProtocolError` naming it; an unknown `reserved`
      value is passed through. — STEP-M4A-240 (2026-11-29): `tests/unit/defrag.test.ts`,
      `tests/unit/conformance.test.ts`.
- [x] Unit: 409 raises `HemDeviceStateError`, 503 the remote-lock class of
      REQ-API-002 with a message naming both causes, 500 `HemDeviceError`. —
      STEP-M4A-240 (2026-11-29): `tests/unit/defrag.test.ts`.
- [x] The TSDoc explains the report fields, `reclaimable`, the lock the
      check holds and the 503 retry, and that status `keystore: "broken"`
      (REQ-SYS-001) points here. — STEP-M4A-240 (2026-11-29): `tests/unit/defrag-docs.node.test.ts`.
- [x] Live on the local virtual HEM: the report parses, `invalid` is 0 and
      `reserved` is one of the four values; the report is recorded. —
      STEP-M4A-240 (2026-11-29): run 20261129T205029Z, hem-playground f475f49, both legs,
      `tests/integration/defrag-check.test.ts`; the report is in
      `docs/FW-1.3.1-DIFFERENCES.md` (run of STEP-M4A-240, D-30).
- [x] (M4B) the report of the physical unit after its initialisation on
      1.3.1 is recorded. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/defrag-check.test.ts`): `used` 17856, `keys` 3,
      `deleted` 36, `deletedSize` 14912, `invalid` 0, `duplicates` 0,
      `reclaimable` true (14912), `broken` 0, `reserved` `idle`; one create
      and delete counted (keys 3 → 4 → 3, deleted 36 → 37).
