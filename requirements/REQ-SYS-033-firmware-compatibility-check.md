---
id: REQ-SYS-033
title: Firmware compatibility check
status: verified
priority: must
revision: 4
source: user decision 2026-11-29 (standing approval; firmware 1.3.x only, firmware 1.2.2 dropped); ref/api/hem-api-1.3.1.yaml (OAS 11 `info.version`, 14 `APP_NAME`, 1632-1634 version access, 10145-10147 `fwv`, 452-463 key storage after the upgrade); https://github.com/KajtomatO/encedo-hem-c-api (its firmware check, 2.0.0)
depends_on: ["REQ-SYS-002", "REQ-API-010"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#4-public-api--conventions"]
---

# Firmware compatibility check

The library SHALL provide a call that reads `GET /api/system/version` and
raises `HemUnsupportedError`, naming the found and the required version,
when the firmware version in `fwv` is below 1.3.0.

- **Parsing:** `fwv` is the firmware footer name, for example `Encedo nGINE
  FW v1.3.1`, with a build suffix such as `-DIAG`, `-DEBUG` or `-sim`
  [OAS] 14, 10145-10147. The call extracts major, minor and patch from the
  `v<major>.<minor>.<patch>` part; a `fwv` without that part raises
  `HemProtocolError`.
- **Result:** on success the version result of REQ-SYS-002 plus the parsed
  numbers.
- **No automatic probe:** no other call of the library runs this check; the
  caller decides when to.

**Rationale:** From 1.0.0 the library targets firmware 1.3.x only; 0.2.1 is
the last release for 1.2.2 (user decision 2026-11-29). The API has no
version negotiation, and a 1.2.2 device answers many 1.3.1 requests with
different statuses or fields, so a caller that starts a session should be
able to ask "is this device supported" once, with a clear error, instead of
meeting a protocol error later. The version call needs no token and works in
any device state [OAS] 1632-1634. A device upgraded from 1.2.2 to 1.3.1
cannot read its old key storage and must be wiped and initialised again
[OAS] 452-463; the error text for a 1.2.2 device says that the upgrade is
needed and points at the README. A newer firmware than 1.3.x is accepted
(firmware later than the contract may add fields, REQ-API-006). The
[C-SDK] made the same choice for its 2.0.0 (explicit call, no automatic
probe). Introduced in M4.

**Acceptance criteria:**
- [x] Unit (substituted `fetch`): `Encedo nGINE FW v1.3.0`, `v1.3.1`,
      `v1.3.1-DIAG` and `v1.3.1-sim` pass and report 1/3/0 and 1/3/1; `v1.2.2`
      and `v1.2.2-DIAG` raise `HemUnsupportedError` whose message names the
      found version and 1.3.0; a `fwv` without a version raises
      `HemProtocolError`. — STEP-M4A-080 (2026-11-29): `system.checkFirmwareSupport()`; `tests/unit/system.test.ts`.
- [ ] Unit: no other public call sends `GET /api/system/version` as a side
      effect (grep-style check on the bindings). — STEP-M4A-080 (2026-11-29): `tests/unit/firmware-support.node.test.ts`.
      Unticked in STEP-M4A-220 (2026-11-29): `system.recoverTls` now reads
      the version first to refuse an EPA build, as REQ-SYS-032 requires, so
      this criterion no longer holds as worded. No other call runs the
      compatibility check (`tests/unit/firmware-support.node.test.ts`), and
      the recoverTls read is the only other reader. The user decides the
      wording of this criterion or of REQ-SYS-032 (STEP-M4A-290 review list).
- [x] The TSDoc and the README describe the call, the accepted range and the
      upgrade note for 1.2.2 devices. — STEP-M4A-080 (2026-11-29): `SystemApi.checkFirmwareSupport`, `MIN_FIRMWARE_VERSION`; README "Checking compatibility with the device firmware".
- [x] Live on the local virtual HEM: the check passes and the parsed version
      is recorded. — STEP-M4A-080 (2026-11-29): run 20261129T064916Z, pin f475f49f0d85c915977a7e0544720f994b75ea17, both legs: passed, parsed 1.3.1 (`tests/integration/system.test.ts`).
- [x] (M4B) the check passes on the physical unit after its upgrade to
      1.3.1. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/system.test.ts`): firmware 1.3.1 against the minimum
      1.3.0, passed.
