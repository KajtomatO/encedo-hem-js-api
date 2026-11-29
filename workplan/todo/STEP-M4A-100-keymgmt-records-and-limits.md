---
id: STEP-M4A-100
title: "Key-management records and limits: get returns the record, list counters and paging, search without 404, create/import vocabulary, import/delete 404/409, EXTAID"
milestone: M4A
implements: ["REQ-API-002", "REQ-API-005", "REQ-KEY-001", "REQ-KEY-002", "REQ-KEY-003", "REQ-KEY-004", "REQ-KEY-005", "REQ-KEY-007", "REQ-KEY-008", "REQ-KEY-014"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `keys.create`, `get`, `list`, `listAll`, `search`, `findByDescription`, `delete` and `import` follow 1.3.1: the 1.3.1 vocabulary (`SHA1`, six create modes incl. `ECDH_RAW` and `HPKE`, three import modes), the 64/128 limits with `EXTAID` refused, `get` returning label/description/created, list counters with `invalid`, paging by `listed`, no 404 remap in search, and 404/409 for missing and duplicate keys.

**Notes:**
- List [OAS] 4122-4330 (envelope requires `invalid`, `listed` = page
  slots used, 11338-11361; offset ≤ 999 999 999 9008-9021; limit capped at
  15, 9023-9036; next page from `offset + listed` 4149-4152). Search
  [OAS] 4411-4545 (no match = 200 empty page 4431, 4451; 404 = route only
  4529-4530; offset ≤ 65 535). Get [OAS] 4546-4649 (record 4547-4566).
  Delete [OAS] 4650-4729. Create [OAS] 4730-4882 (modes 4742-4760; a
  `SECP*` key without mode still gets no flag, 4742-4745). Import
  [OAS] 5009-5131 (modes; duplicate 409 5114-5118; pubkey ≤ 2592 B). Types
  `+ SHA1` [OAS] 11592-11596; the type string's flags 11264-11280 incl.
  `ECDH_RAW`, `HPKE`; label/descr 11397-11415; `EXTAID` reserved 481-483.
- `src/api/key-type.ts` (`KEY_TYPES`, `KEY_MODES` six, `IMPORT_KEY_MODES`,
  `KEY_FLAGS`); `src/api/keymgmt.ts` (`readPage` `invalid`, `listAll`
  advances by `listed` and stops at `listed === 0` or `offset + listed >=
  total` — a bug under 1.3.1 otherwise; offset caps; search 404 remap
  removed; `KeyDetails.label/descr/created`; import 409; TSDoc statuses);
  `src/api/peer.ts` (pubkey length caps); `src/codec/validate.ts`
  (`validateKeyDescription` with the `EXTAID` refusal, REQ-KEY-014;
  `validateSearchPattern` 1..128 B without it). The `SECP*` default mode
  `ECDH` stays (ARCHITECTURE.md §6 quirk 11).
- Migration notes: limits, vocabulary tuples grown, search 404 no longer
  "no match", import duplicate 409, get fields.
- Unit: conformance fixtures with `invalid`; `listAll` over pages with
  unreadable slots; vocabulary and limit vectors; status mapping. Live
  (integration): `keys.test.ts`, `keys-m2.test.ts`, a rewritten
  `keys-secp-mode.test.ts` (no-mode `SECP256R1` has no flags; `ECDH_RAW`),
  a `SHA1` key, import duplicate 409, delete of a deleted key 404, get
  returns label and description.
- `(M4B)`: REQ-KEY-001…005, 007, 008 on the physical unit. Size L.

**Definition of done**
- [ ] Vocabulary, limits, record fields, paging and status mapping as above; EXTAID refused locally.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
