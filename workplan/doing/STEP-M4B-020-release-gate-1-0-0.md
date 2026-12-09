---
id: STEP-M4B-020
title: "Release gate 1.0.0: hem-playground pinned to a commit or tag, final tag message"
milestone: M4B
implements: ["REQ-API-015", "REQ-API-016", "REQ-BUILD-006", "REQ-BUILD-008", "REQ-TEST-015"]
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M4B-010", "STEP-M4B-030", "STEP-M4B-040", "STEP-M4B-050"]
evidence:
  commits: []
  tests: []
  notes: >-
    1.0.0-rc.2, 2026-12-09: approved by the user ("CI Green, package staged
    and published", user decision 2026-12-09) and verified from the
    registry and by its tag's runs (see the first DoD item).
reopened: []
cancelled: null
---

**Goal:** `1.0.0` is published as `latest` from the tag `v1.0.0` with its release page, after the M4B gate; the local and CI live runs are pinned to a reviewed hem-playground commit or tag that the release text names; the surface is frozen and the migration notes match the final build.

**Notes:**
- Pin (REQ-TEST-015, D18, user note 2026-11-29): review the pin in
  `scripts/hem-playground.pin` and set it to a specific commit or tag of
  https://github.com/encedo/hem-playground (a tag recorded beside the
  commit it resolves to; the scripts check out the commit); a change is a
  commit of its own with the reason and a local run of both legs on the
  new pin; `live.yml` reads the same file (REQ-BUILD-008).
- Candidate (user decision 2026-12-08): `1.0.0-rc.2` is staged before
  1.0.0, carrying the fixes of STEP-M4B-030, STEP-M4B-040 and
  STEP-M4B-050: version `1.0.0-rc.2`, the tag message drafted into
  `tmp/tag-v1.0.0-rc.2.txt` and given to the user as `git tag -a
  v1.0.0-rc.2 -F <file>` on `development`; the user pushes it and approves
  the staged package; Claude verifies it under `rc` from the registry (an
  install that imports the package and `<package>/package.json`) and the
  tag's `live.yml` run, before the 1.0.0 work below. Done 2026-12-09 (first
  DoD item).
- Physical validation (user decision 2026-12-09, "'or accept rc.1's
  physical run plus rc.2's virtual-HEM run as enough' - this is ok"): the
  physical validation REQ-BUILD-006 requires before 1.0.0 is `1.0.0-rc.1`'s
  attended run on the unit (STEP-M4B-010) together with `1.0.0-rc.2`'s
  virtual-HEM runs (local 20261208T160622Z, CI Live 48293999624); a
  physical run of rc.2 is not required. The REQ-BUILD-006 box stays
  unchecked until 1.0.0 is tagged on a pinned commit (this step).
- Tag messages: `git tag -F` cleans the message in `strip` mode and drops
  every line that starts with `#`; the `v1.0.0-rc.1` message lost its
  `## Changed` / `## New` headings that way (`git cat-file -p
  v1.0.0-rc.1`), so its release page has none. From rc.2 the drafts use
  bold labels instead of `#` headings and are checked with
  `git stripspace --strip-comments` before the user tags.
- Gate: STEP-M4B-010 complete; the B gate recorded in ARCHITECTURE.md §10
  M4B; no open row in `docs/FW-1.3.1-DIFFERENCES.md` (REQ-TEST-016). "No
  open row" means no row whose state is open without a recorded user
  decision carrying it: a carried row keeps the state open (the log's
  rules). As of 2026-12-09 every open row but D-34 is carried — D-03, D-11, D-15,
  D-25, D-26, D-28 (2026-12-05), D-22, D-27 (2026-12-05, confirmed
  2026-12-07), D-31 (2026-12-05; its `usbmode` part with D-34) and D-05
  (2026-12-08); D-34 (USB mode, user decision 2026-12-09: "For now lets
  leave D-34 (USB mode) as open point. It is not a priority right now.")
  is carried with 1.0.0 not blocked (the user's answer of 2026-12-09,
  "Carry it, like D-05"); the gate re-reads the log. Quirk 20 is closed as
  resolved (user decision 2026-12-09). Also for the gate: REQ-TEST-009's
  box "Integration tests use only operations permitted unattended ...
  (review at the M4B gate, list in the evidence)" is still unchecked; its
  review is deferred from STEP-M4B-010 to this gate.
- Surface (REQ-API-015): the final build's surface equals the frozen
  snapshot; from here the surface only grows within 1.x. Migration notes
  (REQ-API-016) re-checked against the final build.
- Release (REQ-BUILD-006): `package.json` `1.0.0`; CHANGELOG `1.0.0` dated;
  the annotated tag message drafted into `tmp/tag-v1.0.0.txt` — naming the
  hem-playground pin and linking the migration notes — and given to the
  user as `git tag -a v1.0.0 -F <file>`. The user merges `development` into
  `main` through a GitHub pull request, tags the merged `main` and pushes
  the tag (user decision 2026-11-30; any further candidate `1.0.0-rc.N`
  is tagged and pushed on `development`), approves the staged package and the release
  page; Claude verifies `latest` 1.0.0 from the registry and the tag's
  `live.yml` run. Never push, never touch a tag. Size M.

**Definition of done**
- [x] `1.0.0-rc.2` staged under `rc` from its tag on `development`, verified from the registry and by its `live.yml` run (user decision 2026-12-08). The annotated tag `v1.0.0-rc.2` on fabc3dd (= origin/development); the tag's Release run 48293999595, CI run 48293999621 and Live run 48293999624 success (both legs, hem-playground f475f49, integration 26 files / 172 tests, disposable 12 files / 42 passed and 2 skipped, policy read back as requested, leak check clean); CI 48293996903 of the `development` push success. Approved by the user on 2026-12-09 ("CI Green, package staged and published"). Verified 2026-12-09: npm dist-tags `rc` 1.0.0-rc.2, `latest` 0.2.1; `@kajtomato/encedo-hem-sdk@rc` installed into an empty Node 24 ESM project (lockfile integrity equal to the registry's `sha512-Oskefytj...`) imports the package and `@kajtomato/encedo-hem-sdk/package.json` with `{ type: 'json' }`: version 1.0.0-rc.2, `HEM_API_VERSION` 1.3.1, `HemClient` a function; the GitHub release `v1.0.0-rc.2` is a pre-release, not a draft, with the bold labels **Changed**, **Added** and **Tests** (no library change).
- [ ] Pin reviewed and set to a commit or tag; both-leg local run on it; `live.yml` and the local script read it.
- [ ] B gate recorded in §10; no open difference-log row. As of 2026-12-09 every open row is carried by a recorded user decision (D-34 by the user's answer of 2026-12-09, "Carry it, like D-05"; Notes, Gate); the B gate is not yet recorded.
- [ ] Surface frozen and equal to the final build; migration notes re-checked; `npm run check` green.
- [ ] Version 1.0.0, CHANGELOG dated, tag message draft handed to the user; published as `latest` and verified from the registry; the tag's `live.yml` run green (this also closes the REQ-BUILD-008 box left open at STEP-M4A-290: the `v1.0.0-rc.1` tag run was red only in its job summary).
- [ ] REQ-BUILD-006 complete; trace matrix regenerated.
