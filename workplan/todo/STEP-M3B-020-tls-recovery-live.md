---
id: STEP-M3B-020
title: TLS recovery live: restore HTTPS on the wiped device
milestone: M3B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#11-risks--open-questions"]
depends_on: ["STEP-M3B-015"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: "Superseded by the firmware 1.3.1 milestone M4 (user decision 2026-11-29): 1.2.2 hardware verification abandoned; the TLS recovery on the physical unit after its upgrade and wipe is carried to STEP-M4B-010 (REQ-SYS-032); the 1.3.1 genuine format is STEP-M4A-220"
---

**Goal:** `system.recoverTls()` restores the TLS material of the wiped development device; after a reboot it serves HTTPS with a valid certificate.

**Notes:**
- Attended: against the device's `http://` URL after the cycle's wipe;
  the user confirms before the config write and before the reboot. Needs
  outbound HTTPS to `api.encedo.com`. Record `rebootRequired`, the time
  until the device serves HTTPS again and the certificate served
  (subject, validity), as hem-tool's recovery reports them.
- Settles the `(M3B)` box of REQ-SYS-032 and closes §11 risk 7 if the
  certificate is valid.

**Definition of done**
- [ ] The device serves HTTPS again after the recovery and a reboot; the finding is written next to REQ-SYS-032's `(M3B)` box.
- [ ] ARCHITECTURE.md §11 risk 7 updated.
