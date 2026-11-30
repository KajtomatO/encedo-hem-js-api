---
id: STEP-M4A-270
title: "Documentation: COVERAGE against OAS 1.3.1, README, migration notes 0.2.1 to 1.0.0, quirks table, KNOWN-ISSUES, CHANGELOG, TSDoc scope lines"
milestone: M4A
implements: ["REQ-API-002", "REQ-API-007", "REQ-API-010", "REQ-API-011", "REQ-API-016", "REQ-API-017", "REQ-AUTH-005", "REQ-KEY-001", "REQ-KEY-002", "REQ-KEY-003", "REQ-KEY-006", "REQ-KEY-007", "REQ-KEY-008", "REQ-KEY-009", "REQ-OPS-004", "REQ-OPS-006", "REQ-OPS-008", "REQ-OPS-012", "REQ-OPS-015", "REQ-NET-011", "REQ-NET-012", "REQ-TEST-016"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours", "ARCHITECTURE.md#11-risks--open-questions"]
depends_on: ["STEP-M4A-080", "STEP-M4A-090", "STEP-M4A-100", "STEP-M4A-110", "STEP-M4A-120", "STEP-M4A-130", "STEP-M4A-140", "STEP-M4A-150", "STEP-M4A-160", "STEP-M4A-170", "STEP-M4A-180", "STEP-M4A-190", "STEP-M4A-200", "STEP-M4A-210", "STEP-M4A-220", "STEP-M4A-230", "STEP-M4A-240", "STEP-M4A-250", "STEP-M4A-260"]
evidence:
  commits: ["2867f89", "ee62fc0", "848d3e0", "597fcc8", "ed6edc8", "1c44f75"]
  tests: ["verifies: REQ-API-017 (tests/unit/coverage-doc.node.test.ts: no pending row, 73 bound rows, per-call milestone against the emitted TSDoc, 'One call, several operations', private-key export note; negative run: a pending row, a wrong milestone and an incomplete variant list each fail)", "verifies: REQ-API-007 (tests/unit/operation-docs.node.test.ts: the 41 operations of 0.2.1 keep the milestones of their tag-v0.2.1 declarations, the 28 M3 ones state M3, the 17 others M4; tests/unit/coverage-doc.node.test.ts)", "verifies: REQ-API-016 (tests/unit/migration-notes.node.test.ts: no done / planned marker or step id, the upgrade path; tests/unit/cipher-docs.node.test.ts without the marker)", "verifies: REQ-API-002, REQ-API-010, REQ-API-011, REQ-API-017, REQ-KEY-007, REQ-NET-011, REQ-NET-012, REQ-TEST-016 (tests/unit/readme.node.test.ts: status block, error classes and 1.3.1 meanings, PPA / EPA, key-storage reclaim, HSTS and the upgrade, the live suites and the difference log)", "verifies: REQ-AUTH-005 (tests/unit/architecture-scopes.node.test.ts: every bound operation's declared scope in a section 6 row of its group; negative run recorded; the quirks-table check in the same file)", "tests/unit/known-issues.node.test.ts (the five firmware 1.3.1 entries, entry format)", "npm run check: 182 files, 7252 passed, 2 skipped (Node 24 and Chromium), 2026-11-30", "live: npm run live:local -- --policy both, run 20261130T001006Z, PASSED (both legs: integration 26 files / 170 tests, disposable 12 files / 42 passed, 2 skipped; leak check clean)"]
  notes: "Docs (2026-11-30): docs/COVERAGE.md has no pending row; the milestone column names each call's milestone as its TSDoc states it (rows whose calls differ: 'M1; `keys.createWithRecord` M4'; rows bound in M4 through an option of an older call now carry that call's milestone with 'the option since M4' in the note: key list with public keys M1, plain unlock M3, logger page size M2, attestation nonce M3); keys.listAll named on GET /api/keymgmt/list/{offset}/{limit}, system.checkin on both check-in rows; new section 'One call, several operations' (auth.login, system.checkin, system.attestation, keys.list, keys.listAll, crypto.random, storage.unlock, logger.list); derive row rewritten for the HKDF-SHA512 redesign (OAS 5142-5162); 'no private-key export' (OAS 437) under Out of scope. docs/MIGRATION-1.0.md: all 'Done'/'planned' markers and step ids removed, 'on the development branch' reworded as 'in the unreleased M3 code' with an intro sentence; the upgrade item is now the six-step path (decrypt first, upgrade, wipe over plain HTTP with HSTS note OAS 330, check-in + provision OAS 863/437, TLS recovery / importTls / bootstrapEpa, recreate keys) and what does not come back (1.2.x-derived keys OAS 5155-5162, agreed-key material OAS 497-501, ECB). README: status block for 1.0.0 (no 'step that binds it'); Errors lists HemNotFoundError (404) and HemRemoteLockError (503) and the 1.3.1 meanings of 404/406/409/503 (OAS 334-358, 157-166) incl. HemDefragRefusedError; new 'Hardware builds: PPA and EPA' (OAS 26-35, 592-606, 78, 107); daily-usage and full-specification intros name M4; 'Key-storage reclaim' reworked (append-only store OAS 524-529, the three outcomes of defragStart as a list, 503 retry, broken ranges; the unsourced 'fix or delete those records' left out); browser HSTS bullet; TLS section 'After the upgrade from firmware 1.2.2' (no HTTPS until wiped and initialised, HSTS, OAS 330, 422, 452-463; REQ-NET-012 box 5) and the Caddy-root use; Development names the loopback publish, port, pin file and the integration / disposable suites. KNOWN-ISSUES.md: intro for 1.3.1 and five OPEN entries in the file's format (ML-DSA lock vs DEFAULT_TIMEOUT_MS OAS 502; ML-KEM / X-Wing implicit rejection OAS 7109-7111; append-only store OAS 349, 524-529; 2 s idle close OAS 52, 424; login delays OAS 734-739). ARCHITECTURE.md: section 6 quirks table — every Handling cell starts with 'History' (with the retiring step) or 'Still applies'; rows 1, 3, 6, 7, 9, 13, 16, 18, 19 newly marked history, 8, 10, 11, 14, 15, 17, 20 as still applying, 2/4/5/12/21 normalised (no ', done'); section 11 risks 16 (documented), 17 (contained, STEP-M4A-240) and 20 (resolved for the dev machine at STEP-M4A-060, ::1 only, both loopback addresses published) updated. CHANGELOG Unreleased: the contract-baseline bullet no longer speaks of unbound operations; new 'Documentation for 1.0.0' bullet. TSDoc: no source change; the operation-docs check now also enforces M4 for the 17 operations added for 1.3.1 (REQ-API-007 box 5). REQ-API-002 grep (box 6): `grep -rn 406 src | grep -i 'not found|already|exist|missing|unknown'` leaves only the OAS-specified 406s (crypto.hmac OAS 5348-5351, provisioning certificate already stored OAS 2990/3056, ext/token unknown pairing OAS 1515-1525) and 'was 406 on 1.2.2' history notes. Surface: npm run surface:update — tests/surface/public-api.txt unchanged (no code change), so no migration-notes item. REQ boxes ticked (revision bumped): REQ-API-002 rev 10 (class/binding docs + grep; live five cases on run 20261130T001006Z), REQ-API-007 rev 7 (box 5), REQ-API-016 rev 3 (box 3 evidence: markers removed, upgrade path), REQ-API-017 rev 3 (boxes 2-5), REQ-AUTH-005 rev 10 (box 1: conformance + new section 6 check; live box on run 20261130T001006Z), REQ-NET-012 rev 10 (box 4 written at STEP-M4A-260, box 5 here), REQ-OPS-004 rev 5 (live box, evidence in REQ-OPS-005/007/014 plus this run). Not ticked: REQ-NET-011 box 4 (live CORS on a disposable module from headless Chromium) — no M4A step covers it and this step allows no code beyond docs and doc tests, so REQ-NET-011 stays needs-reverify (already on the STEP-M4A-290 review list); REQ-API-016 box 4 (gate re-check, STEP-M4A-290 / STEP-M4B-020); every (M4B) box. The other REQs of this step (REQ-API-010, REQ-API-011, REQ-KEY-001/002/003/006/007/008/009, REQ-OPS-006/008/012/015, REQ-TEST-016) have only (M4B) boxes open: the step's documentation for them is done, and the trace run at the finalisation sets their status. Live (2026-11-30): no new live test and no library code changed; run 20261130T001006Z with `npm run live:local -- --policy both` (EHEM_PLAYGROUND_SOURCE set to a local clone of hem-playground) (hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17, manager 171dde8, manager/sdk 612d14c, fwv 'Encedo nGINE FW v1.3.1-sim', hwv 'PPA rev 2.2') PASSED on both legs (none, all): integration 26 files / 170 passed, disposable 12 files / 42 passed, 2 skipped, leak check clean — run as evidence for the live boxes ticked above (errors: wrong passphrase 401, keymgmt:list token on HMAC 403, missing key 404 on get and delete, import twice 409, altered unwrap 406). Decisions (standing approval, appended to the STEP-M4A-290 review list): per-call milestones in COVERAGE (not per-operation); the two coverage corrections (listAll, checkin); KNOWN-ISSUES behaviours as OPEN entries; the live boxes of REQ-API-002 / REQ-AUTH-005 / REQ-OPS-004 ticked on this step's run; REQ-NET-011 box 4 left open. Trace matrix not regenerated (finalisation)."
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
- [x] Coverage test green with no pending row; migration-notes test green.
- [x] README, KNOWN-ISSUES, quirks table and TSDoc current; operation-docs test green.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live: no new test; the docs name the live suites and the difference log.
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
