---
id: STEP-M3B-120
title: B gate
milestone: M3B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones"]
depends_on: ["STEP-M3B-015", "STEP-M3B-020", "STEP-M3B-030", "STEP-M3B-040", "STEP-M3B-050", "STEP-M3B-060", "STEP-M3B-070", "STEP-M3B-080", "STEP-M3B-090", "STEP-M3B-100", "STEP-M3B-110"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: "Superseded by the firmware 1.3.1 milestone M4 (user decision 2026-11-29): 1.2.2 hardware verification abandoned; replaced by the M4A gate (STEP-M4A-290) and the M4B physical validation (STEP-M4B-010)"
---

**Goal:** The integration suite is green on the device, every attended check was performed, every `(M3B)` criterion is resolved or carried by decision; the gate is recorded in ARCHITECTURE.md §10.

**Notes:**
- `npm run test:integration` on the device after a cold boot; the
  coverage check is clean; §10 and §11 updated; CHANGELOG `1.0.0` dated.

**Definition of done**
- [ ] Integration suite green on the device; coverage check clean; gate recorded in §10 and reported.
