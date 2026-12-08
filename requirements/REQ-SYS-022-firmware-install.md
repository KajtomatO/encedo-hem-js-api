---
id: REQ-SYS-022
title: Firmware install
status: verified
priority: must
revision: 5
source: start_point §5; start_point M3.2; start_point M3.3; user decision 2026-11-29 (standing approval; M3B cancelled; disposable virtual HEM policy); ref/api/hem-api-1.3.1.yaml (OAS 3093-3111 shared upgrade access, 3218-3264 operation, 3232-3243 device state, check order and effect, 3258-3259 409, 10109-10112 `fw_upgrade`)
depends_on: ["REQ-API-012", "REQ-API-013", "REQ-SYS-017"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Firmware install

The library SHALL provide a dedicated call for `GET
/api/system/upgrade/install_fw` that installs the verified firmware image.

**Rationale:** Installing restarts the device into its bootloader and
replaces the firmware; the reply is 200 with `Connection: close` and no
further HTTP traffic follows; afterwards status reports `fw_upgrade` until
the next reboot [OAS] 3239-3243, 10109-10112. It is irreversible, so it is a
call of its own (REQ-API-012). Firmware 1.3.1 answers every refusal with
409: no successfully checked image (nothing uploaded, not checked, check
running or failed — 406 on 1.2.2), an install already in progress, or the
post-init disk format [OAS] 3232-3237, 3258-3259. On a disposable
virtual-HEM module the install runs automatically (user decision
2026-11-29); the module only simulates it (https://github.com/encedo/hem-playground).
On the physical unit it stays attended and needs a signed image from the
user; the same firmware version is accepted by the check, so re-installing
1.3.1 exercises the flow without a version change [OAS] 3158-3162.
Introduced in M3; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] A dropped connection after the request is handled per REQ-API-013.
- [x] A 409 (no checked image, install in progress or disk format) raises
      `HemDeviceStateError`, whose TSDoc names the three causes; the 1.2.2
      mapping of 406 is gone. — STEP-M4A-250 (2026-11-30): `tests/unit/upgrade-statuses.test.ts`
      (409, tokens kept; 406 no documented outcome), `tests/unit/system-install.test.ts`,
      `tests/unit/upgrade-docs.node.test.ts` (no 406 in the TSDoc).
- [x] The call never happens as a side effect of upload or check.
- [x] Live on a disposable local virtual-HEM module (rewritten from the open M3B
      box — user decision 2026-11-29: the virtual HEM settles the API
      flow): install without a checked image raises `HemDeviceStateError`;
      after upload and a passed check the install reports success, the
      module restarts and status reports `fw_upgrade`. — STEP-M4A-250 (2026-11-30): run 20261129T220653Z, hem-playground f475f49, both legs
      (`tests/disposable/60-upgrade.test.ts`): 409 before any upload and after
      a failed check; `acknowledged: true`, a new boot with `fwUpgrade`
      true, the same client logged in with one proof through one check-in;
      `fwUpgrade` false after the next restart (`tests/disposable/70-usbmode.test.ts`).
- [ ] (M4B) attended and disruptive, only if the user provides a signed
      1.3.x image and decides to: upload, check and install on the physical
      unit complete and the unit answers again with the installed version. —
      STEP-M4B-010: not run, no signed 1.3.x image was provided; not chosen,
      so carried by the user decision of 2026-12-05 (the optional checks
      chosen were reboot and power, passphrase and storage, browser CORS and
      the approval on the paired phone); 1.0.0 is not blocked.
