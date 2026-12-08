---
id: REQ-SYS-031
title: Expose a storage slot
status: verified
priority: must
revision: 5
source: start_point §5; start_point M3.6; user decision 2026-11-29 (standing approval; every non-DIAG operation bound; M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 248-251 storage prefix match, 266-268 one storage value per token, 287 storage scopes, 7866-7918 plain unlock, 7870-7873 mode from the scope, 7880-7883 routing and check order, 7889-7891 not lasting, 7905-7911 403 / 404 / 409, 7919-7954 `unlock/rw`, 7955-7982 `unlock/ro`); https://github.com/KajtomatO/encedo-hem-api-doc; https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-011", "REQ-AUTH-028"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Expose a storage slot

The library SHALL provide one call that takes the storage slot and the
access mode from the caller and exposes that slot to the USB host.

Read-only uses `GET /api/storage/unlock/ro` with scope `storage:disk<N>`;
read-write uses `GET /api/storage/unlock/rw` with scope
`storage:disk<N>:rw`. On request the same call sends the plain `GET
/api/storage/unlock` instead, where the device takes the mode from the
scope it requests (`storage:disk<N>` read-only, `storage:disk<N>:rw`
writable) [OAS] 7870-7873.

**Rationale:** The device reads slot and mode from the token's scope
[OAS] 248-251, 7870-7873, so the call has to obtain the matching scope
itself. All three paths exist on firmware 1.3.1 [OAS] 7866-7982, and the
user decided to bind every non-DIAG operation (user decision 2026-11-29),
so the plain path becomes reachable as well (REQ-API-017); the suffixed
paths stay the default, which keeps 0.2.1 behaviour (Claude's choice under
the standing approval, on the STEP-M4A-290 review list). [DOC] records one
official client using the suffixed paths and another the plain one; the
[C-SDK] binds the plain path. The handler defect that [C-SDK] recorded for
1.2.2 is fixed in 1.3.x [C-SDK]. Firmware 1.3.1: a digit that is not a disk
of the build, `/rw` without a `:rw` scope, or a master token is 403 (was
406); an FLS state, not initialised, an install or the disk format is 409
[OAS] 7880-7883, 7905-7911. An unlock is not lasting: an FLS state or a USB
bus reset locks disk 1 again and resets disk 0 to its power-up mode
[OAS] 7889-7891. Introduced in M3; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] Slot and mode map to path and scope as stated.
- [x] A slot other than 0 or 1, or an unknown mode, raises
      `HemValidationError`.
- [x] Unit: the plain-path option sends `GET /api/storage/unlock` with
      `storage:disk<N>` for read-only and `storage:disk<N>:rw` for
      read-write; without the option the suffixed paths are used — STEP-M4A-210 (2026-11-29):
      `UnlockOptions.plainPath`, `tests/unit/storage.test.ts`,
      `tests/unit/conformance.test.ts`.
- [x] A 403 raises `HemForbiddenError` and a 409 `HemDeviceStateError`; the
      TSDoc states their 1.3.1 causes, that an unlock is not lasting, and no
      longer names a 406 or the 1.2.2 handler defect — STEP-M4A-210 (2026-11-29):
      `tests/unit/storage.test.ts`,
      `tests/unit/logger-storage-docs.node.test.ts`.
- [x] The documentation states that the operation needs mass-storage
      hardware.
- [x] Live on the local virtual HEM (rewritten from the open M3B box — user
      decision 2026-11-29: the virtual HEM settles which path variants are
      accepted): each of the three paths, in both modes where it has one,
      succeeds for slot 0 and slot 1 — STEP-M4A-210 (2026-11-29), run 20261129T170349Z, both legs: `/unlock/ro`,
      `/unlock/rw` and the plain `/unlock` (`ro` and `rw`) of both slots,
      empty 200 each, the status shows the mode
      (`tests/disposable/50-storage.test.ts`).
- [x] (M4B) attended: exercised only if the user decides to; what the USB
      host then sees for each mode is recorded. — STEP-M4B-010, the user
      chose it (2026-12-05); attended run 2026-12-07
      (`tests/attended/passphrase-storage.test.ts`, check-l): after a lock of
      disk 0, unlock disk 0 `ro` → status `ro`, the host's `sdb` 29G
      read-only; unlock disk 0 `rw` through the plain path → status `rw`, but
      the Linux host still showed `sdb` read-only (the cause is not
      verified); unlock disk 1 `ro` →
      status `ro`, the host's `sdc` 86.8G read-only; disk 1 then locked
      again (REQ-SYS-030). The unit's status ended in its starting modes
      (disk 0 `rw`, disk 1 `-`); the host still showed `sdb` read-only.
