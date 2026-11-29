---
id: STEP-M3B-070
title: Storage lock and unlock live
milestone: M3B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
depends_on: ["STEP-M3B-020"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: "Superseded by the firmware 1.3.1 milestone M4 (user decision 2026-11-29): 1.2.2 hardware verification abandoned; storage lock/unlock run on the virtual HEM in STEP-M4A-210; what the USB host sees is carried to STEP-M4B-010"
---

**Goal:** `storage.lock` and `storage.unlock` are run on the device; which unlock paths the firmware accepts is recorded.

**Notes:**
- Attended: changes what the USB host sees; the user confirms and
  reports what the host shows. Try `ro` and `rw` on slot 0 (and 1 if the
  device has it); record the status codes, including the firmware defect
  the C client noted. Settles REQ-SYS-030 and 031.

**Definition of done**
- [ ] Findings next to the `(M3B)` boxes, including the accepted path variants.
