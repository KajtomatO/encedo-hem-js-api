---
id: REQ-SYS-001
title: Device status
status: verified
priority: must
revision: 7
source: start_point §3; user decision 2026-11-29 (standing approval; firmware 1.3.x only); ref/api/hem-api-1.3.1.yaml (OAS 1544-1621 operation, 1554-1557 access, 1564-1568 conditional fields and `hostname`, 10008-10135 `SystemStatusReply`, 10011 required list, 10049-10062 `storage`, 10073-10093 `fls_state`, 10094-10103 `logger`, 10104-10108 `cc_mode`, 10113-10121 `defrag`, 10122-10135 `keystore`, 357 503)
depends_on: ["REQ-API-006"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Device status

The library SHALL provide a call for `GET /api/system/status` that returns
the device's liveness, initialisation state, clock state, self-test fault
state and the key-storage and audit-logger problems the device reports.

The device leaves fields out instead of sending defaults [OAS] 1564-1568,
10008-10135: `inited` appears only when false, `ts` and `time` only when the
clock is set, `https` only on a plain-HTTP request, `hostname` only when the
request's `Host` does not start with the configured name, `tts` only when
trusted time is off, `fw_upgrade` only after a firmware upgrade until the
next reboot, and the fault strings `logger` (`open`, `write`, `rename`,
`mqtt`, `queue`), `defrag` (`service`: key storage locked after a reclaim
that could not finish) and `keystore` (`broken`: broken key-chain ranges)
only in those states. The result turns these into explicit values.

**Rationale:** Status is the one call that works without a token on any
device in any state — also uninitialised, busy or in an FLS state — which
makes it the basis for health checks [OAS] 1554-1557. Firmware 1.3.1 adds
`cc_mode` to the required fields (bit set = that runtime self-test is
disabled, 0 = CC mode) [OAS] 10011, 10104-10108 and the three fault strings
[OAS] 10094-10103, 10113-10135; `storage` shows `"0:-"` before the SD card
is mapped (was `4294967295:-`) [OAS] 10049-10062. The only state in which
status is not served is the remote soft brick (FLS 0x80): the dispatcher
answers 503 [OAS] 357, 1554-1557, which the library raises as its
remote-lock class (REQ-API-002). The three fault strings cannot be produced
on the local virtual HEM, so they are unit-tested. Introduced in M1; revised
in M4 for firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing
approval).

**Acceptance criteria:**
- [x] No `Authorization` header is sent.
- [x] The fields the reference marks as required — `ctx`, `uptime`, `temp`,
      `fls_state` and `cc_mode` [OAS] 10011 — are required; the absence of
      any of them raises `HemProtocolError` naming it. — STEP-M4A-080 (2026-11-29): `SYSTEM_STATUS.required`; `tests/unit/system.test.ts` "requires %s (OAS 10011), naming it".
- [x] The result reports initialised as true unless `inited` is false, and
      clock-set as true exactly when `ts` or `time` is present.
- [x] `storage` and `format`, present only on mass-storage hardware, are
      passed through when present.
- [x] Unit (substituted `fetch`): `logger`, `defrag` and `keystore` are
      passed through when present (an unknown `logger` value too), and the
      result has explicit flags for "key storage locked" (`defrag` equal to
      `service`) and "key chain broken" (`keystore` equal to `broken`) that
      are false when the field is absent. — STEP-M4A-080 (2026-11-29): `SystemStatus.logger` / `defrag` / `keystore`, `keyStorageLocked`, `keyChainBroken`; `tests/unit/system.test.ts` (logger values incl. an unknown one, flags only for `service` / `broken`).
- [x] The TSDoc of the call and its result describes every conditional
      field above, the `storage` value `"0:-"` and the 503 of a remotely
      locked device, citing the OAS lines. — STEP-M4A-080 (2026-11-29): `SystemApi.status`, `SystemStatus` (OAS 1554-1557, 1564-1568, 10049-10062, 10073-10135, 357).
- [x] (M1B) the live response of the test device is recorded and parses —
      firmware 1.2.2 record, kept as history. 2026-10-07, fw 1.2.2-DIAG,
      clock set:
      `{"ctx":0,"uptime":2955,"ts":"2026-10-07T14:51:38Z","time":1791384698,"storage":["8388607:ro","234364924:-"],"temp":36,"fls_state":0}`.
      No `inited` (initialised), no `https` (over HTTPS), `ts`/`time`
      present (clock set), `storage` present (mass-storage hardware) — as
      §6 quirk 14 describes. Parsed: initialised true, clockSet true,
      trustedTime true, fwUpgrade false. After a cold boot the same call
      answered without `ts`/`time` (clock unset).
- [x] Live on the local virtual HEM: the status of a freshly created
      (uninitialised) module and of the initialised module parse; the
      responses are recorded in `docs/FW-1.3.1-DIFFERENCES.md`, with any
      field the module omits or adds compared with [OAS] 10008-10135. — STEP-M4A-080 (2026-11-29): run 20261129T071600Z, pin f475f49f0d85c915977a7e0544720f994b75ea17, both legs: the raw reply field names logged and the reply parsed for the fresh module (`scripts/playground-init.mjs`, before and after its check-in), the initialised one (`tests/integration/system.test.ts`) and the one after the wipe (`tests/disposable/10-wipe-reinit.test.ts`); recorded in `docs/FW-1.3.1-DIFFERENCES.md` (run of STEP-M4A-080): nothing beyond the schema in any state.
- [ ] (M4B) the status of the physical unit after its upgrade to 1.3.1 is
      recorded and parses, before and after initialisation. — After
      initialisation: STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/system.test.ts`): reply fields `cc_mode`, `ctx`,
      `fls_state`, `storage`, `temp`, `time`, `ts`, `uptime` (no `inited`,
      no `logger`, `defrag` or `keystore`), parsed as initialised, clock set,
      `fls_state` 0, `storage` `["60817407:rw", "181936124:-"]`, key storage
      not locked, key chain not broken; after each restart of the attended
      runs (2026-12-05, 2026-12-07) the reply without `ts` / `time` parsed as
      clock unset. Before initialisation: not observable, the unit was
      provisioned by the user before the step and the step made no wipe
      (user decision 2026-12-05); needs a unit in factory state — carried by
      the user decision of 2026-12-07.
