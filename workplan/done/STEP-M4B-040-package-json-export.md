---
id: STEP-M4B-040
title: "package.json exported as a subpath, so a consumer can read the SDK version; HEM_API_VERSION documented as the contract version"
milestone: M4B
implements: ["REQ-API-021", "REQ-API-010"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#9-directory-layout"]
depends_on: ["STEP-M4A-290"]
evidence:
  commits: ["83436a9", "a7a7186", "abcf95d"]
  tests: ["verifies: REQ-API-021 (tests/unit/package.node.test.ts, tests/unit/pack-install.node.test.ts, tests/unit/readme.node.test.ts)", "verifies: REQ-API-010 (tests/unit/readme.node.test.ts)"]
  notes: "package.json: exports gains \"./package.json\": \"./package.json\" beside \".\" (types and default unchanged); the // note names REQ-API-021 and the subpath; files and version unchanged. src/index.ts: the TSDoc of HEM_API_VERSION says it is the version of the device API contract (ref/api/hem-api-1.3.1.yaml, info.version; OAS 11 is version: \"1.3.1\"), not of the package, and shows import pkg from '@kajtomato/encedo-hem-sdk/package.json' with { type: 'json' }; tag implements: REQ-API-010, REQ-API-021; no '@internal' in the block. tsc keeps the TSDoc, so dist/index.d.ts and dist/index.js carry the import line in a comment. README section 'Checking compatibility with the device firmware': a paragraph (tag implements: REQ-API-021) after the checkFirmwareSupport paragraph with the same sentence, the import beside HEM_API_VERSION, and a sentence for TypeScript consumers: under module nodenext the with { type: 'json' } clause is required, and the import fails if resolveJsonModule is set to false (checked with the repo's tsc 7.0.2, where nodenext and bundler need no setting). Tests: tests/unit/package.node.test.ts, the REQ-BUILD-001 case now checks \".\" alone and a new REQ-API-021 case checks the whole exports map; moduleSpecifiers (the REQ-BUILD-002/003 check that dist imports nothing outside itself) now scans the text with comments removed (stripComments of tests/support/surface.ts), since the TSDoc example line was read as an import of the package itself; on the 2026-12-08 build this drops exactly the two comment occurrences (dist/index.d.ts, dist/index.js) and keeps the other 283 specifiers. tests/unit/pack-install.node.test.ts: pack and offline install moved into one beforeAll (120 s), shared by the REQ-BUILD-006 case (unchanged assertions) and a new REQ-API-021 case whose version.mjs imports the subpath with { type: 'json' } and prints version, equal to the packed 1.0.0-rc.1; with the exports entry removed the case fails with ERR_PACKAGE_PATH_NOT_EXPORTED (Node 24), as the consumer reported. tests/unit/readme.node.test.ts: a README case (REQ-API-021, REQ-API-010) and a TSDoc case (REQ-API-021, also asserts no '@internal'). CHANGELOG.md: bullet 'Added — package.json as a subpath export' appended to ### Fixes from the physical run (milestone M4B) of the 1.0.0 entry. REQ-API-021: three criteria ticked with evidence, revision 3; status approved → verified at the done move (§4.3). npm run build, then the affected files (package, pack-install, readme, surface, migration-notes: 5 files, 40 tests passed), then npm run check on 2026-12-08: 183 files, 7331 tests passed (2 skipped), Node v24 and headless Chromium; tests/surface/ unchanged (no snapshot update run). No device, no EHEM_* variable, no live suite. Trace matrix regenerated at the done move (abcf95d)."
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
- Alternative, to be offered to the user in the impact analysis: an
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
- REQs: the impact analysis was presented on 2026-12-08 and the user chose
  to record the obligation as a new requirement (not a REQ-BUILD-001
  criterion), with the subpath export as the mechanism; REQ-API-021 "The
  installed package's own version is readable by a consumer" was approved
  as drafted, priority should (user decision 2026-12-08). REQ-BUILD-001 is
  unchanged and stays verified; the pack-and-install evidence is a separate
  test tagged `verifies: REQ-API-021`, sharing one packed and installed
  archive through a `beforeAll`. STEP-M1A-010 (done) is not reopened.
- Public surface: unchanged. The frozen snapshot
  `tests/surface/public-api-1.0.0.txt` lists the exported declarations of
  `dist/index.d.ts`; a new subpath in the `exports` map adds no entry and
  changes none, so no migration-notes item (REQ-API-015, REQ-API-016). It
  is additive under the 1.x promise. Release: the surface rule does not by
  itself require a further candidate, but this changes how the published
  package resolves, which only a staged candidate exercises from the
  registry; it ships, with STEP-M4B-030 and STEP-M4B-050, in `1.0.0-rc.2`, staged
  before 1.0.0 (user decision 2026-12-08; STEP-M4B-020).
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
- [x] Impact analysis presented and approved by the user (subpath or version constant); the approved criterion added to REQ-BUILD-001 with its revision bumped. — presented 2026-12-08; the user chose a new requirement instead of a REQ-BUILD-001 criterion: REQ-API-021 approved as drafted (user decision 2026-12-08), with the subpath export.
- [x] `exports` maps `./package.json`; the packed archive installs into an empty Node 24 project and the JSON import returns the packed version; unit tests tagged `verifies:` pass. — `tests/unit/package.node.test.ts`, `tests/unit/pack-install.node.test.ts` (Node v24, 2026-12-08).
- [x] TSDoc of `HEM_API_VERSION` and the README compatibility section say it is the contract version, not the package version, and how to read the package version. — `src/index.ts`, README; `tests/unit/readme.node.test.ts`.
- [x] `npm run check` green with the surface unchanged; the CHANGELOG bullet in `### Fixes from the physical run (milestone M4B)` of the 1.0.0 entry, as named in the notes. — 2026-12-08: 183 files, 7331 tests passed (2 skipped); surface snapshot unchanged.
- [x] REQ-API-021's criteria ticked with their evidence; trace matrix regenerated.
