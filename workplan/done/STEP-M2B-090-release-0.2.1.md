---
id: STEP-M2B-090
title: Release 0.2.1
milestone: M2B
implements: ["REQ-BUILD-006", "REQ-BUILD-007"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#10-milestones"]
depends_on: ["STEP-M2B-080"]
evidence:
  commits: ["4d08d59"]
  tests: []
  notes: "2026-11-03: started after STEP-M2B-080 confirmed 0.2.1-rc.1 from the registry. package.json 0.2.1; CHANGELOG 0.2.1 entry dated 2026-11-03; npm run check: 99 files, 2111 tests (the pack-and-install test packs and imports 0.2.1). Waiting for the user: merge development into main, tag v0.2.1 on the merge commit and push it, approve the staged version, publish the draft release. Later on 2026-11-03: the user merged main into development (6fb07dc, on origin/development; origin/main stays at the rc merge 4dd6f6d), tagged v0.2.1 on it, pushed, and approved the staged version; release run 41667124900 green. From here: dist-tags latest 0.2.1 and rc 0.2.1-rc.1; publisher GitHub Actions through the trusted publisher with the user as approver; SLSA v1 provenance and registry signature verified by npm audit signatures; a fresh install of latest imports HemClient and the M2 operations. REQ-BUILD-007 rev 7 and REQ-BUILD-006 rev 6 ticked. The GitHub API lists no public release, so the draft release for v0.2.1 is not yet published; that and the draft pre-release for the rc remain the user's. 16:04 UTC: the user published the v0.2.1 release with the text drafted here (title v0.2.1, summary line, New / Changed / device findings / Install with the tarball integrity); the GitHub API lists it as published, not pre-release. Step closed; the user also asked that future releases publish the page automatically as encedo-hem-c-api does — a §6.2 analysis was approved the same day and is STEP-M2B-095."
reopened: []
cancelled: null
---

**Goal:** Version 0.2.1 is staged from the tag `v0.2.1`, approved by the user and visible on npm as `latest`; both BUILD requirements close.

**Notes:**
- Created at the §6.2 change of 2026-10-28 (release candidates first;
  tags never moved). Starts only after STEP-M2B-080 confirmed the release
  candidate from the registry.
- Here: `package.json` 0.2.1; the changelog date set to the release day;
  `npm run check` and the pack-and-install test pass.
- The user's part: merge `development` into `main`, create the tag
  `v0.2.1` on the merge commit and push it; approve the staged package on
  npmjs.com; publish the draft GitHub Release.
- Then: `npm view @kajtomato/encedo-hem-sdk version` is 0.2.1; tick the
  remaining boxes of REQ-BUILD-006 and REQ-BUILD-007 with the findings; the
  §4.3 run restores both to verified; §10 M2B entry notes the release.
- Never push; never touch a tag (CLAUDE.md).

**Definition of done**
- [x] `package.json` is 0.2.1; changelog dated; checks pass — 2026-11-03,
      99 files, 2111 tests.
- [x] The workflow run for `v0.2.1` is green, the user approved it, the
      registry shows 0.2.1 as `latest`, the GitHub Release is published —
      run green, approved, `latest` 0.2.1 on 2026-11-03; the user
      published the GitHub Release `v0.2.1` the same day.
- [x] REQ-BUILD-006 and REQ-BUILD-007: every open box ticked or carried by
      a recorded user decision; trace regenerated — boxes ticked
      2026-11-03 (REQ-BUILD-006 keeps its 1.0.0 box for M3B); the §4.3 run
      at the close of this step restores both to `verified`.
