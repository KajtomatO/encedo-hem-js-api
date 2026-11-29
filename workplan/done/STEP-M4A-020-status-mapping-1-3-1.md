---
id: STEP-M4A-020
title: "Status mapping 1.3.1: 404 not-found class, 409 state and busy, 406 narrowed, 503 soft brick, 413/414/418/501, EPA upload 400"
milestone: M4A
implements: ["REQ-API-002", "REQ-API-003", "REQ-API-011", "REQ-OPS-002", "REQ-OPS-003", "REQ-SYS-011", "REQ-SYS-018", "REQ-SYS-020"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-010"]
evidence:
  commits: ["e8a513d", "5c51078", "451a6bc", "69d2919"]
  tests: ["verifies: REQ-API-002 (tests/unit/errors.test.ts, tests/unit/status-mapping.test.ts, tests/unit/error-docs.node.test.ts)", "verifies: REQ-API-003 (tests/unit/errors.test.ts, tests/unit/status-mapping.test.ts)", "verifies: REQ-API-011 (tests/unit/status-mapping.test.ts, tests/unit/logger.test.ts, tests/unit/system-upgrade-check.test.ts)", "verifies: REQ-OPS-002 (tests/unit/status-mapping.test.ts)", "verifies: REQ-OPS-003 (tests/unit/status-mapping.test.ts)", "verifies: REQ-SYS-011 (tests/unit/logger.test.ts, tests/unit/status-mapping.test.ts)", "verifies: REQ-SYS-018 (tests/unit/errors.test.ts, tests/unit/status-mapping.test.ts)", "verifies: REQ-SYS-020 (tests/unit/status-mapping.test.ts, tests/unit/system-upload.test.ts)", "verifies: REQ-API-002 live, written for the STEP-M4A-060 baseline (tests/integration/errors.test.ts)"]
  notes: "Review 2026-11-29: no findings; no fix commits. Final npm run check on 2026-11-29 (at close): 133 files, 2970 tests passed (2 skipped, as before) in Node v24 and headless Chromium. Live cases handed to the STEP-M4A-060 baseline run: tests/integration/errors.test.ts (401 wrong passphrase, 401 invalid bearer, 403 other-scope token, 404 HemNotFoundError for get and delete of an unknown kid, local HemTlsRequiredError on http: with zero fetch calls, empty error bodies); 060 marks todo: keys.test.ts second delete (STEP-M4A-100), keys-m2.test.ts update unknown key (STEP-M4A-110), import twice (STEP-M4A-100), derive again (STEP-M4A-120). Implementation: npm run check on 2026-11-29: 133 files, 2970 tests passed (2 skipped, as before) in Node v24 and headless Chromium. src/errors.ts: HemErrorCode gains 'NOT_FOUND' and 'REMOTE_LOCK'; HemNotFoundError extends HemDeviceError (404, OAS 346, 434-435) and HemRemoteLockError extends HemDeviceStateError (503, OAS 357, 1927-1932), each setting its code by a field initializer so the inherited (message, options) constructor, copyError and redact keep class and code; both exported from the package root. statusClasses maps 404 and 503; the 406 message is 'operation failed', the 409 message 'device busy or in a conflicting state'; 405, 410, 411, 414, 501 and other unlisted statuses stay HemDeviceError with the raw status. Class TSDoc rewritten for 400, 403 (scope, clock, policy; OAS 345), 404, 406 (narrowed; OAS 348), 409 (busy OAS 157-166, OAS 349), 412 (no ACAO on 1.3.1, a cross-origin browser page sees HemUnreachableError; OAS 180-183), 413 (OAS 107-108, 352), 418 (OAS 289-296, 354), 500/other (OAS 347, 350, 353, 355, 356), 503; held by tests/unit/error-docs.node.test.ts. src/api/core.ts: unsupportedOn404 unchanged in its rule; it now keeps the device's HemNotFoundError as the cause when a binding converts a second time with its own reading (logger.download, checkFirmware double-wrapped before: the cause was the inner HemUnsupportedError). New unsupportedUpload: a 400 from a mass-storage-only upload becomes HemUnsupportedError (status 400, both readings named, HemBadRequestError as cause; OAS 107, 3485), used by system.uploadFirmware and system.uploadDashboard through a private #upload. checkFirmware's 404 reading is 'nothing uploaded, or the last upload failed' (OAS 3175-3188, 3206). Binding TSDoc: wrap (404 OAS 6398-6400, 406 OAS 6401-6407), unwrap (406 OAS 6541-6547, 404 OAS 6538-6540), logger.download (404 both readings OAS 8328, open file 409 OAS 8329), attestation (409 OAS 2596-2597, 2660-2667; 500 tags atecc_1..5 kept as body/bodyText OAS 2670-2685), uploadFirmware/uploadDashboard (EPA 400, 409, state reset OAS 3493-3508, body deadline OAS 3513-3514, 406, 413). Left to their steps (not changed here): attestation is still mscOnly with its 'mass-storage hardware' note (STEP-M4A-220); the keymgmt/crypto/auth/storage TSDoc that still names 406 for a missing or existing key (STEP-M4A-100/110/120/140-200, grep at 270); the keymgmt search 404 remap (STEP-M4A-100); the size-derived upload time limit (STEP-M4A-250, REQ-SYS-020 box 4 marked partial). Surface: npm run surface:update added HemNotFoundError(.code,.name) and HemRemoteLockError(.code,.name); the changed HemErrorCode entry was edited in the working snapshot by hand. Migration notes (docs/MIGRATION-1.0.md): new item 'HemErrorCode has two new members'; the 404 and 503 items are Done (the 404 item corrected: logger.download of an unknown id stays HemUnsupportedError with HemNotFoundError as cause, as in 0.2.1); new item for 'already exists' / open log file now 409 HemDeviceStateError; new item for the EPA upload 400 (development-branch calls). CHANGELOG Unreleased: a Breaking status-mapping entry and a Changed upload entry. REQ boxes ticked: REQ-API-002 boxes 1, 3, 5 (class-doc box marked partial, grep at 270); REQ-API-011 boxes 2, 3, 5 (decision recorded in the rationale); REQ-OPS-002 box 3; REQ-OPS-003 box 3; REQ-SYS-011 the 409 box; REQ-SYS-020 box 4 annotated partial; each edited REQ's revision bumped. REQ-API-003 and REQ-SYS-018 unedited (tests added: atecc tags, {\"updated\": false} and reclaim-report bodies). Live: none run — the local virtual-HEM harness is STEP-M4A-060; its baseline run (hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17) takes over tests/integration/errors.test.ts as rewritten here: wrong passphrase and invalid bearer 401, other-scope token 403, get and delete of an unknown kid -> HemNotFoundError (OAS 4627-4630), a key call on an http: client -> HemTlsRequiredError with zero fetch calls (418 path), all error bodies empty. Existing live tests that the 1.3.1 mapping changes and later steps own (060 marks them todo): tests/integration/keys.test.ts second delete (406 -> 404, STEP-M4A-100), tests/integration/keys-m2.test.ts update of an unknown key and import twice (406 -> 404 / 409, STEP-M4A-110/100), derive again (STEP-M4A-120). The live 409 (import twice, OAS 5114-5118) and 406 (unwrap altered blob, tests/integration/crypto.test.ts) cases of REQ-API-002 stay with those files. Not on the simulator: the 503 soft brick and an EPA build (difference-log rows for 060; REQ-API-002 / REQ-API-011 M4B boxes). No device, hosted module or hem.env was touched. Decisions taken (on the STEP-M4A-290 review list): 503 -> HemRemoteLockError for every 503 incl. the defrag buffer case until STEP-M4A-240; a PPA-only 404 stays HemUnsupportedError (HemNotFoundError as cause) also where it most likely means not found. The code name 'REMOTE_LOCK' follows the class name (Claude's choice)."
reopened: []
cancelled: null
---

**Goal:** Every 1.3.1 status reaches the caller as the documented error class: a device 404 is `HemNotFoundError` (code `NOT_FOUND`), 409 carries state/busy meanings, 406 means "operation failed", 503 has a mapping, and the upload routes report an EPA build's 400 as documented.

**Notes:**
- Status table [OAS] 334-358, the clean-up rule "not found → 404, device
  state → 409, wrong JSON type → 400" [OAS] 434-435; busy 409 during an
  install or the post-init format on every endpoint but status/version
  [OAS] 157-166, 349; 503 remote soft brick and defrag "no RAM now"
  [OAS] 357; 413 body over 7300 B [OAS] 352; 418 over plain HTTP
  [OAS] 289-296, 354; 414 / 501 dispatcher answers.
- `src/errors.ts`: `HemErrorCode` gains `'NOT_FOUND'`; new
  `HemNotFoundError extends HemDeviceError` (existing
  `instanceof HemDeviceError && status === 404` checks keep working);
  `statusClasses` maps 404 and 503 (proposal: 503 →
  `HemDeviceStateError` with a soft-brick message, as [C-SDK] maps 409/503
  to one state code); class TSDoc for 403 (scope or policy), 406, 409,
  412 (a browser cannot read it on 1.3.1, [OAS] 180-183).
- `src/api/core.ts`: `unsupportedOn404` and the "not staged" remap of
  `#pollVerification` (`src/api/system.ts`) still convert a 404 — a unit
  test pins it with the new class. `check_fw` 404 now means "nothing
  uploaded" on PPA [OAS] 3175-3188.
- EPA upload 400 (REQ-API-011, D19): on EPA every upload is answered 400
  after the generic name/size checks [OAS] 107, 3485. Proposal: a 400 from
  `upload_fw` / `upload_ui` whose name and size passed the local checks
  becomes `HemUnsupportedError` naming both causes; the choice is recorded
  in REQ-API-011.
- Per-binding docs that said "missing key → 406": wrap/unwrap
  (REQ-OPS-002/003, now 404), log download (REQ-SYS-011, open file now
  409), attestation (REQ-SYS-018, 500 tags `atecc_1..5` kept as
  `error.body`), upload (REQ-SYS-020, 413/400 now answered). REQ-API-003
  (record-only): the class never depends on the body; `{"updated":false}`
  and the defrag report stay readable as `error.body`.
- Migration note: the class and `code` of a 404 and of a 503.
- Unit: `tests/unit/errors.test.ts` vectors 400…503, the 404 conversion
  helpers, the EPA upload mapping. Live (run from the STEP-M4A-060
  baseline on): `tests/integration/errors.test.ts` — get of an unknown kid
  → `HemNotFoundError`, a key call over `http:` refused locally (418 path).
- Not on the simulator: 503 soft brick, an EPA build — difference-log rows;
  REQ-API-002 / REQ-API-011 `(M4B)`. Size M.

**Definition of done**
- [x] `HemNotFoundError` and the 503 mapping exported; class TSDoc rewritten.
- [x] 404 helpers and the EPA upload 400 mapping unit-tested; decision recorded in REQ-API-011.
- [x] Per-binding TSDoc status paragraphs of wrap, unwrap, log download, attestation and upload corrected.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests written for this step (`tests/integration/errors.test.ts`) and handed to the baseline run of STEP-M4A-060, which runs them against a fresh local virtual HEM and in every later live run; not run here (the harness does not exist yet), cases listed in the evidence.
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
