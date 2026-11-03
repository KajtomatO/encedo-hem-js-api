---
id: STEP-M3A-120
title: Coverage document for all 58 operations
milestone: M3A
implements: ["REQ-API-014"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#10-milestones"]
depends_on: ["STEP-M3A-010", "STEP-M3A-020", "STEP-M3A-040", "STEP-M3A-050", "STEP-M3A-060", "STEP-M3A-070", "STEP-M3A-080", "STEP-M3A-090", "STEP-M3A-100", "STEP-M3A-110"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `docs/COVERAGE.md` maps every operation of the 1.2.2 reference to the public call that covers it, and a unit test fails when an operation id of the reference is missing from it.

**Notes:**
- One row per `operationId` of `ref/api/hem-api-1.2.2.yaml` (58):
  operation id, method and path, public call, milestone, note. Path
  variants hidden behind one call are listed under that call: the three
  key-list paths (`keys.list`), the two log-list paths (`logger.list`),
  the three unlock paths (`storage.unlock`), check-in GET and POST
  (`system.checkin` plus the two step calls), the login challenge and
  proof (internal to `auth.login`), approval request and redeem.
- An exclusions section states what is not covered and why: everything
  under `/api/diag/` (diagnostic firmware only, D11), and endpoints
  outside the 1.2.2 reference (for example the bootloader upload the C
  client lists for diagnostic builds [C-SDK]).
- Test `tests/unit/coverage-doc.node.test.ts` (Node project: it reads the
  reference and the document from disk): every `operationId:` in the yaml
  appears in the document; every `ALL_OPERATIONS` path appears; the count
  is 58. A second check that every public call named in the document
  exists in the surface snapshot.
- README links the document from the status paragraph.
- STEP-M3A-030 was removed from the dependencies on 2026-11-03: it waits
  for the re-approval of REQ-SYS-013, and the document can name the two
  calls it adds (`system.wipe`, `auth.changePassphrase`) under
  `postSystemConfig` as landing with that step. STEP-M3A-130 still needs
  030 through the A-gate condition.

**Definition of done**
- [ ] `docs/COVERAGE.md` with all 58 rows, variants grouped, exclusions
      stated.
- [ ] The unit test passes and fails when a row is removed (checked once
      by hand, noted in evidence).
- [ ] `implements:` (the document) and `verifies:` tags exist; the
      acceptance boxes of REQ-API-014 are ticked (revision bumped).
- [ ] `npm run check` passes.
