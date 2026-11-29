---
id: STEP-M3B-040
title: Passphrase change and change back, attended
milestone: M3B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour"]
depends_on: ["STEP-M3B-020"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: "Superseded by the firmware 1.3.1 milestone M4 (user decision 2026-11-29): 1.2.2 hardware verification abandoned; the 1.3.1 passphrase change with the current-key proof is STEP-M4A-090 (virtual HEM); the physical-unit rotation is carried to STEP-M4B-010"
---

**Goal:** `auth.changePassphrase` rotates the user key of the device to a new passphrase and back; logins with the new passphrase work in between.

**Notes:**
- Attended: the user confirms before each rotation; the test passphrase
  of `hem.env` is restored at the end. Record whether the device accepted
  the proof as computed (the `userkey_hmac` formula was never confirmed
  on a device) and the login result afterwards. Settles REQ-SYS-013.

**Definition of done**
- [ ] Rotation forward and back succeeded; a login with the new passphrase worked in between; finding next to the `(M3B)` box.
