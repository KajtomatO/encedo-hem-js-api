---
id: REQ-BUILD-006
title: A versioned release at the end of each milestone
status: needs-reverify
priority: must
revision: 7
source: start_point G4; ARCHITECTURE.md §4
depends_on: ["REQ-API-008", "REQ-BUILD-001"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#10-milestones"]
---

# A versioned release at the end of each milestone

Each milestone SHALL end in a release whose version is recorded in
`package.json` and in a changelog entry. A release candidate `X.Y.Z-rc.N`
SHALL go through the release workflow (REQ-BUILD-007) before the final
version is tagged.

**Rationale:** Each milestone is meant to be usable on its own. A version
and a changelog are what tell a consumer which operations it has. The
release candidate exercises the release path with a pre-release version, so
the final tag is never the first run of a changed workflow; pushed tags are
never moved or deleted, so a version whose tag failed is skipped (user
rules 2026-10-28, §6.2 impact analysis at STEP-M2B-080; revision 4).
Release tags are annotated: the tag message is the release text, which the
workflow publishes (REQ-BUILD-007 revision 8; user decision 2026-11-03,
§6.2 impact analysis at STEP-M2B-090; revision 7 — the §4 wording changed,
this requirement's criteria did not). Introduced in M1B.

**Acceptance criteria:**
- [ ] The version is 0.1.0 after the M1B gate, 0.2.1 after M2B and 1.0.0
      after M3B — 0.1.0 set 2026-10-20 (STEP-M1B-150), after the gate of
      STEP-M1B-140. 0.2.0 was set 2026-10-27 after the gate of STEP-M2B-070
      and tagged 2026-10-28, but npm refused the workflow (REQ-BUILD-007);
      the tag stays, so the M2 release is 0.2.1, preceded by 0.2.1-rc.1
      (STEP-M2B-080); 0.2.1 set and published 2026-11-03 (STEP-M2B-090,
      `npm view @kajtomato/encedo-hem-sdk version` → `0.2.1`). 1.0.0 is
      checked at M3B.
- [x] A final version is tagged only after a release candidate of it was
      staged by the workflow, approved on npm and installed from the
      registry; pushed tags are never moved or deleted — first exercised
      with 0.2.1-rc.1 (STEP-M2B-080): staged by the workflow from the tag
      `v0.2.1-rc.1`, approved by the user and installed from the registry
      on 2026-11-03; the tag `v0.2.1` was created the same day, after the
      rc check, on a later commit (STEP-M2B-090); the rc tag is untouched.
- [x] The changelog entry lists the operations the release adds —
      `CHANGELOG.md`, 0.1.0 entry (2026-10-20) and 0.2.1 entry (which
      notes the skipped 0.2.0), each with the device findings callers must
      know; release candidates have no entry.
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
