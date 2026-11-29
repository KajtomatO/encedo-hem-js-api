---
id: STEP-M4A-110
title: "Key update field by field"
milestone: M4A
implements: ["REQ-KEY-006", "REQ-KEY-014"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-100"]
evidence:
  commits: []
  tests: []
  notes: null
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
- [ ] Per-field update with local refusal of an empty update; semantics in TSDoc and migration notes.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
