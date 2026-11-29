---
id: REQ-API-008
title: Public API only grows between releases
status: superseded
priority: must
revision: 5
source: start_point G4; ARCHITECTURE.md §4; user decision 2026-11-29
depends_on: []
supersedes: null
superseded_by: REQ-API-015
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#1-decisions-fixed"]
---

# Public API only grows between releases

A release SHALL NOT remove or incompatibly change any public export of an
earlier release.

**Rationale:** Each milestone is a usable release, and a consumer that
adopted the MVP must be able to take later milestones without rework.
Introduced in M1.

Superseded on 2026-11-29: the move to firmware 1.3.1 removes and changes
public exports (for example `DeviceConfig.devid`, removed by the firmware,
[OAS] 437; the ECB cipher algorithms, compiled out, [OAS] 11708-11709; DER
ECDSA signatures, now raw `r || s`, [OAS] 436). The user allowed breaking
changes in the one release 1.0.0, with migration notes, after which the
public surface re-freezes (user decision 2026-11-29). The successor is
REQ-API-015 (re-freeze at 1.0.0); the migration notes are REQ-API-016. The
0.x surface promise held from 0.1.0 to 0.2.1.

**Acceptance criteria:**
- [x] A snapshot of the public surface (exported names and signatures) is
      committed in the repository.
- [x] A unit test fails when an entry of the snapshot changes or disappears,
      and passes when entries are only added.
- [x] The snapshot is frozen as the baseline when a release is cut
      (REQ-BUILD-006) — resolved by decision 2026-11-29: the 0.x baseline
      ends with 0.2.1 and is replaced by the 1.0.0 baseline of REQ-API-015.
