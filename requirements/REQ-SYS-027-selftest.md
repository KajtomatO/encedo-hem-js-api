---
id: REQ-SYS-027
title: Run the self-test suite
status: verified
priority: must
revision: 5
source: start_point §5; user decision 2026-11-29 (standing approval; M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 1699-1799 operation, 1704-1718 what runs and `kat_busy`, 1720-1734 access, check order and concurrency, 1780-1791 403 / 409, 10191-10246 `SystemSelftestReply`, 10194 required list); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-SYS-017", "REQ-API-006"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Run the self-test suite

The library SHALL provide a call for `GET /api/system/selftest` that runs
the device's self-tests and returns their results.

**Rationale:** The self-test re-runs every check — also those disabled at
runtime by `cc_mode`, whose failures go only to `fls_raw` — updates the
latched fault state that the status call reports, and returns key-repository
statistics [OAS] 1704-1718, 10191-10246. Firmware 1.3.1 requires exactly
`system:config` on an initialised device (1.2.2 accepted any token)
[OAS] 1720-1722, 1780-1784, which is the scope the library already uses.
Only one on-demand run at a time: a second call while one runs gets 409
(not queued), and the busy 409 of an install or disk format comes first
[OAS] 1728-1734, 1787-1791. The reply's required list grows to
`last_selftest_ts`, `last_fls_state`, `last_entropytest_ts`, `last_kat_ts`,
`fls_state`, `selftest_ts`, `cc_mode`, `fls_raw`, `repo_stats`
[OAS] 10194; `kat_busy`, `selftests` (per test: runs at runtime or not) and
the PPA `se_state` are optional. `repo_stats.fragmented` is the deleted
space in percent and `freeslots` the free 32-byte chunks [OAS] 10232-10243;
the [C-SDK] recorded that the virtual HEM does not compute these two as
the contract says, so live tests check their presence only. The [C-SDK]
recorded about 5 seconds per run on firmware 1.2.2; the duration on 1.3.1
hardware is not recorded yet.
Introduced in M3; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The scope used is `system:config`, the exact scope the device requires
      on an initialised device; the TSDoc no longer says that any token is
      accepted. — STEP-M4A-080 (2026-11-29): `SystemApi.selftest` TSDoc; `tests/unit/system-selftest-attestation.test.ts`.
- [x] The result contains every field of the 1.3.1 required list with
      `repo_stats` (`total`, `deleted`, `invalid`, `fragmented`,
      `freeslots`), plus `kat_busy`, `selftests` and `se_state` when
      present; a missing required field raises `HemProtocolError`. — STEP-M4A-080 (2026-11-29): `SelftestResult`, `SelftestFlags`; `tests/unit/system-selftest-attestation.test.ts`.
- [x] A 409 raises `HemDeviceStateError`; its TSDoc names "a run is already
      in progress — retry after a pause" and the busy case. — STEP-M4A-080 (2026-11-29): `tests/unit/system-selftest-attestation.test.ts`.
- [x] Live on the local virtual HEM (rewritten from the open M3B box —
      user decision 2026-11-29): the self-test runs and its result parses;
      two overlapping calls give one result and one `HemDeviceStateError`,
      or the module's different answer is recorded in
      `docs/FW-1.3.1-DIFFERENCES.md`. — STEP-M4A-080 (2026-11-29): run 20261129T064916Z, pin f475f49f0d85c915977a7e0544720f994b75ea17, both legs: the self-test parsed; two overlapping runs from two clients gave one result and one `HemDeviceStateError` (409), as the reference says (`tests/integration/system.test.ts`).
- [x] (M4B) the self-test runs on the physical unit; its duration is
      recorded — carried from M3B — user decision 2026-11-29. —
      STEP-M4B-010, attended run 2026-12-07
      (`tests/attended/short-gaps-m4.test.ts`, gap-selftest): three on-demand
      self-tests 3 s apart took 1366, 1363 and 1361 ms, each result parsed
      (`kat`, `trng`, `temp` and `integrity` passed); `fls_state` 0
      throughout, no restart (uptime grew), the storage modes unchanged;
      `repo_stats` total 3, deleted 3, fragmented 43, freeslots 24414.
