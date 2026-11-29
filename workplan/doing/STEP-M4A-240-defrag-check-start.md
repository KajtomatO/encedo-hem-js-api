---
id: STEP-M4A-240
title: "Defragmentation check and start"
milestone: M4A
implements: ["REQ-API-012", "REQ-API-013", "REQ-SYS-038", "REQ-SYS-039", "REQ-TEST-004"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `system.defragCheck()` returns the key-storage reclaim report, and `system.defragStart()` requests the reclaim, treats the 202 and the following restart as success, drops the token cache, and reports a 409 with its report and a 503 as "retry later".

**Notes:**
- `GET /api/system/defrag/check` [OAS] 3946-4015 (report
  `SystemOpsDefragReport` 11169-11216; 503 "no RAM now" 4008-4014);
  `GET /api/system/defrag/start` [OAS] 4016-4120 (202, then a restart;
  409 carries the JSON report; 503 4116-4120). Append-only storage
  [OAS] 524-529; a restart kills every bearer [OAS] 216-221.
- `src/api/system.ts` / `src/api/core.ts`: `defragCheck`, `defragStart`
  (dedicated call, REQ-API-012) on a restart helper like `invokeRestart`
  that accepts 202 and a dropped connection (REQ-API-013) and empties the
  token cache; typed access to the 409 report (`error.body`).
- Unit: report parsing, 202 and drop, 409 and 503. Live (integration):
  check after creating and deleting test keys. Live (disposable,
  REQ-TEST-004): start → the module restarts → a login through the clock
  recovery → keys created before still usable.
- Not on the simulator: 503, 500, a 409 with a report, non-zero invalid/
  broken counters — difference-log rows. `(M4B)`: REQ-SYS-038, 039. Size M.

**Definition of done**
- [ ] Both calls bound; the restart treated as success; cache dropped; 409/503 semantics documented.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
