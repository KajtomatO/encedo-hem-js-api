---
id: STEP-M3A-130
title: Docs, surface snapshot, conformance tables, 1.0.0 changelog draft, A gate
milestone: M3A
implements: ["REQ-API-007", "REQ-API-008", "REQ-API-012"]
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M3A-120"]
evidence:
  commits: ["d16e4de", "1a20b59"]
  tests: ["verifies: REQ-API-007 (tests/unit/operation-docs.node.test.ts, tests/unit/doc-check.test.ts)", "verifies: REQ-API-008 (tests/unit/surface.node.test.ts, tests/unit/surface.test.ts)", "verifies: REQ-API-012 (tests/unit/destructive-calls.node.test.ts, tests/unit/system-config-write.test.ts, tests/unit/conformance.test.ts)"]
  notes: "A gate 2026-11-03: npm run check — build, type-check, 125 files / 2828 tests passed in Node v24.21.0 and headless Chromium (2113 at the 0.2.1 release). Surface snapshot against tag v0.2.1: 0 entries removed or changed, 189 added. Operation-docs test covers the six namespaces (storage added) with scope, milestone and the mass-storage note; the conformance tables hold every operation description, now with fresh-device and restart columns. tests/unit/destructive-calls.node.test.ts: the five dedicated methods exist, updateConfig refuses wipeout and the other non-setting fields, and no exported input type carries an option named for one of the actions (the *Api namespaces and *Result types are excluded by design). Coverage check: 122 REQs, every M3A REQ verified except REQ-API-012, which this step's closing turns verified; no orphan tag, no unverified implemented REQ, no step without evidence. README: status paragraph, the M3 section (administration, power control, upgrades, factory-fresh device, storage, pairing), placeholders replaced; CHANGELOG: '## Unreleased — 1.0.0'; ARCHITECTURE.md §10: M3A gate recorded. The version bump and the release are M3B. The REQ-API-014 tag sits in the README (docs/ is not a scanned location; the document carries a comment tag too)."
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
- [x] Operation-docs test passes for every M3 operation; README and
      CHANGELOG updated.
- [x] Surface snapshot diff is additive only; conformance tables complete;
      the REQ-API-012 test passes and its boxes are ticked.
- [x] `npm run check` passes in Node 24 and Chromium; the coverage check
      reports no unimplemented or unverified M3A REQ and no orphan tag.
- [x] Gate result reported to the user and recorded in §10.
