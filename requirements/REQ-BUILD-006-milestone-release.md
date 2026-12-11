---
id: REQ-BUILD-006
title: A versioned release at the end of each milestone
status: verified
priority: must
revision: 13
source: start_point G4; ARCHITECTURE.md §4; ARCHITECTURE.md §10; user rules 2026-10-28 (release candidate first, tags never moved); user decision 2026-11-03 (annotated tags, tag message drafted for the user); user decision 2026-11-29 (standing approval; firmware 1.3.x only, new version 1.0.0 with first candidate 1.0.0-rc.1, breaking changes with migration notes; M3B cancelled; the release candidate may be cut at the M4A gate, 1.0.0 after M4B)
depends_on: ["REQ-API-015", "REQ-BUILD-001"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#10-milestones"]
---

# A versioned release at the end of each milestone

The B gate of each milestone SHALL be followed by a release whose version is
recorded in `package.json` and in a changelog entry, tagged only after a
release candidate `X.Y.Z-rc.N` of that version went through the release
workflow (REQ-BUILD-007).

**Rationale:** Each milestone is meant to be usable on its own. A version
and a changelog are what tell a consumer which operations it has. The
release candidate exercises the release path with a pre-release version, so
the final tag is never the first run of a changed workflow; pushed tags are
never moved or deleted, so a version whose tag failed is skipped (user
rules 2026-10-28, §6.2 impact analysis at STEP-M2B-080; revision 4).
Release tags are annotated: the tag message is the release text, which the
workflow publishes (REQ-BUILD-007 revision 8; user decision 2026-11-03,
§6.2 impact analysis at STEP-M2B-090; revision 7).

Revision 8 (user decision 2026-11-29): the library moves to firmware 1.3.x
only, as version 1.0.0 — the one release in which breaking changes are
allowed, with migration notes (REQ-API-016), after which the public surface
re-freezes. 0.2.1 stays the last release for firmware 1.2.2. M3B is
cancelled (an upgrade to 1.3.1 makes the 1.2.2 key storage unreadable,
[OAS] 452-463), so M3 has no B gate and no release of its own: its
operations reach consumers in 1.0.0. M4A runs the live suites unattended on
a local virtual HEM, and its gate may cut the release candidate
`1.0.0-rc.1` — an exception to "releases only after a B gate" that applies
to release candidates only: M4B then validates that candidate on a physical
1.3.1 device, further candidates follow if fixes are needed, and 1.0.0 is
tagged after the M4B gate. Revised in M4 — re-approved: user decision
2026-11-29 (standing approval). Introduced in M1B.

**Acceptance criteria:**
- [x] The version is 0.1.0 after the M1B gate, 0.2.1 after M2B and 1.0.0
      after M4B; M3 ends without a release (M3B cancelled, user decision
      2026-11-29) and 1.0.0 is never released for firmware 1.2.2 — 0.1.0
      set 2026-10-20 (STEP-M1B-150), after the gate of STEP-M1B-140. 0.2.0
      was set 2026-10-27 after the gate of STEP-M2B-070 and tagged
      2026-10-28, but npm refused the workflow (REQ-BUILD-007); the tag
      stays, so the M2 release is 0.2.1, preceded by 0.2.1-rc.1
      (STEP-M2B-080); 0.2.1 set and published 2026-11-03 (STEP-M2B-090,
      `npm view @kajtomato/encedo-hem-sdk version` → `0.2.1`). 1.0.0 is
      checked at the release gate (STEP-M4B-020). 1.0.0 set 2026-12-09
      (STEP-M4B-020), after the B gate recorded in ARCHITECTURE.md §10
      M4B: `package.json` `1.0.0`, CHANGELOG `1.0.0 — 2026-12-09`, tag
      message drafted into `tmp/tag-v1.0.0.txt`. 1.0.0 tagged and
      published 2026-12-09 (STEP-M4B-020): the user tagged `v1.0.0` on
      `main` (47c6cf6, fast-forwarded and pushed directly), Release run 48315798923 staged it and the
      user approved it; `npm view` dist-tags: `latest` 1.0.0, `rc`
      1.0.0-rc.2.
- [x] `1.0.0-rc.1` is set at the M4A gate (STEP-M4A-290), after every unit
      suite and the live suites on the local virtual HEM (both policy legs)
      passed; its tag message is drafted into a file for the user, and the
      candidate is staged by the workflow under `rc`, approved by the user
      and installed from the registry. — Partial, STEP-M4A-290 (2026-11-30):
      `package.json` `1.0.0-rc.1` set in 061df80 after `npm run check`
      (183 files, 7290 passed, 2 skipped) and the both-leg live run
      20261130T025205Z passed; tag message drafted into
      `tmp/tag-v1.0.0-rc.1.txt` for the user. Completed 2026-12-02: the user
      tagged and pushed `v1.0.0-rc.1` (2026-11-30, on c82c3ce), Release run
      46443151986 staged it, the user approved it (`npm view` dist-tags:
      `rc` 1.0.0-rc.1, `latest` 0.2.1); installed from the registry into an
      empty project: version 1.0.0-rc.1, `HEM_API_VERSION` 1.3.1, 107
      exports, `npm audit signatures` verified the attestation, and the
      installed `dist/` and `package.json` are byte-identical to the build
      of the tagged commit.
- [x] `1.0.0` is tagged only after a `1.0.0-rc.N` passed the physical
      validation on a 1.3.1 device (STEP-M4B-010), on a commit whose CI and
      local live runs are pinned to a recorded hem-playground commit or tag
      (STEP-M4B-020; REQ-BUILD-008). — 2026-12-09: the physical validation
      this asks for is met by `1.0.0-rc.1`'s attended run on the unit
      (STEP-M4B-010) together with `1.0.0-rc.2`'s virtual-HEM runs (local
      run 20261208T160622Z and the CI Live run 48293999624 of its tag),
      user decision 2026-12-09. `1.0.0-rc.2` (the fixes of STEP-M4B-030,
      STEP-M4B-040 and STEP-M4B-050) was staged under `rc` from its tag on
      `development`, approved by the user and installed from the registry
      (2026-12-09). `v1.0.0` tagged 2026-12-09 on 47c6cf6, whose
      `scripts/hem-playground.pin` holds the reviewed commit `f475f49`
      (REQ-BUILD-008, REQ-TEST-015), after rc.2 was approved; the tag's
      Live run 48315798883 checked out that commit on both legs
      (STEP-M4B-020).
- [x] A final version is tagged only after a release candidate of it was
      staged by the workflow, approved on npm and installed from the
      registry; pushed tags are never moved or deleted — first exercised
      with 0.2.1-rc.1 (STEP-M2B-080): staged by the workflow from the tag
      `v0.2.1-rc.1`, approved by the user and installed from the registry
      on 2026-11-03; the tag `v0.2.1` was created the same day, after the
      rc check, on a later commit (STEP-M2B-090); the rc tag is untouched.
      1.0.0: `1.0.0-rc.2` was staged, approved and installed from the
      registry before `v1.0.0` (STEP-M4B-020).
- [x] The changelog entry lists the operations the release adds —
      `CHANGELOG.md`, 0.1.0 entry (2026-10-20) and 0.2.1 entry (which
      notes the skipped 0.2.0), each with the device findings callers must
      know; release candidates have no entry.
- [x] The 1.0.0 changelog entry also states that 1.x supports firmware
      1.3.x only, that devices on 1.2.2 stay on 0.2.1, and links the
      migration notes (REQ-API-016). — STEP-M4A-290 (2026-11-30): `CHANGELOG.md`
      entry "1.0.0 — release candidate 1.0.0-rc.1 (2026-11-30)" (the 1.0.0
      entry, no separate candidate entry) states all three;
      `tests/unit/migration-notes.node.test.ts` checks the link. Re-read at
      the release gate (STEP-M4B-020). Re-read 2026-12-09 (STEP-M4B-020):
      the entry, now "1.0.0 — 2026-12-09", still states all three and
      links `docs/MIGRATION-1.0.md`.
- [x] The packed archive installs into an empty Node 24 project and imports
      — `tests/unit/pack-install.node.test.ts` packs, installs offline into
      a temporary ESM project and imports `HemClient`, `HEM_API_VERSION`
      and `createNodeFetch`; the archive holds only `dist/`, `package.json`,
      `README.md`, `LICENSE` and `CHANGELOG.md`.
- [x] The package name is decided before 0.1.0 (ARCHITECTURE.md §11, risk
      12) — `@kajtomato/encedo-hem-sdk` (user decision 2026-10-20).
- [x] Tagging and publishing are done by the user — tag `v0.1.0` pushed
      and 0.1.0 published by the user on 2026-10-27;
      `npm view @kajtomato/encedo-hem-sdk version` → `0.1.0`. The library
      never pushes or publishes by itself.
