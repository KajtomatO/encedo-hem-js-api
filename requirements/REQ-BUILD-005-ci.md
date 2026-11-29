---
id: REQ-BUILD-005
title: Continuous integration for build and unit tests
status: verified
priority: must
revision: 4
source: ARCHITECTURE.md §8; ARCHITECTURE.md §1; user decision 2026-11-29 (standing approval; the live CI job on workflow_dispatch and v* tags only, pushes and pull requests stay unit-only)
depends_on: ["REQ-TEST-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#9-directory-layout"]
---

# Continuous integration for build and unit tests

A continuous-integration workflow SHALL build the package, type-check it and
run the unit suite in Node.js 24 and in a headless browser on every push and
pull request.

**Rationale:** The A gate is defined by these checks, so they need one
scripted definition that runs the same way locally and in CI. From M4 the
live suites also run in CI, against a virtual HEM the job starts itself,
but only in a separate workflow on `workflow_dispatch` and `v*` tags
(REQ-BUILD-008; user decision 2026-11-29); this workflow stays unit-only,
and its criteria are unchanged. Revision 4: rationale only. Introduced in
M1.

**Acceptance criteria:**
- [x] A workflow file under `.github/workflows/` runs install, build,
      type-check and both unit runs.
- [x] The workflow runs no integration or attended test and holds no device
      credentials.
- [x] One npm script runs the same checks locally; the A gate uses that
      local run.
