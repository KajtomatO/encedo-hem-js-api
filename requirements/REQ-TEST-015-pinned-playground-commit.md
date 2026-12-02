---
id: REQ-TEST-015
title: One recorded hem-playground pin for local and CI live runs
status: approved
priority: must
revision: 4
source: user decision 2026-11-29 (standing approval; decision 6 — CI and local runs are pinned to a specific hem-playground commit or tag before the final release, reference commit f475f49 until then); user note 2026-11-29; https://github.com/encedo/hem-playground (commit f475f49f0d85c915977a7e0544720f994b75ea17 reports "Encedo nGINE FW v1.3.1-sim")
depends_on: ["REQ-TEST-007", "REQ-BUILD-008"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones"]
---

# One recorded hem-playground pin for local and CI live runs

The local live script and the CI live job SHALL check out hem-playground
at the one full 40-hex commit recorded in a single file of this
repository.

- **The pin:** until a step changes it,
  `f475f49f0d85c915977a7e0544720f994b75ea17`, which reports `Encedo nGINE
  FW v1.3.1-sim` (https://github.com/encedo/hem-playground). Changing it is
  a reviewed commit of its own, with the reason and a local run of both
  legs on the new commit.
- **The release pin:** before the 1.0.0 release gate the pin is reviewed
  and set to a commit or a tag of hem-playground, and the release text
  names it (user note 2026-11-29). When it is a tag, the file records the
  tag beside the commit it resolves to, and the scripts still check out
  the commit.
- **Records:** every live run writes the checked-out commit to its log; the
  CI job also writes it to the job summary (REQ-BUILD-008).

**Rationale:** The simulator changes from commit to commit; a run is
repeatable and its results are comparable only when the simulator under
it is fixed. One file read by both the local script and the CI job keeps
the two from drifting apart. The user asked for the pin to be set before
the final release (user note 2026-11-29). Introduced in M4. Approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The pin file exists; the local script and `live.yml` both read it,
      and neither names a hem-playground ref of its own (unit test over
      both files). — STEP-M4A-280 (2026-11-30): `tests/unit/live-scripts.node.test.ts` (no 40-hex commit or branch / tag checkout in `scripts/playground.sh`, `live-local.sh`, both Compose overrides and `live.yml`; `live.yml` reads `scripts/hem-playground.pin`) and `tests/unit/live-workflow.node.test.ts` (the pin step validates 40 hex and is the checkout's only `ref`; the module step's `scripts/playground.sh` then checks `HEAD` against the same file).
- [x] The local script refuses a pin that is not 40 hex characters, and
      stops when the checked-out `HEAD` differs from the pin (unit test or
      run log). — STEP-M4A-060 (2026-11-29): `tests/unit/live-scripts.node.test.ts` runs `scripts/playground.sh pin` with five bad pins (exit 1) and a pin with a tag (the commit); the HEAD check and the commit log line are in the script, and the baseline log names f475f49f0d85c915977a7e0544720f994b75ea17 per leg.
- [x] Every live run log names the checked-out commit (run log at the M4A
      gate). — STEP-M4A-290 (2026-12-02): the local gate runs (20261130T025205Z,
      20261130T032432Z) and both CI runs (46443152183, 46974958222) log
      "hem-playground commit f475f49f0d85c915977a7e0544720f994b75ea17" per leg.
- [ ] Before the 1.0.0 release gate the pin is reviewed and set to a
      recorded commit or tag, and the release text names it
      (STEP-M4B-020).
