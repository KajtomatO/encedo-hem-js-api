---
id: STEP-M4A-010
title: "Contract baseline: HEM_API_VERSION 1.3.1, 1.0.0 breaking-release policy, surface re-baseline with migration notes"
milestone: M4A
implements: ["REQ-API-006", "REQ-API-010", "REQ-API-015", "REQ-API-016", "REQ-API-017", "REQ-SYS-008", "REQ-SYS-020"]
traces:
  architecture: ["ARCHITECTURE.md#1-decisions-fixed", "ARCHITECTURE.md#2-context--constraints", "ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#10-milestones"]
depends_on: []
evidence:
  commits: []
  tests: []
  notes: null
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
- [ ] `HEM_API_VERSION === '1.3.1'`; source comments cite [OAS].
- [ ] 0.2.1 snapshot committed and equal to the tag's file; the working snapshot and the freeze switch tested.
- [ ] `docs/MIGRATION-1.0.md` exists with the seeded items; the notes-vs-surface test passes.
- [ ] Coverage test reads `ref/api/hem-api-1.3.1.yaml`, checks its SHA-256, and tolerates only rows marked pending with a step id.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live: nothing device-facing changes; the baseline live run of STEP-M4A-060 covers this step.
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
