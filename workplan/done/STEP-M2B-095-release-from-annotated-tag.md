---
id: STEP-M2B-095
title: Release workflow publishes the GitHub Release from the annotated tag
milestone: M2B
implements: ["REQ-BUILD-006", "REQ-BUILD-007"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#8-testing-policy"]
depends_on: ["STEP-M2B-090"]
evidence:
  commits: ["c66c8db"]
  tests: ["tests/unit/release.node.test.ts"]
  notes: "2026-11-03: release.yml reads the tag object through the GitHub API (gh api git/ref/tags → type must be tag → git/tags/<sha> message, signature block stripped) into release-notes.md right after the tag check and before npm stage publish; after staging it appends the install block (npm install <name>@<version>, dist-tag, integrity from npm pack --dry-run --json) and runs gh release create without --draft, --prerelease for a hyphenated version. Unit test: the annotation step runs against a stubbed gh (annotated, annotated+signature, lightweight → exit 1 with the ::error:: line and no file, empty message → fail); the awk/CHANGELOG test is gone. Local check: npm pack --dry-run integrity of this tree equals the registry dist.integrity of 0.2.1 (same tarball), so the block will show the registry hash. npm run check: 99 files, 2113 tests. Not exercised live: the first annotated tag is the next rc (open (M2B) box of REQ-BUILD-007); the user decides whether that is 0.2.2-rc.1 now or 1.0.0-rc.1 after M3B."
reopened: []
cancelled: null
---

**Goal:** The release workflow publishes the GitHub Release itself, with the annotated tag's message as its text and an install block, the way https://github.com/KajtomatO/encedo-hem-c-api releases; a lightweight tag fails before anything is staged.

**Notes:**
- User decision 2026-11-03 after the 0.2.1 release, whose draft pages the
  user had to fill and publish by hand: "mimic the way c-api does release
  automatically". §6.2 impact analysis approved the same day: REQ-BUILD-007
  rev 8 (statement and criteria), REQ-BUILD-006 rev 7 (§4 wording only),
  ARCHITECTURE §4, CLAUDE.md Git bullet; the gap between the public release
  page and the npm approval is accepted; rc tags stay `-rc.N`.
- The C API way (its release workflow and release-notes script): the job
  runs on `v*` tags, the title is the tag name, the text is the annotated
  tag's message read through the GitHub API (a lightweight tag fails), `-rc`
  tags are pre-releases, the workflow publishes the release. Here the
  checksum block becomes an install block: package, version, dist-tag,
  tarball integrity from `npm pack --dry-run --json`.
- From now on each release step drafts the tag message into a file and the
  user runs `git tag -a vX.Y.Z[-rc.N] -F <file>` on the merge commit and
  pushes the tag. All earlier tags are lightweight; the first live run of
  this path is the next release candidate (open `(M2B)` box of
  REQ-BUILD-007).
- Never push; never touch a tag (CLAUDE.md).

**Definition of done**
- [x] `release.yml`: the release text is read from the annotated tag before
      the npm stage step (lightweight or empty → the job fails), the install
      block is appended, `gh release create` without `--draft`, pre-release
      for a hyphenated version; `tests/unit/release.node.test.ts` runs the
      annotation step against a stubbed `gh` and checks the rest.
- [x] REQ-BUILD-007 rev 8 and REQ-BUILD-006 rev 7 recorded; ARCHITECTURE §4,
      CLAUDE.md and the CHANGELOG (`Unreleased`) updated; `npm run check`
      green; trace regenerated.
