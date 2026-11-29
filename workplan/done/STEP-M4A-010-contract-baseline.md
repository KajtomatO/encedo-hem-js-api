---
id: STEP-M4A-010
title: "Contract baseline: HEM_API_VERSION 1.3.1, 1.0.0 breaking-release policy, surface re-baseline with migration notes"
milestone: M4A
implements: ["REQ-API-006", "REQ-API-010", "REQ-API-015", "REQ-API-016", "REQ-API-017", "REQ-SYS-008", "REQ-SYS-020"]
traces:
  architecture: ["ARCHITECTURE.md#1-decisions-fixed", "ARCHITECTURE.md#2-context--constraints", "ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#10-milestones"]
depends_on: []
evidence:
  commits: ["4acab5d", "153b0ec", "bf06c6a", "34455ad"]
  tests: ["verifies: REQ-API-010 (tests/unit/index.test.ts, tests/unit/readme.node.test.ts)", "verifies: REQ-API-015 (tests/unit/surface.node.test.ts, tests/unit/surface.test.ts, tests/unit/migration-notes.node.test.ts, tests/unit/readme.node.test.ts)", "verifies: REQ-API-016 (tests/unit/migration-notes.node.test.ts, tests/unit/surface.test.ts, tests/unit/readme.node.test.ts)", "verifies: REQ-API-017 (tests/unit/coverage-doc.node.test.ts)", "verifies: REQ-API-006 (tests/unit/tolerant-parsing.test.ts)", "verifies: REQ-SYS-008 (tests/unit/tolerant-parsing.test.ts, tests/unit/system-config.test.ts)", "verifies: REQ-SYS-020 (tests/unit/system-upload.test.ts, tests/unit/conformance.test.ts)"]
  notes: "npm run check on 2026-11-29: 130 files, 2886 tests passed (2 skipped, as before) in Node v24 and headless Chromium. Version: HEM_API_VERSION '1.3.1' (OAS 11). Citations: every `ref/api/hem-api-1.2.2.yaml` and `[YAML]` citation in src/ now names `OAS <line>` (convention stated in src/index.ts); `grep -rn 'hem-api-1.2.2\\|\\[YAML\\]' src` finds nothing. Where 1.3.1 differs from the old comment (config write on a not-initialised device is the TLS bootstrap only, check_fw 404, attestation on every build) the comment or coverage note states the 1.3.1 fact and the behaviour change stays with its binding step (STEP-M4A-080/220/250). Surface: tests/surface/public-api-0.2.1.txt = git show v0.2.1:tests/surface/public-api.txt (cmp equal, SHA-256 06c0e9dd1f6c42b39768048d1a0cabebed89de89f973ab75449bc0dc384acd6f, 446 entries, held by tests/unit/migration-notes.node.test.ts). Working snapshot hand-edited: DeviceConfig.devid removed, HEM_API_VERSION changed to 1.3.1; npm run surface:update added nothing. MAX_FIRMWARE_BYTES stays typed number (snapshot entry unchanged); its value 3 145 727 (OAS 108) is a hand-listed migration item (M3 constant, never in 0.2.1). Freeze switch (decision taken by Claude): FROZEN_SNAPSHOT in tests/unit/surface.node.test.ts is null until STEP-M4A-290 commits the frozen copy (suggested tests/surface/public-api-1.0.0.txt) and sets its path in the same commit as the version 1.0.0-rc.1; a guard test fails any version >= 1.0.0 without it. surfaceViolations() in tests/support/surface.ts: working snapshot always, plus the frozen snapshot once set; the negative unit test (tests/unit/surface.test.ts) shows a removal failing once frozen even after a hand edit, an addition passing. Migration notes: docs/MIGRATION-1.0.md with the 13 items of REQ-API-016 (OAS 108, 339, 346/434, 357, 436, 437, 452-463, 478-480, 11397-11415, 11662-11679, 11708-11709; CSR bytes), each with 'What to change' and a done/planned (STEP-\u2026) state that the later steps update and STEP-M4A-270 removes; linked from README and CHANGELOG. The notes-vs-surface test names entries by their surface key in backticks; negative run: un-backticking DeviceConfig.devid made it fail ('REQ-API-016: add these entries \u2026 [DeviceConfig.devid]'), restored. Coverage: docs/COVERAGE.md rewritten for the 94 operationIds of OAS 626-8948 (1.3.1 renamed every operationId); 21 DIAG-only rows out of scope (OAS 34), 16 rows pending with their step (attestation POST/nonce 230, defrag 240, list pubkey 130, OTP/KDF/random 170, X-Wing 180, HPKE 190, logger key nonce/list limit and the plain storage unlock 210), the rest name their public call; the test checks the SHA-256 against ref/api/README.md, the 21 out-of-scope rows, that a pending step exists in workplan/, and that no bound operation is pending. Conformance fixtures: config replies without devid; the internal KEY_LIST_PAGE path template is /list/{offset}/{limit} as in OAS 4285 (public `count` parameter unchanged \u2014 STEP-M4A-100/130). REQ-API-006: tests/unit/tolerant-parsing.test.ts feeds 1.3.1 status (cc_mode, keystore, defrag, logger, tts), version (fwc, blc) and config (policy, no devid) replies; unknown members are ignored. Not done here (by design): policy is not added to the config required list or result (STEP-M4A-080); REQ-SYS-008 boxes unchanged. Live: none possible yet \u2014 the local virtual-HEM harness is STEP-M4A-060, whose baseline live run (hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17) covers this step; no device-facing behaviour changed apart from the removed devid requirement and the firmware size limit, both unit-tested. No device, hosted module or hem.env was touched. Review (2026-11-29, fixed in 34455ad): MAX_FIRMWARE_BYTES TSDoc no longer claims 0.2.1 allowed 3 MiB (the constant is from M3, never in 0.2.1); CIPHER_ALGORITHMS TSDoc says the AES*-ECB entries are refused by 1.3.1 (OAS 11708-11709) and leave in 1.0.0 (STEP-M4A-150), KEY_TYPES TSDoc says SHA1 is not listed yet (STEP-M4A-100); README coverage sentence names the 21 DIAG-only rows as out of scope; REQ-API-015 boxes 'stays green on every M4A commit' and 'after the freeze ... negative test' unticked and marked partial (logic tested on the helper only, FROZEN_SNAPSHOT still null), to close at STEP-M4A-290 with a negative run against the real frozen file (noted in that step). REQ-API-015 boxes ticked by this step: 1 and 5. Final npm run check on 2026-11-29 after the fixes: 130 files, 2886 tests passed, 2 skipped, Node v24 and headless Chromium. Live: none re-run after the fixes (doc comments and docs only, and no harness exists before STEP-M4A-060). Trace matrix regenerated in the commit after the move to done."
reopened: []
cancelled: null
---

**Goal:** `HEM_API_VERSION` is `'1.3.1'`; the 0.2.1 surface is frozen as `tests/surface/public-api-0.2.1.txt` and `tests/surface/public-api.txt` is the working snapshot of 1.0.0; the migration notes exist and a test holds them to the surface diff; the coverage test reads the vendored 1.3.1 reference.

**Notes:**
- Contract: `ref/api/hem-api-1.3.1.yaml` (SHA-256 in `ref/api/README.md`); the
  version is stated at [OAS] 10-11; no version negotiation exists, so the
  constant is documentation (REQ-API-010). Source comments that cite
  `ref/api/hem-api-1.2.2.yaml` (`src/errors.ts`, `src/codec/validate.ts`,
  `src/api/key-type.ts`, `src/api/crypto.ts` headers) move to `OAS <line>`.
- Surface policy (REQ-API-015, superseding REQ-API-008): commit
  `tests/surface/public-api-0.2.1.txt` = `git show v0.2.1:tests/surface/public-api.txt`;
  the surface test compares with the working snapshot and accepts changes
  until the RC gate (STEP-M4A-290), when it freezes again; a negative test
  shows a removed entry failing once frozen.
- Migration notes (REQ-API-016): new `docs/MIGRATION-1.0.md`, seeded with the
  items the REQ lists ([OAS] 339, 346/434, 436, 437, 452-463, 478-480,
  11397-11415, 11662-11679, 11708-11709, 108), linked from README and
  CHANGELOG; a unit test diffs the 0.2.1 snapshot against the current
  surface and fails for every removed or changed entry the notes do not
  name. Every later M4A step adds its items in the same commit.
- Two pure surface changes land here because they are values the baseline
  must see: `DeviceConfig.devid` is removed (`devid` gone, `policy`
  required, [OAS] 2062-2063, 10325 — the `policy` field itself is
  STEP-M4A-080), and `MAX_FIRMWARE_BYTES` becomes 3 145 727 (the device
  refuses `>= 3 MiB`, [OAS] 108; `src/api/system.ts`). The upload status
  mapping is STEP-M4A-250.
- Coverage (REQ-API-017): `tests/unit/coverage-doc.node.test.ts` and the
  conformance fixtures switch to the 1.3.1 file now (operationIds of [OAS]
  626-8948, SHA-256 checked against `ref/api/README.md`), so each binding
  step can turn its rows; operations not yet bound are marked
  `pending (STEP-M4A-xxx)` in `docs/COVERAGE.md`. STEP-M4A-270 removes the
  pending state.
- REQ-API-006 (record-only): a unit test feeds 1.3.1 replies with members
  the parsers do not know (e.g. status `keystore`, `tts`) and shows they are
  ignored.
- No device-facing change; nothing to run live before the harness
  (STEP-M4A-060). Size M.

**Definition of done**
- [x] `HEM_API_VERSION === '1.3.1'`; source comments cite [OAS].
- [x] 0.2.1 snapshot committed and equal to the tag's file; the working snapshot and the freeze switch tested.
- [x] `docs/MIGRATION-1.0.md` exists with the seeded items; the notes-vs-surface test passes.
- [x] Coverage test reads `ref/api/hem-api-1.3.1.yaml`, checks its SHA-256, and tolerates only rows marked pending with a step id.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live: nothing device-facing changes; the baseline live run of STEP-M4A-060 covers this step.
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
