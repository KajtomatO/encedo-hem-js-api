---
id: STEP-M3B-110
title: Carried items: disallowed browser origin, expired certificate, the open REQ-KEY-009 box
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
cancelled: "Superseded by the firmware 1.3.1 milestone M4 (user decision 2026-11-29): 1.2.2 hardware verification abandoned; the disallowed browser origin (REQ-NET-011) is carried to STEP-M4B-010; the expired certificate (REQ-NET-006) became a unit test with a local HTTPS server (STEP-M4A-260); the REQ-KEY-009 SECP box became a criterion of the derive redesign (STEP-M4A-120), since 1.3.1 derives SECP keys (OAS 5158, 5164-5167)"
---

**Goal:** Each item carried from M1B and M2B is either settled on the device or carried again by a recorded user decision.

**Notes:**
- REQ-NET-011: the device's allow-list is `*`; settling the disallowed
  case needs a temporary allow-list change through `updateConfig` and a
  browser run, then the restore — attended.
- REQ-NET-006 expired certificate: no expired certificate is available;
  proposal: carry with a decision.
- REQ-KEY-009 `(M2B)` box: the device derives no `SECP*` key (quirk 21);
  proposal: drop the box by decision.

**Definition of done**
- [ ] Each item settled or carried with the decision written in the REQ.
