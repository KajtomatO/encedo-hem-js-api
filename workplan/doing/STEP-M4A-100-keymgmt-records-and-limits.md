---
id: STEP-M4A-100
title: "Key-management records and limits: get returns the record, list counters and paging, search without 404, create/import vocabulary, import/delete 404/409, EXTAID"
milestone: M4A
implements: ["REQ-API-002", "REQ-API-005", "REQ-KEY-001", "REQ-KEY-002", "REQ-KEY-003", "REQ-KEY-004", "REQ-KEY-005", "REQ-KEY-007", "REQ-KEY-008", "REQ-KEY-014"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: ["3bfc76f", "cab2f20", "1d6b5c3", "d033dd4", "ffaed39"]
  tests: ["tests/unit/keys-create-get.test.ts", "tests/unit/keys-list-search.test.ts", "tests/unit/keys-delete.test.ts", "tests/unit/keys-update-import-derive.test.ts", "tests/unit/key-type.test.ts", "tests/unit/validate.test.ts", "tests/unit/conformance.test.ts", "tests/unit/test-keys.test.ts", "tests/integration/keys.test.ts", "tests/integration/keys-m2.test.ts", "tests/integration/keys-secp-mode.test.ts"]
  notes: "Implementation (2026-11-29): src/api/key-type.ts \u2014 KEY_TYPES + SHA1 (24, OAS 11417-11420), KEY_MODES six (ECDH, ExDSA, ECDH,ExDSA, ECDH_RAW, ECDH_RAW,ExDSA, HPKE; OAS 11485-11497), new IMPORT_KEY_MODES / ImportKeyMode (three, OAS 11560-11567), HPKE_KEY_TYPES (eight, OAS 4846-4847), IMPORT_PUBKEY_BYTES (exact lengths, OAS 5021-5031), KEY_FLAGS eight in device order (OAS 11264-11280); parseKeyType doc (flag form from get, bare names, empty name). src/codec/validate.ts \u2014 validateKeyDescription (optional, 1..128, EXTAID refused) for create/import/derive, validateDescription (update) refuses EXTAID too, validateSearchPattern (1..128, no EXTAID check). src/api/peer.ts \u2014 validatePubkey takes an exact length. src/api/keymgmt.ts \u2014 KeyPage.invalid (0 when absent; the simulator omits it in search), KeyDetails.label/created, list offset 0..999999999, search offset 0..65535, listAll and findByDescription advance by listed and stop at listed 0 or offset >= total, the search 404 remap removed (HemNotFoundError), create/derive mode check against six literals with the HPKE type check, import with IMPORT_KEY_MODES and the exact length, import 409 -> HemDeviceStateError naming a key already stored and 400 -> HemBadRequestError naming the public-key check (the 1.2.2 406 re-message gone), get/delete 406 re-messaged as storage errors, TSDoc of create/get/delete/import/list/listAll/search/findByDescription rewritten for 1.3.1 (update/derive EXTAID and modes only; their semantics are STEP-M4A-110/120). The SECP* default mode ECDH stays (quirk 11). Exports: HPKE_KEY_TYPES, IMPORT_KEY_MODES, IMPORT_PUBKEY_BYTES, ImportKeyMode. Surface: npm run surface:update added the new entries; the four changed entries (KEY_TYPES, KEY_MODES, KEY_FLAGS, ImportKeyParams.mode) were edited in by hand and are named in docs/MIGRATION-1.0.md (new items: Key vocabulary; Key search 404; Key listing invalid/offsets/listed walk; keys.get record; Key import length/409/400; Reserved EXTAID; the 'Already exists' item updated). CHANGELOG Unreleased: Breaking \u2014 key management on firmware 1.3.1. README: SECP mode bullet corrected (the caller's mode is sent for any type) and a key-records bullet. Tests: npm run check (after ffaed39): 144 files, 4300 tests passed (2 skipped, as before) in Node v24.21.0 and headless Chromium. Unit: 24 types x six modes bodies, HPKE refused for the other 16 types, mode literals, EXTAID refused in all four calls and EXTAI / xEXTAID / search ^EXTAID sent, get with the three OAS examples 4587-4612, 404/406 mapping for get/delete, list counters incl. invalid and its absence, listAll over a page with unreadable records and a page of only unreadable records, findByDescription past a short page, search 404 -> HemNotFoundError, import exact length for all 14 types (+-1 refused, 2592-byte MLDSA87 sent), import 409/400/406, the 28 type strings of the OAS table, the empty-name PKEY,; conformance fixtures with invalid and new limit rows. TestKeys labels up to 64 characters. Live: EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T084519Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), fwv 'Encedo nGINE FW v1.3.1-sim', https://test.localhost:18443, Compose project hem-js: PASSED on both legs (none, all) \u2014 integration 17 files, 83 passed (8 todo of later steps), disposable 5 files, 14 passed, leak check clean. Findings: the 24 types listed with the flags of OAS 4742-4761 (SECP* with the library default ATT,PKEY,ECDH,...; a device create without mode is ATT,PKEY,SECP256R1); ECDH_RAW key ATT,PKEY,ECDH,ECDH_RAW,SECP256R1 returns its raw 32-byte secret on both legs; CURVE25519 HPKE ATT,PKEY,HPKE,CURVE25519; SHA1 ATT,SHA1; get returns created/label/descr/type equal to the list (ED25519 32-byte pubkey; TLS key ATT,PKEY,GENERIC_DER 33-byte point, cert 614-byte DER); unknown get, second delete and get after delete 404; 64-char label and 128-byte descr round-trip and are found by prefix, suffix, substring and findByDescription; no match: empty page, total = record count 16; 17 records over pages of 15 and 2, list reply carries invalid 0; the search reply has no invalid (new difference row D-18, recorded); xEXTAID listed unchanged; X25519 import read back, duplicate 409 HemDeviceStateError, ED25519+ECDH -> ECDH,ExDSA,ED25519, ML-KEM-768 key from node:crypto imports as PQC,MLKEM768, 32 zero bytes X25519 -> 400 HemBadRequestError; type strings: no unknown token (no pairing record on the fresh module). The two itLater todos of this step (duplicate import, second delete) are real tests with their verifies: tags back. REQ boxes ticked (revision bumped): REQ-KEY-001 rev 8 (6 boxes), REQ-KEY-002 rev 6 (5), REQ-KEY-003 rev 6 (5), REQ-KEY-004 rev 6 (6), REQ-KEY-005 rev 6 (4), REQ-KEY-007 rev 7 (3), REQ-KEY-008 rev 6 (5), REQ-KEY-014 rev 2 (3, all), REQ-API-005 rev 8 (the live box); REQ-API-002 rev 7 (partial notes only: binding TSDoc of update/derive and the live unwrap 406 remain for STEP-M4A-110/120/150). Left open: every (M4B) box; REQ-API-005 boxes 1-2 (the 2064-byte ciphertext, STEP-M4A-150). Decisions (on the STEP-M4A-290 review list): the new public constants HPKE_KEY_TYPES, IMPORT_KEY_MODES/ImportKeyMode, IMPORT_PUBKEY_BYTES (offset caps internal); KeyDetails.type stays optional; 406/400/409 re-messages keep class and status; an empty mode is refused locally; derive already takes the six modes with the HPKE check and refuses EXTAID, DERIVABLE_KEY_TYPES stays without SHA1 until STEP-M4A-120; update refuses EXTAID now (REQ-KEY-014), its semantics stay STEP-M4A-110; D-18 is a simulator finding. No user decision was needed beyond these. Nothing touched a physical device, a hosted module or a hem.env file; api.encedo.com was contacted only by the harness check-ins."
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
- [x] Vocabulary, limits, record fields, paging and status mapping as above; EXTAID refused locally.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
