---
id: STEP-M3B-130
title: Release candidate 1.0.0-rc.1
milestone: M3B
implements: ["REQ-BUILD-006"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M3B-120"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: "Superseded by the firmware 1.3.1 milestone M4 (user decision 2026-11-29): 1.2.2 hardware verification abandoned; the release candidate 1.0.0-rc.1 is cut at the M4A gate instead (STEP-M4A-290)"
---

**Goal:** `1.0.0-rc.1` is staged on npm under `rc` from the tag `v1.0.0-rc.1` through the release workflow and installs from the registry.

**Notes:**
- As for 0.2.1-rc.1: version bump, changelog, an annotated tag message
  drafted into a file for the user; the user merges to `main`, tags and
  pushes, approves the staged package; Claude verifies the install.

**Definition of done**
- [ ] Tag message drafted; staged package approved and verified from the registry.
