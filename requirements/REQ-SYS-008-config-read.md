---
id: REQ-SYS-008
title: Read device configuration
status: verified
priority: must
revision: 6
source: start_point §4; user decision 2026-11-29 (standing approval; breaking changes allowed in 1.0.0 with migration notes); ref/api/hem-api-1.3.1.yaml (OAS 2038-2154 operation, 2048-2052 access, 2054-2058 check order and `nonce`, 2059-2063 builds and `devid` removed, 10322-10420 `SystemConfigReply`, 10325 required list, 10333-10339 `instanceid`, 10373-10377 `policy`, 10412-10420 `spk` / `nonce`, 437)
depends_on: ["REQ-AUTH-005", "REQ-API-006", "REQ-AUTH-031"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Read device configuration

The library SHALL provide a call for `GET /api/system/config` that returns
the device configuration, its identity keys and its device policy.

**Rationale:** Day-to-day use needs the configuration read-only: who the
device belongs to, its identity keys, its origin allow-list, its option
flags and, since 1.3.0, the device policy set once at initialisation
(`raw_ecdh_enabled`, `pubkey_in_search`, `pubkey_in_list`; `[]` = none)
[OAS] 10373-10377, which decides whether raw ECDH and the public keys in
list and search replies are available. Firmware 1.3.x removed `devid`
(`instanceid` identifies the device) [OAS] 437, 2059-2063, and the 1.3.1
required list is [OAS] 10325: `iat`, `uts`, `eid`, `eid_sign`, `user`,
`email`, `hostname`, `dnsd`, `trusted_ts`, `trusted_backend`,
`allow_keysearch`, `policy`, `origin`, `ctx`, `ip`, `http_option_hsts`,
`http_option_dosprot_mode`, `spk`, `nonce`. Removing `devid` from the
result is a breaking change of 1.0.0 and a migration-notes item
(REQ-API-015, REQ-API-016); 0.2.1 throws `HemProtocolError` on every 1.3.x
device because it requires `devid`. A token is needed in every device state,
also uninitialised [OAS] 2048-2049, so this call is not one of REQ-SYS-017's.
Each read mints a fresh `nonce`, accepted once as `userkey_nonce` within 15
minutes [OAS] 2056-2058 (REQ-SYS-013). `instanceid` is present only on an
initialised device [OAS] 10333-10339. Introduced in M2; revised in M4 for
firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The scope used is `system:config` — `system.config()`, STEP-M2A-060
      (2026-10-27); it is one of the three exact scopes the device accepts
      [OAS] 2048-2050.
- [x] The result exposes every field of the 1.3.1 required list above, with
      key material (`eid`, `eid_sign`, `spk`, `nonce`) as bytes; a missing
      one raises `HemProtocolError` naming it; the result has no `devid`
      member. — STEP-M4A-080 (2026-11-29): `SYSTEM_CONFIG.required`; `tests/unit/system-config.test.ts` (each field, the OAS PPA example).
- [x] `policy` is exposed as a read-only list typed with the policy-name type
      shared with provisioning (REQ-AUTH-031); an unknown policy string is
      passed through. — STEP-M4A-080 (2026-11-29): `DeviceConfig.policy`; `tests/unit/system-config.test.ts`.
- [x] Optional fields (`instanceid` and the PPA-only `genuine_id`,
      `storage_mode`, `storage_disk0size`, `storage_capacity`) are included
      when present. — STEP-M4A-080 (2026-11-29): `tests/unit/system-config.test.ts`.
- [x] The TSDoc states the 15-minute single-use `nonce`, that `instanceid`
      exists only on an initialised device and that the 1.3.x `devid`
      removal is listed in the migration notes. — STEP-M4A-080 (2026-11-29): `SystemApi.config`, `DeviceConfig`.
- [x] (M2B) the live configuration of the test device is read; field
      presence is recorded — firmware 1.2.2 record, kept as history. Live
      2026-10-27 (STEP-M2B-060): all 19 required fields present (`email` is
      an empty string); every optional field present on this mass-storage
      build (`instanceid`, `genuine_id`, `storage_mode` 81,
      `storage_disk0size` 8388607, `storage_capacity` 242753531); `eid`,
      `eid_sign`, `spk`, `nonce` 32 bytes each; `origin` `*`,
      `trusted_backend` true, `trusted_ts` true, `allow_keysearch` true,
      `dnsd` false, `hsts` false, DoS mode 0.
- [x] Live on the local virtual HEM, in both policy legs (0x0 and 0x7): the
      configuration parses and `policy` equals the policy the module was
      initialised with (`[]`, or all three names). — STEP-M4A-080 (2026-11-29): run 20261129T064916Z, pin f475f49f0d85c915977a7e0544720f994b75ea17, both legs: `policy` `[]` and all three names, equal to the raw reply and to the init helper's request (`tests/integration/system.test.ts`, `tests/disposable/10-wipe-reinit.test.ts`).
- [x] (M4B) the configuration of the physical unit after its initialisation
      on 1.3.1 is read; field presence and `policy` are recorded. —
      STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/config-logger.test.ts`, `system.test.ts`): `policy`
      `["pubkey_in_search", "pubkey_in_list"]`; optional fields present
      `instanceid`, `genuineId`, `storageMode`, `storageDisk0Size`,
      `storageCapacity`; `origin` `*.ence.do *.encedo.com *.onchato.com
      encedo.github.io`, `trusted_ts` and `trusted_backend` on, `hsts` off,
      DoS protection mode 2.
