---
id: STEP-M4A-250
title: "Upgrade family (upload/check/install firmware and dashboard, usbmode), reboot and shutdown 1.3.1; upgrade tests on the disposable virtual HEM"
milestone: M4A
implements: ["REQ-API-011", "REQ-API-012", "REQ-API-013", "REQ-AUTH-008", "REQ-AUTH-009", "REQ-SYS-020", "REQ-SYS-021", "REQ-SYS-022", "REQ-SYS-023", "REQ-SYS-024", "REQ-SYS-025", "REQ-SYS-026", "REQ-SYS-028", "REQ-SYS-029", "REQ-TEST-004"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours", "ARCHITECTURE.md#8-testing-policy"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-080"]
evidence:
  commits: ["0804594", "b537e1f", "9099065", "b227806"]
  tests: ["verifies: REQ-SYS-020 (tests/unit/upgrade-statuses.test.ts, tests/unit/upgrade-docs.node.test.ts, tests/unit/system-upload.test.ts, tests/disposable/60-upgrade.test.ts)", "verifies: REQ-SYS-021 (tests/unit/upgrade-statuses.test.ts, tests/unit/system-upgrade-check.test.ts, tests/unit/upgrade-docs.node.test.ts, tests/disposable/60-upgrade.test.ts)", "verifies: REQ-SYS-022 (tests/unit/upgrade-statuses.test.ts, tests/unit/system-install.test.ts, tests/unit/upgrade-docs.node.test.ts, tests/disposable/60-upgrade.test.ts)", "verifies: REQ-SYS-023 (tests/unit/upgrade-statuses.test.ts, tests/unit/upgrade-docs.node.test.ts, tests/disposable/60-upgrade.test.ts)", "verifies: REQ-SYS-024 (tests/unit/upgrade-statuses.test.ts, tests/unit/system-upgrade-check.test.ts, tests/unit/upgrade-docs.node.test.ts, tests/disposable/60-upgrade.test.ts)", "verifies: REQ-SYS-025 (tests/unit/upgrade-statuses.test.ts, tests/unit/upgrade-docs.node.test.ts, tests/disposable/60-upgrade.test.ts)", "verifies: REQ-SYS-026 (tests/unit/upgrade-statuses.test.ts, tests/unit/system-install.test.ts, tests/unit/upgrade-docs.node.test.ts, tests/disposable/70-usbmode.test.ts)", "verifies: REQ-SYS-028 (tests/unit/upgrade-statuses.test.ts, tests/unit/upgrade-docs.node.test.ts, tests/disposable/90-shutdown.test.ts)", "verifies: REQ-SYS-029 (tests/unit/upgrade-statuses.test.ts, tests/unit/upgrade-docs.node.test.ts, tests/disposable/30-reboot.test.ts)", "verifies: REQ-API-011 (tests/unit/upgrade-statuses.test.ts, tests/unit/upgrade-docs.node.test.ts, tests/disposable/60-upgrade.test.ts)", "verifies: REQ-API-012 (tests/unit/destructive-calls.node.test.ts, tests/unit/harness.node.test.ts, unchanged)", "verifies: REQ-API-013 (tests/unit/upgrade-statuses.test.ts: an error status keeps the tokens; tests/disposable/60-upgrade.test.ts, tests/disposable/70-usbmode.test.ts)", "verifies: REQ-AUTH-008, REQ-AUTH-009 (tests/disposable/60-upgrade.test.ts, tests/disposable/70-usbmode.test.ts: one new proof through one check-in after each restart)", "verifies: REQ-TEST-004 (tests/unit/harness.node.test.ts 'disruptive calls'; tests/disposable/60-upgrade.test.ts, tests/disposable/70-usbmode.test.ts)", "verifies: REQ-NET-004 (tests/unit/upgrade-statuses.test.ts 'upload time limit')"]
  notes: "Implementation (src/api/system.ts): the seven release routes, reboot and shutdown follow the 1.3.1 statuses through the generic status mapping; TSDoc per route: upload_fw (EPA 400, 409 check/install/format with the state kept, state reset, body deadline, derived time limit, 500), upload_ui (1 B..16 MiB inclusive, 409, 500 while a running check holds the archive, ~9 min deadline), check_fw (publisher-key signature, footer, no downgrade, strict Intel HEX, sticky 406, 409 disk format only, 500 task not created - call again), check_ui (three pinned publishers, a check without an upload ends failed, reported once, 409, 500), install_fw (every refusal 409 with its three causes, the 1.2.2 406 gone, fwUpgrade until the next reboot), install_ui (406, three 409 causes, 500 rename failed), usbmode (every build, only 409, no 406), reboot (tokens die, 409 before the token, three scopes, DEV-517 reset counter), shutdown (not powered off, power cycle, token always, two scopes). Each Token scope line names the scope the device also accepts; the library keeps asking for system:upgrade / system:config / system:shutdown. New exported uploadDeadlineMs(bytes) = 15 s + 1 s per started 32 000 bytes; without their own timeoutMs both uploads use the client's timeoutMs plus that deadline (Transport.defaultTimeoutMs, internal). The #pollVerification loop is unchanged: 406 -> verified false, the check_fw 404 with both readings, 409/500 as errors; comments cite OAS 3184, 3207-3214, 3312-3320. The DIAG-only install_bl, upload_bootldr, erase_cut/{us}, res_stat stay unbound (docs/COVERAGE.md out-of-scope rows, D11); no COVERAGE row of this step was pending, the release rows' notes were updated.\n\nUnit: npm run check on 2026-11-30 after the code commits: 177 files, 6838 tests passed (2 skipped, as before) in Node v24 and headless Chromium. New tests/unit/upgrade-statuses.test.ts (every documented status of the nine routes with its class, status and operation; the scopes asked for; 406 of install/usbmode no documented outcome and tokens kept; 409 of the install keeps the tokens; sticky 406; 500 then retry; 409 while polling; check_ui without upload; stop at the reported result; empty and exact-16-MiB archive; uploadDeadlineMs values; derived time limit for both uploads with a 'hang' reply; timeoutMs override), tests/unit/upgrade-docs.node.test.ts (TSDoc facts per REQ); system-install and system-upgrade-check tests updated (no 406 for install/usbmode); client.test allows the stateless uploadDeadlineMs export. Surface: one entry added (uploadDeadlineMs); nothing removed or retyped; changed outcomes listed in docs/MIGRATION-1.0.md 'Upgrade family, reboot and shutdown'.\n\nLive: EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T220653Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), fwv \"Encedo nGINE FW v1.3.1-sim\", PASSED on both legs (none, all): integration 25 files, 167 passed; disposable 12 files, 42 passed, 2 skipped (D-25, D-27); leak check clean; tear-down clean; 375 s / 378 s. Findings, identical on both legs (tests/disposable/60-upgrade.test.ts, 70-usbmode.test.ts, in name order after 50-storage and before 90-shutdown, which stays last): check_fw with nothing uploaded 404 (HemUnsupportedError); install_fw 409 before any upload, after a failed check and after the install; an image with an erased first byte verified false twice; the 3 145 727-byte image uploaded in ~20 ms and verified true in ~0.4 s; install acknowledged, a new boot in 12 ms with fwUpgrade true and the clock unset, the same client one proof through one check-in; check_ui without an upload 201 on every poll (3 s bound, HemTimeoutError - D-31); install_ui 406 before any upload and after the failed check of a 3 168-byte tar of no pinned publisher; usbmode acknowledged, a new boot in ~0.5 s with fwUpgrade cleared, one proof through one check-in. New difference row D-31 (upgrade family on the simulator). An earlier run, 20261129T215343Z, failed on leg none only in 70-usbmode: the test counted the call's own system:upgrade login as the login after the restart (2 proofs); the count now starts after the call (test fix, no library change).\n\nDecisions (standing approval, on the STEP-M4A-290 review list): (1) derived upload time limit = client timeoutMs + uploadDeadlineMs, 32 KB read as 32 000 B, rounded up, a caller timeoutMs replaces it; (2) the alternative scopes are only documented, not requested or reused; (3) an undocumented 406 of install_fw/usbmode stays HemOperationFailedError through the generic mapping; (4) no attended physical upgrade test written (needs a user-provided signed image, STEP-M4B-010); the disposable reboot test stays at 30-reboot, before the upgrade files. Not closed here: the (M4B) boxes of REQ-API-011, 013, AUTH-009, SYS-022, 025, 026, 028, 029; REQ-API-012/013 and AUTH-008/009 had no other open box (their live evidence re-run on both legs). Trace matrix: after review (not run in this step)."
reopened: []
cancelled: null
---

**Goal:** The release routes of the upgrade family, reboot and shutdown follow 1.3.1 statuses and scopes, and the upload → check → install cycle, USB mode, reboot and shutdown run unattended in the disposable class on the run's own virtual module (replacing the "not run" upgrade tests of the cancelled STEP-M3B-090).

**Notes:**
- `GET /api/system/upgrade/usbmode` [OAS] 3082-3138 (no 406);
  `check_fw` [OAS] 3139-3217 (404 = nothing uploaded 3175-3188; 406 sticky;
  500); `install_fw` [OAS] 3218-3264 (406 → 409); `check_ui`
  [OAS] 3265-3349; `install_ui` [OAS] 3350-3402; `POST upload_fw`
  [OAS] 3471-3586 (exactly `firmware.bin|hex`, `< 3 MiB` [OAS] 108; 400/413
  now answered 431-433; EPA 400 [OAS] 107, 3485 — STEP-M4A-020); `POST
  upload_ui` [OAS] 3587-3668; `GET /api/system/reboot` [OAS] 3858-3907;
  `GET /api/system/shutdown` [OAS] 3908-3945; busy 409 during an install
  [OAS] 157-166. The DIAG-only `install_bl` 3403, `upload_bootldr` 3669,
  `erase_cut/{us}` 3767, `res_stat` 3812 stay unbound (D11, coverage rows).
- `src/api/system.ts`: statuses and classes per route, `system:config` as
  the alternative scope where [OAS] allows it, size-scaled timeouts, the
  `#pollVerification` remap; reboot/shutdown/usbmode/install keep the
  restart semantics (REQ-API-013). REQ-AUTH-008/009: after a restart the
  401 re-authentication and the clock recovery run.
- Test images: the simulator accepts any non-`0xFF` `.bin` image and runs
  check and install without installing anything
  (https://github.com/encedo/hem-playground); the tests generate one, and a
  dashboard archive. On the physical unit the install tests stay attended
  and need a signed image (`EHEM_TEST_FIRMWARE_IMAGE`,
  `EHEM_TEST_DASHBOARD_ARCHIVE`, `EHEM_ALLOW_DISRUPTIVE=1`).
- Unit: every status per route, size boundary, timeouts. Live (disposable,
  REQ-TEST-004, in this order): firmware upload → check (poll) → install →
  login after the restart; dashboard upload → check → activate; USB mode
  (a reboot on the simulator); reboot and login through recovery; shutdown
  last (final on the simulator until the module is reset).
- `(M4B)`: a signed image and dashboard on the unit, USB mode, reboot
  time, shutdown, the transport's report (REQ-SYS-022, 025, 026, 028, 029,
  REQ-API-013). Size L.

**Definition of done**
- [x] Seven release routes, reboot and shutdown mapped per [OAS]; DIAG routes recorded unbound.
- [x] Disposable upgrade, USB-mode, reboot and shutdown tests run unattended with shutdown last.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
