---
id: REQ-SYS-025
title: Dashboard activation
status: verified
priority: must
revision: 5
source: start_point §5; user decision 2026-11-29 (standing approval; M3B cancelled; disposable virtual HEM policy); ref/api/hem-api-1.3.1.yaml (OAS 3093-3111 shared upgrade access, 3350-3402 operation, 3370-3377 check order, busy flag and audit)
depends_on: ["REQ-SYS-017", "REQ-API-011"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Dashboard activation

The library SHALL provide a call for `GET /api/system/upgrade/install_ui`
that activates the verified dashboard.

**Rationale:** Activation is the last step of a dashboard upgrade. Unlike a
firmware install it answers normally and does not restart the device
[OAS] 3355-3361. Firmware 1.3.1 refuses with 409 while the disks are
formatted, an install is in progress or the dashboard check is still
running, with 406 when there is no verified dashboard, and answers 500 when
the final rename fails (the old dashboard stays) [OAS] 3370-3377. On a
disposable virtual-HEM module the call runs automatically (user decision
2026-11-29); on the physical unit it needs an Encedo-signed archive from the
user. Introduced in M3; revised in M4 for firmware 1.3.1 — re-approved:
user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The scope used is `system:upgrade`; a 200 resolves the call.
- [x] A 406 (no verified dashboard) and a 409 (install in progress) raise
      their error classes.
- [x] A 500 raises `HemDeviceError`; the TSDoc names the three 409 causes,
      the 406 and the 500 of [OAS] 3370-3377. — STEP-M4A-250 (2026-11-30):
      `tests/unit/upgrade-statuses.test.ts`, `tests/unit/upgrade-docs.node.test.ts`.
- [x] Live on a disposable local virtual-HEM module (rewritten from the open M3B
      box — user decision 2026-11-29: the virtual HEM settles it): the
      call after a failed check raises `HemOperationFailedError`. — STEP-M4A-250 (2026-11-30):
      run 20261129T220653Z, hem-playground f475f49, both legs: 406 before any upload and after the failed check
      (`tests/disposable/60-upgrade.test.ts`).
- [ ] (M4B) attended, only if the user provides an Encedo-signed dashboard
      archive and decides to: upload, check and activation complete on the
      physical unit. — STEP-M4B-010: not run, no Encedo-signed dashboard
      archive was provided; not chosen, so carried by the user decision of
      2026-12-05 (the optional checks chosen were reboot and power,
      passphrase and storage, browser CORS and the approval on the paired
      phone); 1.0.0 is not blocked.
