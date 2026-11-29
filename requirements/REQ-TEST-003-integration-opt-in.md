---
id: REQ-TEST-003
title: Device tests run only when explicitly configured
status: verified
priority: must
revision: 4
source: start_point G22; ARCHITECTURE.md §8; user decision 2026-11-29 (local virtual HEM runs, CI live job on workflow_dispatch and v* tags only)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#1-decisions-fixed"]
---

# Device tests run only when explicitly configured

Tests that contact a real device SHALL run only when the test environment
explicitly provides the device URL, and be reported as skipped otherwise.

**Rationale:** A machine without a device, every push and pull-request CI
run, the release workflow and a fresh clone must stay green. Nobody should
reach a device — a real HSM or a virtual one — by running the default test
command. Introduced in M1B.

Amended 2026-11-29 (record only, M4): there are now two kinds of
configured run besides the developer's run against a physical device: the
local runs against a fresh hem-playground module started for that run
(REQ-TEST-007), and in CI the live workflow of REQ-BUILD-008, which starts
its own module on the runner's loopback and sets the URL for its own steps
only, on `workflow_dispatch` and `v*` tags (user decision 2026-11-29).
Pushes and pull requests stay unit-only, so the skip rule is still what
keeps every other job green; the statement and the criteria are unchanged.
The last criterion is history: REQ-TEST-005 is superseded, and its
successors for firmware 1.3.1 (REQ-TEST-007 to REQ-TEST-016) were approved
before the first live test against the virtual HEM is written (user
decision 2026-11-29 (standing approval)).

**Acceptance criteria:**
- [x] The default test command runs no test that contacts a device.
- [x] A separate command runs the integration suite; without the device URL
      variable every such test is skipped, not failed.
- [x] Device credentials come from environment variables or a git-ignored
      local file, never from a committed file.
- [x] The library itself reads no environment variable; only the test
      harness does.
- [x] A requirement defining the test device and what tests are allowed to
      do to it is drafted and approved before the first integration test is
      written (ARCHITECTURE.md §1 D10) — REQ-TEST-005 and REQ-TEST-006,
      approved 2026-10-06.
