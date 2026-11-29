---
id: REQ-SYS-026
title: Reboot into USB mode
status: needs-reverify
priority: must
revision: 4
source: start_point §5; start_point M3.3; user decision 2026-11-29 (standing approval; M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 3082-3138 operation, 3088-3091 bootloader USB mode and builds, 3093-3111 shared upgrade access and check order, 3113-3117 effect); https://github.com/KajtomatO/encedo-hem-api-doc
depends_on: ["REQ-API-013", "REQ-SYS-017"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Reboot into USB mode

The library SHALL provide a dedicated call for `GET
/api/system/upgrade/usbmode` that reboots the device into its USB mode.

**Rationale:** Firmware 1.3.1 restarts into the bootloader's low-level USB
mode, on both builds [OAS] 3088-3091; [DOC] describes it as a serial mode
for uploading firmware. Either way the device leaves the network, so the
call is its own and is treated as a restart. The reply is 200 with
`Connection: close` and the restart follows about 2 s later; the only
refusal is 409 (install in progress or the post-init disk format) — the
1.2.2 406 is gone [OAS] 3107-3117, 3132-3136. The local virtual HEM treats
the call as a plain reboot (https://github.com/encedo/hem-playground), so
what the device presents over USB stays a physical check. Introduced in M3;
revised in M4 for firmware 1.3.1 — re-approved: user decision 2026-11-29
(standing approval).

**Acceptance criteria:**
- [x] The scope used is `system:upgrade`.
- [x] A dropped connection after the request is handled per REQ-API-013.
- [x] A 409 raises `HemDeviceStateError`; the TSDoc names its two causes and
      no longer mentions a 406; the operation is not marked PPA-only. — STEP-M4A-250 (2026-11-30):
      `tests/unit/upgrade-statuses.test.ts` (404 a plain `HemNotFoundError`),
      `tests/unit/system-install.test.ts`, `tests/unit/upgrade-docs.node.test.ts`.
- [x] Live on a disposable local virtual-HEM module: the call reports
      success and the module answers again with a new boot. — STEP-M4A-250 (2026-11-30): run 20261129T220653Z, hem-playground f475f49, both legs
      (`tests/disposable/70-usbmode.test.ts`): `acknowledged: true`, a new
      boot (the simulator's plain reboot, D-31), the same client logged in
      with one proof through one check-in.
- [ ] (M4B) attended and disruptive: exercised only if the user decides to;
      what the device then presents over USB is recorded — carried from M3B
      — user decision 2026-11-29.
