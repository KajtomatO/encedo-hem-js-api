---
id: STEP-M3B-060
title: Reboot: dropped-connection reports and time to answer
milestone: M3B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#7-transport"]
depends_on: ["STEP-M3B-020"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `system.reboot()` is run on the device; what the Node transport reports (acknowledged or dropped, `requestSent`) and the time until the device answers again are recorded.

**Notes:**
- Attended (disruptive): the user confirms; the device reboots and its
  clock resets, so the next login runs a check-in. Run twice to see both
  outcomes if they differ. Settles REQ-SYS-029 and REQ-API-013's `(M3B)`
  box for reboot; the browser transport is not probed here (noted).

**Definition of done**
- [ ] Findings next to the `(M3B)` boxes of REQ-SYS-029 and REQ-API-013.
