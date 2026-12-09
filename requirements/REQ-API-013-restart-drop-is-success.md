---
id: REQ-API-013
title: Dropped connection after a restart request is not an error
status: verified
priority: must
revision: 8
source: start_point M3.3; user decision 2026-11-29 (standing approval; M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 298-308 connection close, 341 defrag 202, 3113-3124 usbmode, 3239-3250 install_fw, 3876-3877 reboot, 3912-3931 shutdown, 2318-2321 wipeout, 4026, 4069, 4075 defrag/start)
depends_on: ["REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Dropped connection after a restart request is not an error

An operation after which the device closes the connection and restarts SHALL
report success when the request was sent and the connection then dropped
without a response.

**Rationale:** On firmware 1.3.1 firmware install, the switch to USB mode,
reboot, shutdown and the wipe (classic and factory) answer 200 with
`Connection: close` and restart or stop about 2 s later [OAS] 298-308,
3113-3124, 3239-3250, 3876-3877, 3912-3931, 2318-2321; the key-storage
reclaim start answers 202 with `Connection: close` and restarts, while its
200 means "nothing to reclaim" and no restart [OAS] 341, 4026, 4069, 4075.
A reboot invalidates every issued token (new per-boot session key)
[OAS] 3877. The reply can still be lost when the restart wins the race, and
reporting that as a network failure would make every successful restart
look broken. A dropped connection after a reclaim start cannot tell 200
from 202, so it is treated as a restart (tokens dropped) with the report
unknown. Behind the local virtual HEM's TLS proxy the device's own
connection handling is not observable and an API reboot is an instant new
boot, so how a dropped connection surfaces stays a physical-device check.
Introduced in M3; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] For each of firmware install, reboot, shutdown, wipe (classic and
      factory), USB mode and reclaim start: a `fetch` that rejects after the
      request was dispatched resolves the call, and so does the documented
      success reply (200; 202 for the reclaim start). Wipe in both forms
      done — STEP-M4A-220 (2026-11-29): `tests/unit/wipe-passphrase.test.ts`,
      `tests/unit/conformance.test.ts`. The reclaim start — STEP-M4A-240 (2026-11-29):
      `tests/unit/defrag.test.ts` (202, 200, a drop with and without the sent
      flag, a cut-off 200 and 202), `tests/unit/conformance.test.ts` ("restart
      operations": every `restarts` operation, the reclaim start included,
      resolves on a drop).
- [x] The result states whether the device acknowledged with a response or
      the connection simply dropped.
- [x] An error status (401, 403, 406, 409) is still an error.
- [x] The token cache is emptied after any of these operations, except after
      a reclaim start answered 200 (nothing to reclaim, no restart), which
      keeps it and returns the report. — STEP-M4A-240 (2026-11-29): `invokeRestart` drops
      every token after each restarting call; `system.defragStart` after a 202,
      a drop and any other success status, not after a 200;
      `tests/unit/conformance.test.ts`, `tests/unit/system-power.test.ts`,
      `tests/unit/defrag.test.ts`.
- [x] Live on a disposable local virtual HEM module (`EHEM_TEST_DISPOSABLE=1`,
      loopback guard): a reboot and a classic wipe each resolve, and the
      next call logs in afresh (after re-initialisation for the wipe); a
      reclaim start resolves with either documented outcome. — STEP-M4A-240 (2026-11-29):
      run 20261129T205029Z, hem-playground f475f49, both legs:
      `tests/disposable/30-reboot.test.ts`, `tests/disposable/10-wipe-reinit.test.ts`,
      `tests/disposable/35-defrag.test.ts` (202 `started: true` with a new
      login through one check-in, then 200 `started: false` without one).
- [ ] (M4B) how `fetch` reports the dropped connection, and whether it can
      be told apart from an unreachable device, is recorded for each
      operation the user chooses to exercise — carried from M3B — user
      decision 2026-11-29. — STEP-M4B-010, attended runs 2026-12-05 and
      2026-12-07: no dropped connection was seen; each operation below was
      answered before the unit went away. Reboot
      (`tests/attended/power-cycle.test.ts`, 2026-12-05): `acknowledged:
      true`, unreachable on the way, answering again 14 s after the request.
      Shutdown (`tests/attended/restart-modes.test.ts`, 2026-12-07):
      `acknowledged: true`, then silent, a status probe 10 s later
      `HemTimeoutError` (no complete response within 3000 ms). Reclaim start
      (`tests/attended/passphrase-storage.test.ts`, check-d, 2026-12-07): 202
      with the report ([OAS] 4026, 4074-4075), `started: true`,
      `acknowledged: true`; the unit answered again 22 s after the request
      with uptime 14 s. An unplugged unit (2026-12-05): `HemTimeoutError`
      first, then `HemUnreachableError` with cause `ENETUNREACH`. Open: USB
      mode (2026-12-07) — no client-side record survived, the test host
      crashed during the unit's re-enumeration (what the unit presented is in
      REQ-SYS-026); the acknowledgement, the restart about 2 s after the 200
      and the end of HTTP traffic stay open, to be tested on a host that
      survives the re-enumeration, e.g. bare metal (user decision
      2026-12-07). That USB-mode part is left an open point with D-34 by the
      user decision of 2026-12-09 (not a priority), recorded as a carry,
      1.0.0 not blocked (the user's answer of 2026-12-09, "Carry it, like D-05");
      this box stays unchecked; the USB-mode test stays a to-do for such a host
      (ARCHITECTURE.md §11 risk 21).
