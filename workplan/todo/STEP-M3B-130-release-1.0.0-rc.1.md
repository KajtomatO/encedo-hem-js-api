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
cancelled: null
---

**Goal:** `1.0.0-rc.1` is staged on npm under `rc` from the tag `v1.0.0-rc.1` through the release workflow and installs from the registry.

**Notes:**
- As for 0.2.1-rc.1: version bump, changelog, an annotated tag message
  drafted into a file for the user; the user merges to `main`, tags and
  pushes, approves the staged package; Claude verifies the install.

**Definition of done**
- [ ] Tag message drafted; staged package approved and verified from the registry.
