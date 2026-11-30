---
id: STEP-M4A-270
title: "Documentation: COVERAGE against OAS 1.3.1, README, migration notes 0.2.1 to 1.0.0, quirks table, KNOWN-ISSUES, CHANGELOG, TSDoc scope lines"
milestone: M4A
implements: ["REQ-API-002", "REQ-API-007", "REQ-API-010", "REQ-API-011", "REQ-API-016", "REQ-API-017", "REQ-AUTH-005", "REQ-KEY-001", "REQ-KEY-002", "REQ-KEY-003", "REQ-KEY-006", "REQ-KEY-007", "REQ-KEY-008", "REQ-KEY-009", "REQ-OPS-004", "REQ-OPS-006", "REQ-OPS-008", "REQ-OPS-012", "REQ-OPS-015", "REQ-NET-011", "REQ-NET-012", "REQ-TEST-016"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours", "ARCHITECTURE.md#11-risks--open-questions"]
depends_on: ["STEP-M4A-080", "STEP-M4A-090", "STEP-M4A-100", "STEP-M4A-110", "STEP-M4A-120", "STEP-M4A-130", "STEP-M4A-140", "STEP-M4A-150", "STEP-M4A-160", "STEP-M4A-170", "STEP-M4A-180", "STEP-M4A-190", "STEP-M4A-200", "STEP-M4A-210", "STEP-M4A-220", "STEP-M4A-230", "STEP-M4A-240", "STEP-M4A-250", "STEP-M4A-260"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** The documentation describes the 1.3.1 library as built: `docs/COVERAGE.md` maps all 94 operations of [OAS] (73 to public calls, the 21 DIAG-only ones out of scope with reasons) with no pending row; the migration notes are complete; README, KNOWN-ISSUES, the ARCHITECTURE quirks table and every operation's TSDoc are current.

**Notes:**
- Coverage (REQ-API-017): 94 operationIds [OAS] 626-8948 — 17 under
  `/api/diag/` and the four DIAG-only upgrade sub-routes out of scope
  ([OAS] 34; D11), 73 bound, path variants listed under their call, each
  row with its milestone; the `pending (STEP-…)` marks of STEP-M4A-010 are
  gone; the test fails on any missing or pending row and checks the
  SHA-256. Also: "no private-key export" ([OAS] 437) noted.
- Migration notes `docs/MIGRATION-1.0.md` (REQ-API-016): every item the
  steps added, each with what a 0.2.1 caller changes; the notes-vs-surface
  test passes; the upgrade path from 1.2.2 (key storage unreadable, wipe
  over plain HTTP, provision, TLS recovery; 1.2.x-derived keys and
  agreed-key ciphertexts not reproducible, [OAS] 452-463, 5155-5162).
- README: firmware 1.3.x only and `HEM_API_VERSION` (REQ-API-010); errors
  (REQ-API-002, 404/409/503); MSC/EPA behaviour (REQ-API-011, EPA default
  address [OAS] 592-606); browser use — CORS headers, 412 unreadable,
  private-network access, HSTS factory default off [OAS] 330
  (REQ-NET-011); custom TLS trust (REQ-NET-012); the test section with the
  virtual-HEM harness and a pointer to `docs/FW-1.3.1-DIFFERENCES.md`
  (REQ-TEST-016). `KNOWN-ISSUES.md` rewritten for 1.3.1 (ML-DSA lock vs
  the 30 s default timeout, ML-KEM implicit rejection, append-only store,
  the 2 s idle limit, login delays [OAS] 502, 7109-7111, 524-529, 52,
  734-739).
- TSDoc (REQ-API-007, REQ-AUTH-005): every public operation states its
  `Token scope:` (single, set or any valid token) and `Introduced in M<n>.`;
  the operation-docs test enforces it. Per-area TSDoc called out by the
  REQs: keys (REQ-KEY-001…009), verify semantics (REQ-OPS-004), raw
  signatures (REQ-OPS-006), cipher algorithms (REQ-OPS-008), decaps `alg`
  (REQ-OPS-012), agreed-key fields (REQ-OPS-015).
- ARCHITECTURE.md §6 quirks table and §11 risks: 1.2.2-only rows marked as
  history with the step that retired them (record edit).
- No code change beyond docs and doc tests. Size M.

**Definition of done**
- [ ] Coverage test green with no pending row; migration-notes test green.
- [ ] README, KNOWN-ISSUES, quirks table and TSDoc current; operation-docs test green.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live: no new test; the docs name the live suites and the difference log.
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
