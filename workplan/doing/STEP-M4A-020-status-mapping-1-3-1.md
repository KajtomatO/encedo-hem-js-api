---
id: STEP-M4A-020
title: "Status mapping 1.3.1: 404 not-found class, 409 state and busy, 406 narrowed, 503 soft brick, 413/414/418/501, EPA upload 400"
milestone: M4A
implements: ["REQ-API-002", "REQ-API-003", "REQ-API-011", "REQ-OPS-002", "REQ-OPS-003", "REQ-SYS-011", "REQ-SYS-018", "REQ-SYS-020"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-010"]
evidence:
  commits: []
  tests: []
  notes: null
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
- [ ] `HemNotFoundError` and the 503 mapping exported; class TSDoc rewritten.
- [ ] 404 helpers and the EPA upload 400 mapping unit-tested; decision recorded in REQ-API-011.
- [ ] Per-binding TSDoc status paragraphs of wrap, unwrap, log download, attestation and upload corrected.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests written for this step pass against a fresh local virtual HEM in the baseline run of STEP-M4A-060 (the harness does not exist yet), and in every later live run.
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
