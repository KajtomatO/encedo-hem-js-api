---
id: REQ-API-015
title: Public surface re-frozen at 1.0.0
status: approved
priority: must
revision: 2
source: user decision 2026-11-29 (standing approval; firmware 1.3.x only, version 1.0.0, first candidate 1.0.0-rc.1, breaking changes allowed in this one release with migration notes, then the public surface re-freezes); ARCHITECTURE.md §4; https://github.com/KajtomatO/encedo-hem-c-api (its 2.0 baseline requirement as the model)
depends_on: []
supersedes: REQ-API-008
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#1-decisions-fixed", "ARCHITECTURE.md#10-milestones"]
---

# Public surface re-frozen at 1.0.0

A release after 1.0.0 SHALL NOT remove or incompatibly change any public
export of 1.0.0.

**Rationale:** Firmware 1.3.1 removes fields, changes encodings and changes
outcomes that 0.2.1 exposes (for example `devid` is gone [OAS] 437, ECB is
compiled out [OAS] 11708-11709, ECDSA signatures are raw `r || s`
[OAS] 436, a missing key is 404 [OAS] 346), so the 0.x promise of
REQ-API-008 cannot hold. The user allowed breaking changes in the one
release 1.0.0, with migration notes, after which the public surface
re-freezes (user decision 2026-11-29); consumers then get the old promise
back for the whole 1.x line. The C SDK made the same move for its 2.0.0
[C-SDK]. Mechanics, adapted to this repository:

- **Working snapshot (STEP-M4A-010).** The 0.2.1 surface is kept as
  `tests/surface/public-api-0.2.1.txt` (the content of
  `tests/surface/public-api.txt` at tag `v0.2.1`), the input of the
  migration-notes check (REQ-API-016). `tests/surface/public-api.txt`
  becomes the working snapshot of the 1.0.0 surface. Until the RC gate a
  step that removes or changes an entry edits the working snapshot by hand
  in the same commit (the update script still writes additions only) and
  adds the item to the migration notes.
- **Freeze (STEP-M4A-290).** At the M4A gate the working snapshot equals
  the surface of the `1.0.0-rc.1` build and is frozen. A fix found in M4B
  that has to change a frozen entry is allowed only before the final 1.0.0
  tag, needs a further release candidate and a migration-notes item.
- **After 1.0.0.** The surface test behaves as it did for 0.x: additions
  pass (1.x minor versions), a changed or removed entry fails.

**Acceptance criteria:**
- [x] `tests/surface/public-api-0.2.1.txt` is committed and equals
      `git show v0.2.1:tests/surface/public-api.txt` (STEP-M4A-010). — STEP-M4A-010 (2026-11-29):
      `cmp` equal; SHA-256 `06c0e9dd…acd6f` held by
      `tests/unit/migration-notes.node.test.ts`.
- [ ] The surface test reads the working snapshot and stays green on every
      M4A commit; its failure message names this requirement. — partial,
      STEP-M4A-010 (2026-11-29): `tests/unit/surface.node.test.ts` reads the
      working snapshot and is green from this step on; the box closes at the
      M4A gate (STEP-M4A-290).
- [ ] At the RC gate the working snapshot equals the surface of the
      `1.0.0-rc.1` build; the freezing commit is recorded in the gate
      step's evidence (STEP-M4A-290).
- [ ] After the freeze, a unit test shows that a changed or removed snapshot
      entry fails the surface test and an added entry passes (negative test
      recorded). — partial, STEP-M4A-010 (2026-11-29): the logic is tested on
      the helper only (`tests/unit/surface.test.ts` "surface freeze switch":
      with a frozen snapshot a removal fails even after the working snapshot
      was edited, an addition passes); the switch `FROZEN_SNAPSHOT` in
      `tests/unit/surface.node.test.ts` stays null until 1.0.0-rc.1. The box
      closes at STEP-M4A-290 with a negative run against the real frozen file.
- [x] The README versioning section states the 1.x promise: the public
      surface only grows within 1.x, 1.x targets firmware 1.3.x only, and
      0.2.1 is the last release for firmware 1.2.2. — STEP-M4A-010 (2026-11-29),
      `tests/unit/readme.node.test.ts`.
- [ ] At the 1.0.0 release gate (STEP-M4B-020) the snapshot is unchanged
      since the last release candidate, or each change is covered by a
      further candidate and a migration-notes item.
