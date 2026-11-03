---
id: STEP-M3A-090
title: Storage namespace: hide and expose a slot
milestone: M3A
implements: ["REQ-SYS-030", "REQ-SYS-031"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#9-directory-layout"]
depends_on: []
evidence:
  commits: ["9c69c08"]
  tests: ["verifies: REQ-SYS-030 (tests/unit/storage.test.ts, tests/unit/conformance.test.ts)", "verifies: REQ-SYS-031 (tests/unit/storage.test.ts, tests/unit/conformance.test.ts)"]
  notes: "npm run check on 2026-11-03: 107 files, 2425 tests passed in Node v24.21.0 and headless Chromium (2361 before). Surface snapshot: 6 additions, nothing changed (HemClient.storage, StorageApi.lock/unlock, StorageAccess, StorageApi, StorageSlot). Three operation descriptions in src/api/storage.ts: lock (storage:disk{slot}), unlock ro (/unlock/ro, storage:disk{slot}) and unlock rw (/unlock/rw, storage:disk{slot}:rw); the plain /api/storage/unlock is not bound and is documented as covered by storage.unlock. All mass-storage only, not TLS-only. The operation-docs test now reads the scope template generically ({slot} as <slot>) and accepts one 'Token scope:' line listing each path variant's scope. The (M3B) boxes stay open; which unlock paths the device accepts is recorded there."
reopened: []
cancelled: null
---

**Goal:** `client.storage.lock(slot)` and `client.storage.unlock(slot, mode)` exist in a new `storage` namespace; the slot and mode select the token scope and the path.

**Notes:**
- New `src/api/storage.ts` (`StorageApi`, `STORAGE_OPERATIONS` added to
  `ALL_OPERATIONS`), `client.storage` on `HemClient`; the operation-docs
  test's namespace table gains `storage: 'StorageApi'`.
- Lock: `GET /api/storage/lock`, scope `storage:disk<N>`; the device reads
  the slot from the scope, never from the URL [YAML]. Unlock: mode `ro` →
  `GET /api/storage/unlock/ro` with `storage:disk<N>`; mode `rw` →
  `GET /api/storage/unlock/rw` with `storage:disk<N>:rw`. The plain
  `GET /api/storage/unlock` is covered by the same call and not bound; the
  coverage document lists it under `storage.unlock` (REQ-API-014). Scope
  templates with `{slot}` like the per-key `{kid}`.
- Slot other than 0 or 1, or an unknown mode → `HemValidationError`
  before sending; 406 → `HemOperationFailedError`; mass-storage only
  (404 → `HemUnsupportedError`), said in the TSDoc. Not TLS-only
  (the conformance table keeps TLS-only to keymgmt and crypto).
- [C-SDK] records a firmware defect in these handlers (an uninitialised
  value is read), so their behaviour is not fully predictable: document
  it; the `(M3B)` boxes record which path variants the device accepts.
- Both operations are empty-response calls.

**Definition of done**
- [x] Lock and unlock: path and scope per slot and mode; validation;
      406 and 404 mappings; mass-storage note.
- [x] `client.storage` in the surface snapshot, the conformance tables and
      the operation-docs test.
- [x] Each operation has unit tests asserting method, path, headers, body
      and response mapping (Node 24 and the browser run), and TSDoc stating
      scope and milestone (`Introduced in M3.`).
- [x] `implements:` and `verifies:` tags exist for the REQs above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      files (revision bumped).
- [x] `npm run surface:update` adds entries only; `npm run check` passes.
