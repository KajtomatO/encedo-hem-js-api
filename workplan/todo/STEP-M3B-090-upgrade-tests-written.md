---
id: STEP-M3B-090
title: Upgrade tests written, gated on image files, recorded as not run
milestone: M3B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy"]
depends_on: []
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** Integration tests for firmware and dashboard upload, check, install and activation exist, skip unless `EHEM_TEST_FIRMWARE_IMAGE` / `EHEM_TEST_DASHBOARD_ARCHIVE` name files, and their `(M3B)` boxes carry the decision that they were not run.

**Notes:**
- User decision 2026-11-03: no images are available; implement the tests,
  leave them untested on hardware. The install and activation tests are
  attended (disruptive) and additionally need `EHEM_ALLOW_DISRUPTIVE=1`.
  Record "not run: no image (user decision 2026-11-03)" next to the
  `(M3B)` boxes of REQ-SYS-020 to 025.

**Definition of done**
- [ ] Tests exist and are skipped without the variables (harness test proves the gating).
- [ ] The six `(M3B)` boxes carry the recorded decision.
