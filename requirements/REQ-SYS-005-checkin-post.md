---
id: REQ-SYS-005
title: Check-in step 2
status: verified
priority: must
revision: 8
source: start_point M1.3; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 1872-2037 operation, 1881-1884 access and busy 409, 1892-1895 trusted backend keys, 1896-1905 `jti` and the `trusted_backend` condition, 1907-1912 check order, 1914-1933 actions, 1935-1949 `newcrt`, 1951-1960 `iat`, 2030-2035 500, 10290-10320 `SystemCheckinReply`, 540-543 `newcrt` fixed)
depends_on: ["REQ-API-002", "REQ-API-007"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Check-in step 2

The library SHALL provide a call for `POST /api/system/checkin` that hands
the backend's reply to the device and returns the device's result.

The device validates the reply, renews its TLS certificate when the reply
carries one, sets its clock from the reply's `iat`, and — only when its
`trusted_backend` option is on — runs the management action the reply
carries [OAS] 1904-1905, 1914-1933:

- `L` lock: the user account is refused at login until the next power-up,
  every issued token and nonce becomes invalid, only a master login works;
  the configuration is not touched.
- `W` wipe: configuration and keys are wiped and the device reboots
  **before** replying, so there is no HTTP response.
- `B` soft brick: the listeners close and every other request on an open
  connection gets 503 until power-up; the reply is still sent.
- `R` report and `U` force upgrade: no action in this firmware.

The decoded action is reported in `status` (`OK`, `L`, `W`, `R`, `B`, `U`
or `???`) also when `trusted_backend` is off and nothing ran
[OAS] 10295-10303.

**Rationale:** The second step can change or disable the device on the
backend's say-so. A caller relaying replies has to know that, so the call's
documentation states it. Firmware 1.3.1 rewrote the actions (`L` no longer
erases the user key, `U` does nothing) [OAS] 1914-1933 and fixed the
certificate renewal: `newcrt` replaces the stored certificate again, also
for a chain, and is used after a reboot [OAS] 540-543, 1935-1949 (quirk 16
of ARCHITECTURE.md §6 is gone). The clock is set only when 1631050000 <
`iat` < 4102444800, after the reply [OAS] 1951-1960, so a successful
check-in can leave the clock unset. A 409 means a software install or the
post-init disk format is running [OAS] 1881-1884. The library cannot tell a
`W` reply apart before sending it (the action is an HMAC the device checks
[OAS] 1914-1916), so a dropped connection after sending surfaces as
`HemUnreachableError` with the request sent. The token-cache consequence of
`L` is REQ-SYS-034. The local virtual HEM
(https://github.com/encedo/hem-playground) describes itself as reporting
remote actions without running them and as not installing delivered
certificates, so the action and renewal effects are settled on the physical
device. Introduced in M1;
revised in M4 for firmware 1.3.1 — re-approved: user decision 2026-11-29
(standing approval).

**Acceptance criteria:**
- [x] The body is `{checked}` with the reply string unmodified; no
      `Authorization` header is sent.
- [x] The result contains `status`, and `newcrt`, `newfws` and `newuis` when
      present.
- [x] A 401 (reply invalid, nonce unknown or issuer not trusted) raises
      `HemUnauthenticatedError` without a login attempt.
- [x] The call's documentation lists the 1.3.1 actions and the condition
      under which they run as stated above, the `iat` window, the 409, and
      that a `W` with `trusted_backend` on ends without a reply. — STEP-M4A-080 (2026-11-29): `SystemApi.postCheckin` / `checkin` TSDoc.
- [x] The `status` type of the result names the seven values of
      [OAS] 10295 and still accepts another string (REQ-API-006). — STEP-M4A-080 (2026-11-29): `CheckinStatus` / `CHECKIN_STATUSES`; `tests/unit/checkin.test.ts`.
- [x] (M1B) after a completed check-in the status call reports the clock as
      set — firmware 1.2.2 record, kept as history. 2026-10-07:
      `postCheckin` answered `{status: "OK"}` and the next `status` had
      `ts`/`time` (clock set). The check-in also corrected the clock: 4.2 h
      after the previous sync the device was 19 minutes ahead (about 9 %
      fast, §6 quirk 17) and read the right time afterwards.
- [x] Live on the local virtual HEM (through `api.encedo.com`): a check-in
      of a freshly created module answers `status` `OK` and the next status
      reports the clock as set. — STEP-M4A-080 (2026-11-29): run 20261129T071600Z, pin f475f49f0d85c915977a7e0544720f994b75ea17, both legs: the init helper's check-in of the freshly created module answered `OK` and the next status reported the clock set (`scripts/playground-init.mjs` stops unless it does); the same after the wipe (`tests/disposable/10-wipe-reinit.test.ts`).
- [x] (M4B) on the physical unit after its upgrade a check-in answers
      `status` `OK` and sets the clock; whether `newcrt` is delivered and
      answered `OK` is recorded. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/checkin-health.test.ts`): `status` `OK` and the
      clock set afterwards; the backend's reply carried `newuis` and no
      `newcrt`, so no certificate renewal was delivered. How the unit
      handles one, and the cloud actions, which only `api.encedo.com` can
      trigger (difference-log row D-05), are carried to a later session or
      unit by the user decision of 2026-12-08; 1.0.0 is not blocked.
      Attended run 2026-12-05 (`tests/attended/power-cycle.test.ts`): after
      an unplug and replug the unit answered with uptime 8 s and the clock
      unset; the first call ran exactly one automatic check-in and one
      login, and the status afterwards reported the clock set.
