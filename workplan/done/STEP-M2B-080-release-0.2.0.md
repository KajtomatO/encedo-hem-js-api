---
id: STEP-M2B-080
title: Release candidate 0.2.1-rc.1 — first run of the release workflow
milestone: M2B
implements: ["REQ-BUILD-006", "REQ-BUILD-007"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#10-milestones"]
depends_on: ["STEP-M2B-075"]
evidence:
  commits: ["ac796c0", "0f1a8ee", "d69b736", "5d87d78"]
  tests: ["tests/unit/pack-install.node.test.ts", "tests/unit/package.node.test.ts", "tests/unit/release.node.test.ts"]
  notes: "2026-10-27: version 0.2.0; CHANGELOG 0.2.0 entry dated with the M2 operations and the device findings of STEP-M2B-010…075 (SECP mode default, no SECP derive, 32-byte ECDH secrets, AES IV/tag, ML-DSA 795, generation times, locked current log file, the device hang); README status for 0.2.0, M3 next; REQ-BUILD-006 rev 3. Full check: 99 files, 2107 tests; the pack-and-install test packed kajtomato-encedo-hem-sdk-0.2.0.tgz and imported it. Waiting for the user: trusted publisher on npmjs.com, then the v0.2.0 tag; the workflow result closes REQ-BUILD-007 and this step. 2026-10-28: the user merged development into main (e081bf0) and pushed v0.2.0; the workflow passed every check and signed the provenance, then npm publish → 403 OIDC permission denied for this action. Fix on our side: package.json now names the repository (repository.url must match the GitHub repository per the npm trusted-publishing docs), with a unit test. Left to the user: the trusted publisher must allow direct npm publish (post-2026-09-03 defaults allow only npm stage publish; recreate the connection if needed), then re-tag v0.2.0 on the merged fix and push the tag again. User decision 2026-10-28: the workflow stages instead (npm stage publish, draft GitHub Release) — §6.2 impact analysis approved, REQ-BUILD-007 rev 4 reworked inside this step (release.yml, release.node.test.ts, CHANGELOG bullet); STEP-M2A-080 not reopened. User rules 2026-10-28 (after I proposed moving the tag): tags are never moved or deleted, and a release candidate precedes every release — §6.2 analysis approved: 0.2.0 skipped, this step becomes the release candidate 0.2.1-rc.1 (package.json 0.2.1-rc.1; workflow stages a hyphenated version under dist-tag rc with a draft pre-release and the final version's changelog section; CHANGELOG entry renamed 0.2.1 with the note; ARCHITECTURE §4 and CLAUDE.md record the rules; REQ-BUILD-006 rev 4 and REQ-BUILD-007 rev 5 in needs-reverify); the final release is STEP-M2B-090. 2026-11-03: the user merged development into main (4dd6f6d), pushed the tag v0.2.1-rc.1 on it and approved the staged version; release run 41664724928 green (every step, dry run skipped). Verified from here: dist-tag rc → 0.2.1-rc.1, latest still 0.1.0; published by GitHub Actions through the trusted publisher, approver the user; SLSA v1 provenance attestation and registry signature present (npm audit signatures: one verified attestation); an install of @rc into an empty Node 24 ESM project imports HemClient and the M2 operations. The Actions history also shows two failed runs of 2026-10-28 on tags v0.2.0-rc and v0.2.1-rc at f0ec613 that no longer exist on origin; the tag v0.2.0 is no longer on origin either (both the user's doing, no action from here). REQ-BUILD-007 rev 6: the (user) trusted-publisher box and the rc box ticked; REQ-BUILD-006 rev 5: rc evidence recorded in the still-open final-tag box."
reopened: []
cancelled: null
---

**Goal:** The release candidate 0.2.1-rc.1 goes through the release workflow end to end: staged on npm under `rc` from the tag `v0.2.1-rc.1`, approved by the user, installed from the registry.

**Notes:**
- History: this step started as "Release 0.2.0". 0.2.0 was tagged on
  2026-10-28 and npm refused the workflow's `npm publish` (403, see
  REQ-BUILD-007). The user decided: staged publishing, no moving of tags,
  and a release candidate before every release. 0.2.0 is skipped.
- Done here: `package.json` 0.2.1-rc.1; `CHANGELOG.md` entry `## 0.2.1`
  (with the 0.2.0 note; the M2 operations and device findings); README
  status 0.2.1; `release.yml` stages a hyphenated version under the
  dist-tag `rc`, draft pre-release, changelog section of the final
  version; unit tests run the kind step for both kinds; `package.json`
  names the repository (npm requirement).
- The user's part, in this order: trusted publisher for `release.yml`
  exists on npmjs.com; merge `development` into `main`; create the tag
  `v0.2.1-rc.1` on the merge commit and push it; when the run is green,
  approve the staged package on npmjs.com (Staged Packages, 2FA); the
  draft pre-release may stay a draft or be published, the user's choice.
- Then from here (read-only against the registry): `npm view
  @kajtomato/encedo-hem-sdk@rc version` is 0.2.1-rc.1 and an install into
  a scratch project imports; record whether provenance is shown and
  whether the staged publish validated the trusted publisher.
- Never push; never touch a tag (CLAUDE.md).

**Definition of done**
- [x] `package.json` is 0.2.1-rc.1; the changelog has the 0.2.1 entry with
      the M2 operations, the device findings and the 0.2.0 note; README
      status updated.
- [x] Pack-and-install test and `npm run check` pass; the workflow handles
      pre-release and final versions (unit-tested).
- [x] The workflow run for `v0.2.1-rc.1` is green, the user approved the
      staged package, and `@kajtomato/encedo-hem-sdk@rc` installs from the
      registry; the REQ-BUILD-007 rc box ticked with the findings —
      2026-11-03, see the evidence notes.
