---
id: STEP-M4A-110
title: "Key update field by field"
milestone: M4A
implements: ["REQ-KEY-006", "REQ-KEY-014"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-100"]
evidence:
  commits: ["917a6d7", "bd84693", "d0829a3", "c3f19b9", "60dc234", "0d8e025", "a870078"]
  tests: ["tests/unit/keys-update-import-derive.test.ts", "tests/unit/conformance.test.ts", "tests/integration/keys-m2.test.ts"]
  notes: "Implementation (2026-11-29): src/api/keymgmt.ts \u2014 UpdateKeyParams.label and .descr optional (label?: string, descr?: Uint8Array); keys.update sends {kid} plus label when given and descr when given (base64, or \"\" for an empty array: removal, OAS 478-483, 11532-11538); local checks in the device's order kid -> label when present -> neither field -> descr (OAS 4920-4924); neither field -> HemValidationError parameter 'params', zero requests; EXTAID refused (REQ-KEY-014, validateDescription). 404 -> HemNotFoundError (status mapping); 406 re-messaged as a storage error incl. the applied-but-cleanup-failed case (OAS 4900-4904, 4981-4988); only the 409 re-messaged: read-only GENERIC_DER system record, paired authenticator record given a descr (unpair with keys.delete), storage full, busy / not initialised (OAS 4906-4915, 4989-4995); a 503 keeps its HemRemoteLockError message. TSDoc of KeysApi.update and UpdateKeyParams: per-field semantics, the 409 causes, the record may move to the end of list (OAS 4898-4899) \u2014 do not rely on the order, nothing written when the record cannot be read (OAS 4895-4896), the 0.2.1 inversion. ARCHITECTURE.md \u00a76 quirk 5 handling marked history. README M2 example: label-only update. Surface: npm run surface:update reported the two changed entries UpdateKeyParams.label / .descr (now optional); edited into tests/surface/public-api.txt by hand and named in docs/MIGRATION-1.0.md (item 'Key update works field by field' rewritten from Planned to Done, with the changed outcomes 404 and 409). CHANGELOG Unreleased: 'Breaking \u2014 key update field by field'. Unit: bodies for label only, descr only, empty descr (\"\"), label + empty descr, undefined fields as absent, both (scope keymgmt:upd); neither field (two forms) refused with zero requests; invalid label/descr/kid incl. null; EXTAID refused with and without a label, EXTAI and xEXTAID sent; 404 HemNotFoundError; 409 message names GENERIC_DER, the pairing record and keys.delete; 503 message unchanged; 406 storage error. npm run check (after 60dc234): 144 files, 4328 tests passed (2 skipped, as before) in Node v24.21.0 and headless Chromium. Live: EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T092347Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), fwv 'Encedo nGINE FW v1.3.1-sim', https://test.localhost:18443, Compose project hem-js: PASSED on both legs (none, all) \u2014 integration 17 files, 85 passed (6 todo of later steps), disposable 5 files, 14 passed, leak check clean. Findings (both legs): a label-only update kept the 17-byte description and created (read back through get); a descr-only update kept the label and stored the 19-byte description; an empty descr removed it (get and list carry no descr); an unknown key id -> 404 HemNotFoundError for a rename and a removal; the updated key kept its list position (third of four) instead of moving to the end \u2014 new difference row D-19 (recorded, open for M4B), run entry in docs/FW-1.3.1-DIFFERENCES.md. The two itLater todos of this step (tests/integration/keys-m2.test.ts) are real tests with their verifies: tags back (REQ-KEY-006; REQ-API-002 on the unknown-key test). REQ boxes ticked: REQ-KEY-006 rev 5 (5 boxes; the (M4B) box open); REQ-API-002 rev 8 (partial note on the TSDoc box only: keys.update done, keys.derive left for STEP-M4A-120). REQ-KEY-014 needed no edit (all its boxes were closed by STEP-M4A-100; this step adds update cases). Decisions (on the STEP-M4A-290 review list): the neither-field error names parameter 'params'; null label / descr refused rather than sent; only the 409 re-messaged; D-19 recorded, no order asserted. No user decision was needed beyond these. Review (2026-11-29), one finding, fixed: the 409 message of keys.update and the KeysApi.update TSDoc listed the 409 causes as a closed set without FLS active (first in the check order, OAS 4920) and the repository not ready (OAS 4989-4995); both now name them, and the unit 409 case matches /FLS is active/ and /key repository is not ready/ (a870078). The CHANGELOG and REQ-KEY-006 say 'among its causes' and stay. Final: npm run check after a870078: 144 files, 4328 tests passed (2 skipped, as before) in Node v24.21.0 and headless Chromium. Live re-run after the fix: run 20261129T094119Z, same pin and submodules, fwv 'Encedo nGINE FW v1.3.1-sim', PASSED on both legs (none, all) — integration 17 files, 85 passed (6 todo), disposable 5 files, 14 passed, leak check clean, no container or volume of project hem-js left. Nothing touched a physical device, a hosted module or a hem.env file; api.encedo.com was contacted only by the harness check-ins."
reopened: []
cancelled: null
---

**Goal:** `keys.update()` changes only the fields the caller passes: an absent label or description is kept, an empty description removes it, a call with neither is refused locally, and read-only or pairing records report 409.

**Notes:**
- `POST /api/keymgmt/update` [OAS] 4883-5008: field by field — absent is
  kept, `descr: ""` removes, neither field 400 [OAS] 478-483; the updated
  record moves to the end of the listing [OAS] 4898-4899; 409 for a
  read-only record or an `EXTAID` record; a new description starting with
  `EXTAID` is 400 (REQ-KEY-014).
- `src/api/keymgmt.ts`: `UpdateKeyParams { label?, descr? }` (at least one;
  an empty `Uint8Array`/string description sends `descr: ""`), TSDoc; quirk
  5 of ARCHITECTURE.md §6 becomes history.
- Migration note: the inverted semantics (0.2.1 cleared an omitted
  description).
- Unit: bodies for each combination; local refusal; 409. Live
  (integration): update label only keeps the description; `""` removes
  it; the record appears last in a listing (recorded; the order is a
  difference-log candidate).
- `(M4B)`: REQ-KEY-006 on the physical unit. Size S.

**Definition of done**
- [x] Per-field update with local refusal of an empty update; semantics in TSDoc and migration notes.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
