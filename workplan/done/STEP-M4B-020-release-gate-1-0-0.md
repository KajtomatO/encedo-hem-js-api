---
id: STEP-M4B-020
title: "Release gate 1.0.0: hem-playground pinned to a commit or tag, final tag message"
milestone: M4B
implements: ["REQ-API-015", "REQ-API-016", "REQ-BUILD-006", "REQ-BUILD-008", "REQ-TEST-015"]
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M4B-010", "STEP-M4B-030", "STEP-M4B-040", "STEP-M4B-050"]
evidence:
  commits: ["d43807f", "47c6cf6"]
  tests: ["verifies: REQ-API-015 (tests/unit/surface.node.test.ts, tests/unit/surface.test.ts; npm run surface:update on the 1.0.0 build: no change, equal to tests/surface/public-api-1.0.0.txt)", "verifies: REQ-API-016 (tests/unit/migration-notes.node.test.ts on the 1.0.0 build)", "verifies: REQ-TEST-015, REQ-BUILD-008 (tests/unit/live-scripts.node.test.ts, tests/unit/live-workflow.node.test.ts: the local script and live.yml read scripts/hem-playground.pin)", "verifies: REQ-TEST-016 (tests/unit/differences-log.node.test.ts)", "npm run check 2026-12-09: 183 files, 7331 passed (2 skipped)", "1.0.0 from the registry 2026-12-11: empty-project install, ESM and CommonJS import, the package.json subpath, lockfile integrity equal to the registry, npm audit signatures (1 verified attestation)", "Live run 48315798883 of the tag v1.0.0: both legs green (policy all on its second attempt)"]
  notes: >-
    1.0.0-rc.2, 2026-12-09: approved by the user ("CI Green, package staged
    and published", user decision 2026-12-09) and verified from the
    registry and by its tag's runs (see the first DoD item). Release gate,
    2026-12-09: pin reviewed and kept at hem-playground commit
    f475f49f0d85c915977a7e0544720f994b75ea17, no tag (Notes, Pin review;
    D18; REQ-TEST-015, REQ-BUILD-008); difference log re-read row by row
    (REQ-TEST-016 evidence: 19 settled, 4 simulator only, 11 open and each
    carried by a recorded user decision; D-34's Effect reworded to the
    log's carry form); REQ-TEST-009 integration-operations review done,
    every operation permitted (list in REQ-TEST-009); the 17 open (M4B)
    boxes all carried by recorded user decisions; B gate recorded in
    ARCHITECTURE.md §10 M4B; surface of the 1.0.0 build equal to the
    frozen snapshot, migration notes re-checked (two stale sentences
    corrected: TLS recovery, D-27; the Encedo app and `ctx`, D-33; the
    same `ctx` wording in two TSDoc comments under `src/` corrected,
    comments only); version 1.0.0, CHANGELOG "1.0.0 —
    2026-12-09", README status, tag message drafted into
    tmp/tag-v1.0.0.txt (bold labels, unchanged by git stripspace
    --strip-comments), for the user as git tag -a v1.0.0 -F
    tmp/tag-v1.0.0.txt on the merged main. Release, 2026-12-09: the user
    fast-forwarded main to 47c6cf6 and pushed it directly, without a
    pull request (a mistake, user 2026-12-11; the pull-request rule
    stands). They tagged v1.0.0 there with the drafted message, pushed
    it and approved the staged package; the Release workflow published
    the release page itself; verified by Claude on 2026-12-11 from the registry, the release page
    and the tag's runs (DoD 5). REQ-BUILD-006, REQ-BUILD-008, REQ-TEST-015,
    REQ-API-015 and REQ-API-016 set to verified in the §4.3 run that closed
    this step.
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
- Pin review (2026-12-09, decided by Claude under this step, reversible
  until the tag): keep `scripts/hem-playground.pin` at commit
  `f475f49f0d85c915977a7e0544720f994b75ea17`, no tag; no pin change, so
  no pin commit. Upstream (https://github.com/encedo/hem-playground,
  `git ls-remote` 2026-12-09): `main` at `844366a`, three commits after
  the pin — `9c8c3fc` and `42118db` (2026-11-30, the manager live test
  script) and `844366a` (2026-12-01, the top-level `sdk` submodule
  `612d14c` → `be0a849`; its message: tests only, the server image takes
  `manager/sdk`, not `sdk/`); `git diff --stat f475f49 origin/main`:
  `README.md`, `sdk`, `test/manager-live.mjs` only. Our run logs record
  the submodules `manager` `171dde8`, `manager/sdk` `612d14c`, which the
  three commits do not move. The tags `v1.0.0` (`a6bb741`, 2026-11-09)
  and `v1.0.1` (`94f15ca`, 2026-11-10) are ancestors of the pin, from
  before the 1.3.1 simulator, so no tag fits. Both-leg evidence on the
  pin: local run 20261208T160622Z (both legs PASSED, integration 26 files
  / 172 tests, disposable 12 files / 42 passed and 2 skipped, leak check
  clean) and CI Live 48293999624 on the tag `v1.0.0-rc.2` (both legs).
  `scripts/playground.sh` and `.github/workflows/live.yml` read the pin
  file (`tests/unit/live-scripts.node.test.ts`,
  `tests/unit/live-workflow.node.test.ts`).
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
  rules). As of 2026-12-09 every open row is carried by a recorded user
  decision — D-03, D-11, D-15, D-25, D-26, D-28 (2026-12-05), D-22, D-27
  (2026-12-05, confirmed 2026-12-07), D-31 (2026-12-05; its `usbmode` part
  with D-34), D-05 (2026-12-08) and D-34 (USB mode, user decision
  2026-12-09: "For now lets leave D-34 (USB mode) as open point. It is not
  a priority right now.", carried with 1.0.0 not blocked by the user's
  answer of 2026-12-09, "Carry it, like D-05"); the gate re-read the log
  on 2026-12-09 (evidence). Quirk 20 is closed as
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
- Release, open for the user (2026-12-09): item (1) was settled by the
  gate commit 47c6cf6, item (2) by the release (Notes, Release done).
  (1) the TSDoc of
  `MobileApprovalOptions.ctx` and `ApprovalDetails.ctx` said whether the
  Encedo app echoes `ctx` "is not yet confirmed on a real phone" (stale
  since D-33 was settled 2026-12-05); corrected by Claude in the gate
  commit (comments only, surface unchanged), with a CHANGELOG bullet; the
  tag message names it. (2) The CHANGELOG heading "1.0.0 — 2026-12-09" (quoted in
  REQ-BUILD-006 and ARCHITECTURE.md §10 M4B) assumes the tag is pushed on
  2026-12-09; if the merge and tag slip, the date is updated in a commit
  on `development` before the pull request is merged.
- Release done (2026-12-09, verified 2026-12-11).
  - **Date.** The tag `v1.0.0` is dated 2026-12-09, so the CHANGELOG
    date stands.
  - **Merge route.** `main` was fast-forwarded from c82c3ce to 47c6cf6
    and pushed directly, not through a GitHub pull request as the Notes
    plan and the user decision of 2026-10-27 describe. The user called
    this a mistake (2026-12-11); the pull-request rule stands for later
    releases.
  - **Release page.** The Release run 48315798923 published the release
    page itself at 13:48Z; only the npm package waited for the user's
    approval (14:47Z).
- Hosted-runner port (2026-12-09, observed): in the tag's Live run
  48315798883 the leg `all` first stopped at the port guard of
  `scripts/playground.sh`, because something on the runner already
  listened on port 443. This happened before any module or test ran, and
  re-running the job passed. The guard did what it is for. Nothing is
  changed under this step. A later step may move the CI module off port
  443 (as the local replay does with 18443) if this recurs.

**Definition of done**
- [x] `1.0.0-rc.2` staged under `rc` from its tag on `development`, verified from the registry and by its `live.yml` run (user decision 2026-12-08). The annotated tag `v1.0.0-rc.2` on fabc3dd (= origin/development); the tag's Release run 48293999595, CI run 48293999621 and Live run 48293999624 success (both legs, hem-playground f475f49, integration 26 files / 172 tests, disposable 12 files / 42 passed and 2 skipped, policy read back as requested, leak check clean); CI 48293996903 of the `development` push success. Approved by the user on 2026-12-09 ("CI Green, package staged and published"). Verified 2026-12-09: npm dist-tags `rc` 1.0.0-rc.2, `latest` 0.2.1; `@kajtomato/encedo-hem-sdk@rc` installed into an empty Node 24 ESM project (lockfile integrity equal to the registry's `sha512-Oskefytj...`) imports the package and `@kajtomato/encedo-hem-sdk/package.json` with `{ type: 'json' }`: version 1.0.0-rc.2, `HEM_API_VERSION` 1.3.1, `HemClient` a function; the GitHub release `v1.0.0-rc.2` is a pre-release, not a draft, with the bold labels **Changed**, **Added** and **Tests** (no library change).
- [x] Pin reviewed and set to a commit or tag; both-leg local run on it; `live.yml` and the local script read it. Reviewed 2026-12-09 and kept at commit `f475f49f0d85c915977a7e0544720f994b75ea17`, no tag (Notes, Pin review); both-leg local run 20261208T160622Z on it (and CI Live 48293999624 on `v1.0.0-rc.2`); `scripts/playground.sh` and `live.yml` read `scripts/hem-playground.pin` (`tests/unit/live-scripts.node.test.ts`, `tests/unit/live-workflow.node.test.ts`). No pin change, so no pin commit.
- [x] B gate recorded in §10; no open difference-log row. As of 2026-12-09 every open row is carried by a recorded user decision (D-34 by the user's answer of 2026-12-09, "Carry it, like D-05"; Notes, Gate). Re-read 2026-12-09 row by row: settled D-01, D-02, D-04, D-06, D-07, D-10, D-13, D-14, D-16 to D-21, D-23, D-24, D-30, D-32, D-33; simulator only D-08, D-09, D-12, D-29; open and carried D-03, D-11, D-15, D-25, D-26, D-28 (2026-12-05), D-22, D-27 (2026-12-05, confirmed 2026-12-07), D-31 (2026-12-05), D-05 (2026-12-08), D-34 (2026-12-09). REQ-TEST-009's integration-operations box reviewed and ticked (list in the REQ). B gate recorded in ARCHITECTURE.md §10 M4B ("Gate passed 2026-12-09").
- [x] Surface frozen and equal to the final build; migration notes re-checked; `npm run check` green. On the 1.0.0 build: `npm run surface:update` left `tests/surface/public-api.txt` unchanged, byte-identical to `tests/surface/public-api-1.0.0.txt` (1004 entries; under `src/` only the two `ctx` TSDoc comments changed since `v1.0.0-rc.2`, none under `tests/surface/` since `v1.0.0-rc.1`); the `./package.json` subpath is not a surface entry. Migration notes: `tests/unit/migration-notes.node.test.ts` passes; nothing from STEP-M4B-030/040/050 is a removal, incompatible change or changed outcome; two stale sentences corrected: TLS recovery ("checked on a physical device before 1.0.0") to the carried check (D-27), and mobile approval ("not yet confirmed on a real phone") to the unit's finding that the Encedo app's replies to requests with `ctx` are refused with 401 (D-33, settled). The same `ctx` wording in the TSDoc of `MobileApprovalOptions.ctx` (`src/client.ts`) and `ApprovalDetails.ctx` (`src/auth/approval.ts`) was corrected in the gate commit 47c6cf6, comments only (Notes, Release). `npm run check` 183 files, 7331 passed (2 skipped).
- [x] Version 1.0.0, CHANGELOG dated, tag message draft handed to the user; published as `latest` and verified from the registry; the tag's `live.yml` run green (this also closes the REQ-BUILD-008 box left open at STEP-M4A-290: the `v1.0.0-rc.1` tag run was red only in its job summary). Partial, 2026-12-09: `package.json` `1.0.0`, CHANGELOG "1.0.0 — 2026-12-09", README status, tag message drafted into `tmp/tag-v1.0.0.txt` (names the pin and links the migration notes). Open: the user's pull request `development` → `main`, `git tag -a v1.0.0 -F tmp/tag-v1.0.0.txt` on the merged `main`, the push, the approval of the staged package and the release page; then the registry check and the tag's `live.yml` run. Done 2026-12-09, verified 2026-12-11.
  - **Tag and merge.** The user fast-forwarded `main` to 47c6cf6 (the same commit as `development`) and pushed it directly, without a pull request. They tagged `v1.0.0` on it with `tmp/tag-v1.0.0.txt` unchanged: annotated, dated 2026-12-09, four bold labels.
  - **Runs on the tag.** Release run 48315798923, CI run 48315798863 and Live run 48315798883 succeeded; the `main` push ran CI 48315753470, also green.
  - **Live run.** Both legs green; the leg `all` passed on the job's second attempt, after the first stopped at the runner's port 443 (Notes, Hosted-runner port). Per leg: integration 26 files / 172 tests, disposable 12 files / 42 passed and 2 skipped, policy read back as requested, leak check clean, hem-playground `f475f49`. This closes the REQ-BUILD-008 box.
  - **Registry.** The user approved the staged package (registry time 2026-12-09T14:47Z). npm dist-tags: `latest` 1.0.0, `rc` 1.0.0-rc.2; `gitHead` 47c6cf6.
  - **Fresh install.** `@kajtomato/encedo-hem-sdk@latest` went into an empty Node 24 project. The lockfile integrity equals the registry's (`sha512-yiWMOSa2...`). It imports through ESM and CommonJS (107 exports each, `HemClient` a function), and `@kajtomato/encedo-hem-sdk/package.json` with `{ type: 'json' }` reads 1.0.0. `npm audit signatures`: 1 package with a verified attestation.
  - **Release page.** Published by the Release workflow itself: a release, not a pre-release or draft, published 2026-12-09T13:48Z. Its text is the tag message plus the workflow's install section, with the four bold labels, and it names the pin.
- [x] REQ-BUILD-006 complete; trace matrix regenerated. REQ-BUILD-006 rev 13: both open boxes ticked; needs-reverify → verified in the §4.3 run of 2026-12-11. In that run REQ-API-015, REQ-API-016, REQ-BUILD-008 and REQ-TEST-015 also go to verified: every step that lists them is in `done/`, they have code and test tags, and `npm run check` is green. REQ-API-015 and REQ-BUILD-008 keep one open box each, as other verified REQs do. For REQ-API-015 it is the M4A-commit record; for REQ-BUILD-008 it is the user's decision whether the release workflow waits for the Live job.
