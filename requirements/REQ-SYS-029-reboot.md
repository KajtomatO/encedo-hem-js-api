---
id: REQ-SYS-029
title: Device reboot
status: verified
priority: must
revision: 4
source: start_point §5; start_point M3.3; user decision 2026-11-29 (M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 3858-3907 operation, 3869-3886 access, effect and bootloader reset counter, 216-221 per-boot session key)
depends_on: ["REQ-API-013", "REQ-SYS-017"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Device reboot

The library SHALL provide a call for `GET /api/system/reboot` that reboots
the device.

**Rationale:** A reboot is needed after a TLS import and is the remedy for
several device states. The device answers 200 with `Connection: close` and
restarts about 2 s later; every issued token becomes invalid [OAS] 216-221,
3875-3877. On firmware 1.3.1 the 409 (install or post-init disk format) is
checked before the token, `system:config` is one of the three exact scopes
accepted, and an API reboot clears the bootloader reset counter, so quick
reboots in a row no longer leave the device in USB mode [OAS] 3869-3886.
The local virtual HEM restarts instantly, so the time until the device
answers again is a physical measurement. Introduced in M3; citations
refreshed for firmware 1.3.1 in M4 (record-only edit, meaning unchanged).

**Acceptance criteria:**
- [x] The scope used is `system:config`.
- [x] A dropped connection after the request is handled per REQ-API-013.
- [x] A 409 (install in progress) raises `HemDeviceStateError`.
- [x] (M4B) attended and disruptive: the physical unit is rebooted and the
      time until it answers again is recorded — carried from M3B — user
      decision 2026-11-29. — STEP-M4B-010, attended run 2026-12-05
      (`tests/attended/power-cycle.test.ts`): `system.reboot()` answered
      `acknowledged: true`; unreachable on the way, it answered again 14 s
      after the request with uptime 7 s and the clock cleared; the next call
      succeeded in 1323 ms with one login and one automatic check-in.
