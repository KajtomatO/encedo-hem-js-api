---
id: STEP-M3A-130
title: Docs, surface snapshot, conformance tables, 1.0.0 changelog draft, A gate
milestone: M3A
implements: ["REQ-API-007", "REQ-API-008", "REQ-API-012"]
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M3A-120"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** Every M3 operation is documented, in the surface snapshot and in the conformance tables; the five destructive actions are dedicated calls and nothing else can trigger them; README and an unreleased 1.0.0 changelog section describe M3; the A gate passes.

**Notes:**
- Operation-docs check covers `client.storage` and every new call
  (scope, `Introduced in M3.`, mass-storage note where flagged).
- Conformance tests walk `ALL_OPERATIONS`: every M3 operation appears in
  the scope, TLS-only, no-bearer, fresh-device and restart tables, matched
  against the reference's lists.
- REQ-API-012, boxes 2 and 3: a test asserts the five dedicated methods
  exist (`system.wipe`, `auth.provision`,
  `system.writeAttestationCertificate`, `system.installFirmware`,
  `system.shutdown`), that `updateConfig` rejects `wipeout`, and that no
  other public method's parameter type carries an option named for one of
  these actions (walk the emitted declarations as the operation-docs
  check does).
- README: an administration section (config write, CSR, TLS import,
  passphrase change, wipe), provisioning, upgrades (upload → check →
  install sequence), storage, pairing; the "comes with M3" placeholders
  in the status paragraph, the config-read bullet and the browser section
  are replaced. `CHANGELOG.md` gets `## Unreleased (1.0.0)`; the version
  bump and the release are M3B (REQ-BUILD-006).
- REQ-API-008: the snapshot diff against the 0.2.1 entries is additive
  only; review it entry by entry.
- A gate (ARCHITECTURE.md §8): `npm run check` in Node 24 and Chromium;
  every M3A REQ has `implements:` and `verifies:` tags; coverage check
  clean; the coverage document accounts for every operation in [YAML]
  (§10 gate condition). Record the gate in ARCHITECTURE.md §10 and report
  it in chat; M3B is decomposed only after it.

**Definition of done**
- [ ] Operation-docs test passes for every M3 operation; README and
      CHANGELOG updated.
- [ ] Surface snapshot diff is additive only; conformance tables complete;
      the REQ-API-012 test passes and its boxes are ticked.
- [ ] `npm run check` passes in Node 24 and Chromium; the coverage check
      reports no unimplemented or unverified M3A REQ and no orphan tag.
- [ ] Gate result reported to the user and recorded in §10.
