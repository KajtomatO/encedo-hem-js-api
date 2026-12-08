---
id: STEP-M4B-040
title: "package.json exported as a subpath, so a consumer can read the SDK version; HEM_API_VERSION documented as the contract version"
milestone: M4B
implements: ["REQ-BUILD-001", "REQ-API-010"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#9-directory-layout"]
depends_on: ["STEP-M4A-290"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** A consumer can read the installed SDK's version with `import pkg from '@kajtomato/encedo-hem-sdk/package.json' with { type: 'json' }`, and the documentation says plainly that `HEM_API_VERSION` is the version of the device API contract (`'1.3.1'`), not the version of the package.

**Notes:**
- Reported by the first consumer (the Open Mercato key-provider driver,
  from its run of 2026-12-05) during STEP-M4B-010: the import above fails
  in Node 24 with `ERR_PACKAGE_PATH_NOT_EXPORTED`, because the `exports` map of
  `package.json` has only `"."`; with an `exports` map, Node resolves no
  other subpath. The driver wanted the SDK version for its logs and
  reached for `HEM_API_VERSION`, which is the contract's `info.version`
  (REQ-API-010), not the package version. Not blocking; no behaviour
  changes.
- Place: `package.json` `exports` gains `"./package.json": "./package.json"`
  beside `"."` (types and default unchanged); the `//` comment names the
  new subpath. `package.json` is always in the packed archive, so `files`
  is unchanged and REQ-BUILD-001's archive criterion still holds.
- Alternative, not chosen (offered to the user in the impact analysis): an
  exported `SDK_VERSION` constant. It would add a surface entry (allowed:
  additions pass the surface test) but has to be kept equal to
  `package.json` `version` by a test at every release; the subpath is the
  usual Node mechanism and needs no second source of the version.
- Item 3 of the consumer's note (`HEM_API_VERSION` is the contract version)
  is documentation only and is folded in here rather than given its own
  step: the value and REQ-API-010 are correct, only the wording invited the
  mix-up. The TSDoc of `HEM_API_VERSION` in `src/index.ts` and the README
  section "Checking compatibility with the device firmware" each gain one
  sentence: it is the version of the vendored contract
  (`ref/api/hem-api-1.3.1.yaml`, `info.version`), not of the package; the
  package version is read from `@kajtomato/encedo-hem-sdk/package.json`.
  This sits inside REQ-API-010's existing README criterion; no REQ edit for
  it.
- REQs (§6.1 change, so **first** a §6.2 impact analysis, then **stop**
  for the user's approval before any REQ edit or code): REQ-BUILD-001 gains
  a criterion — "the `exports` map also maps `./package.json`, and a plain
  ESM file in Node 24 imports it with `with { type: 'json' }` from the
  installed archive" — and goes to `needs-reverify` with a revision bump.
  STEP-M1A-010 (done) is not reopened; this step carries the rework.
- Public surface: unchanged. The frozen snapshot
  `tests/surface/public-api-1.0.0.txt` lists the exported declarations of
  `dist/index.d.ts`; a new subpath in the `exports` map adds no entry and
  changes none, so no migration-notes item (REQ-API-015, REQ-API-016). It
  is additive under the 1.x promise. Release: the surface rule does not by
  itself require a further candidate, but this changes how the published
  package resolves, which only a staged candidate exercises from the
  registry; proposal: ship it, with STEP-M4B-030, in a `1.0.0-rc.2`, decided
  by the user at STEP-M4B-020 (REQ-BUILD-006, user rules 2026-10-28).
- CHANGELOG target: `CHANGELOG.md` has no `Unreleased` heading; the 1.0.0
  entry (`## 1.0.0 — release candidate 1.0.0-rc.1 (2026-11-30)`) is the
  unreleased one, so it is the `Unreleased` list STEP-M4B-010's DoD names.
  This fix is one bullet ("**Added — `package.json` as a subpath export**",
  with the `HEM_API_VERSION` sentence) in a subsection
  `### Fixes from the physical run (milestone M4B)` of that entry, after
  the `### Firmware 1.3.1 (milestone M4)` list and before
  `### Milestone M3, the full specification`; whichever of STEP-M4B-030,
  STEP-M4B-040 and STEP-M4B-050 lands first creates the subsection.
- Tests (unit, no device): `tests/unit/package.node.test.ts` — the
  `exports` equality becomes `"."` plus `"./package.json"`;
  `tests/unit/pack-install.node.test.ts` — the consumer file in the empty
  project also imports `${pkg.name}/package.json` with
  `with { type: 'json' }` and prints its `version`, which must equal the
  packed version; `tests/unit/readme.node.test.ts` (REQ-API-010) holds the
  README sentence; the surface tests stay green with no snapshot change.
  Size S.

**Definition of done**
- [ ] Impact analysis presented and approved by the user (subpath or version constant); the approved criterion added to REQ-BUILD-001 with its revision bumped.
- [ ] `exports` maps `./package.json`; the packed archive installs into an empty Node 24 project and the JSON import returns the packed version; unit tests tagged `verifies:` pass.
- [ ] TSDoc of `HEM_API_VERSION` and the README compatibility section say it is the contract version, not the package version, and how to read the package version.
- [ ] `npm run check` green with the surface unchanged; the CHANGELOG bullet in `### Fixes from the physical run (milestone M4B)` of the 1.0.0 entry, as named in the notes.
- [ ] The new criterion ticked with its evidence; trace matrix regenerated.
