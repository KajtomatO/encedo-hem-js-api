---
id: STEP-M4A-250
title: "Upgrade family (upload/check/install firmware and dashboard, usbmode), reboot and shutdown 1.3.1; upgrade tests on the disposable virtual HEM"
milestone: M4A
implements: ["REQ-API-011", "REQ-API-012", "REQ-API-013", "REQ-AUTH-008", "REQ-AUTH-009", "REQ-SYS-020", "REQ-SYS-021", "REQ-SYS-022", "REQ-SYS-023", "REQ-SYS-024", "REQ-SYS-025", "REQ-SYS-026", "REQ-SYS-028", "REQ-SYS-029", "REQ-TEST-004"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours", "ARCHITECTURE.md#8-testing-policy"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-080"]
evidence:
  commits: []
  tests: []
  notes: null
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
- [ ] Seven release routes, reboot and shutdown mapped per [OAS]; DIAG routes recorded unbound.
- [ ] Disposable upgrade, USB-mode, reboot and shutdown tests run unattended with shutdown last.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
