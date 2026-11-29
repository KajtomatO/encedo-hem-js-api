---
id: STEP-M3B-100
title: USB mode and shutdown, attended, last actions of a session
milestone: M3B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
depends_on: ["STEP-M3B-030", "STEP-M3B-040", "STEP-M3B-050", "STEP-M3B-060", "STEP-M3B-070", "STEP-M3B-080"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: "Superseded by the firmware 1.3.1 milestone M4 (user decision 2026-11-29): 1.2.2 hardware verification abandoned; USB mode and shutdown run in the disposable class on the virtual HEM (STEP-M4A-250, shutdown last); the physical unit's USB behaviour is carried to STEP-M4B-010"
---

**Goal:** `system.rebootIntoUsbMode()` and `system.shutdown()` are run once each; what the device presents over USB and the transport reports are recorded.

**Notes:**
- Attended and disruptive: each needs the user to power-cycle the device
  afterwards; shutdown is the last action of the session. Settles
  REQ-SYS-026 and REQ-SYS-028.

**Definition of done**
- [ ] Findings next to the `(M3B)` boxes of REQ-SYS-026 and REQ-SYS-028.
