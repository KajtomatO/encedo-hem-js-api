---
id: REQ-KEY-007
title: Delete a key
status: verified
priority: must
revision: 8
source: start_point §4; user decision 2026-10-06 (moved from M2A to M1B); user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 4650-4728 delete, 4656-4668 record kinds and copies, 4707-4722 statuses, 289-296 TLS required)
depends_on: ["REQ-AUTH-005", "REQ-NET-003", "REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Delete a key

The library SHALL provide a call for `DELETE /api/keymgmt/delete/{kid}` that
deletes one key.

**Rationale:** The key lifecycle ends with deletion. It is also how a
mobile-app pairing is removed, since pairings are stored as `EXTAID`
records. Introduced in M1B — moved from M2A at the M1B decomposition so
that device tests can delete the keys they create (user decision
2026-10-06).

Firmware 1.3.1 [OAS]:
- deletes a record of any type, with no read-only protection: user keys,
  imported keys, the TLS private key and certificate, on EPA the attestation key
  (attestation then answers 409), and pairing records (unpairs)
  4656-4661;
- every copy with the key id is wiped; the space is reused only after the
  key-storage reclaim (`defrag/start`, a SYS requirement) 4663-4668;
- an unknown key id is 404 (was 406) 4707-4709; 406 is a storage error,
  also when the record is already wiped but a second-copy cleanup failed
  4710-4718; plain HTTP is 418 (the 1.2.2 409 is gone), which the library
  never sends because it refuses `http:` first (REQ-NET-003) 289-296.

Revised in M4 for firmware 1.3.1 — re-approved: user decision 2026-11-29
(standing approval).

**Acceptance criteria:**
- [x] The scope used is `keymgmt:del`; a 200 with an empty body resolves the
      call.
- [x] A 404 raises the not-found class of REQ-API-002; a 406 raises
      `HemOperationFailedError` whose message names a storage error —
      STEP-M4A-100 (2026-11-29): `tests/unit/keys-delete.test.ts`.
- [x] A cached `keymgmt:use:<kid>` token for the deleted key is discarded.
- [x] The documentation warns that the call deletes system and pairing records
      too (the list above), that space is reclaimed only by the key-storage
      reclaim, and states the 404 / 406 meanings — STEP-M4A-100 (2026-11-29):
      TSDoc of `keys.delete`.
- [x] (M1B) a test key is deleted and no longer appears in the list —
      firmware 1.2.2 record, kept as history. 2026-10-09: gone from
      `listAll` after the delete; a second delete of the same key answered
      406 → `HemOperationFailedError`. Every key the run created was
      deleted again.
- [x] Live on the local virtual HEM: a test key is deleted and is gone from
      the listing; a second delete and a get of it → not-found class —
      STEP-M4A-100 (2026-11-29), run 20261129T084519Z, both policy legs:
      `tests/integration/keys.test.ts`.
- [x] (M4B) the same on the physical 1.3.1 device. — STEP-M4B-010, integration
      run 2026-12-05 (`tests/integration/keys.test.ts`): the deleted key is
      gone from the list; a second delete and a get of it 404
      `HemNotFoundError`; no `EHEMTEST` key left after the run.
