---
id: STEP-M3B-015
title: The manual cycle, run by the user: wipe, provisioning, key, signing, master login, wipe
milestone: M3B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones"]
depends_on: ["STEP-M3B-010"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: "Superseded by the firmware 1.3.1 milestone M4 (user decision 2026-11-29): 1.2.2 hardware verification abandoned; the cycle script becomes the seed of the virtual-HEM init helper (STEP-M4A-060); its device criteria carried to M4B (STEP-M4B-010) or resolved by decision"
---

**Goal:** The user has run `scripts/m3b-cycle.mjs` against the device they chose; its log settles the device criteria of wipe, provisioning, fresh-device mode, the master role and the dropped-connection reports.

**Notes:**
- Attended and destructive: the script starts from a factory-fresh device
  (it stops on an initialised one; the user wipes it beforehand by other
  means — user decision 2026-11-03), provisions it with new passphrases,
  creates a key, signs, logs in as master, wipes, and offers the TLS
  recovery and a reboot (phase F) so the device serves HTTPS again; when
  phase F is skipped the device serves plain HTTP only until STEP-M3B-020.
- The user runs it (`npm run build && node scripts/m3b-cycle.mjs`); the
  log `tmp/m3b-cycle.log` is the evidence. Claude reads the log, records
  the findings next to the `(M3B)` boxes of REQ-SYS-016, REQ-SYS-017,
  REQ-AUTH-021, REQ-AUTH-022, REQ-AUTH-010 (master role, carried from
  M1B) and REQ-API-013 (how the Node transport reported the wipe), and
  updates the device-facts in ARCHITECTURE.md where they differ.
- `implements` is empty: the step settles device criteria of REQs that
  are already verified on unit tests.

**Definition of done**
- [ ] The log of a complete run is in hand and quoted in the evidence.
- [ ] Findings written next to the `(M3B)` boxes named above; boxes ticked or carried with a recorded decision.
- [ ] ARCHITECTURE.md §6/§11 updated where the device differed from the sources.
