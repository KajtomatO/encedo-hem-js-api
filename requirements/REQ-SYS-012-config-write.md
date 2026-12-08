---
id: REQ-SYS-012
title: Change device configuration
status: verified
priority: must
revision: 5
source: start_point §5; user decision 2026-11-29 (standing approval; M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 2155-2556 operation, 2163-2168 busy 409 and no FLS check, 2230-2245 mode 2 access, check order and validators, 2257-2268 save rule, 2495-2536 406 / 409 bodies, 10538-10669 `SystemConfigUpdateRequest`, 10671-10690 `SystemConfigUpdateReply`)
depends_on: ["REQ-AUTH-005", "REQ-API-012", "REQ-API-003", "REQ-API-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Change device configuration

The library SHALL provide a call for `POST /api/system/config` that changes
the device's general settings.

General settings [OAS] 10538-10669: `user`, `email`, `origin`, `trusted_ts`,
`trusted_backend`, `allow_keysearch`, `ctx`, `http_option_hsts`,
`http_option_dosprot_mode`, and on PPA `dnsd`, `storage_mode`,
`storage_disk0size`. The library checks them before sending as the device
does: `user` and `email` 1..63 printable ASCII, `origin` 1..127 printable
ASCII, `ctx` an integer 0..4294967295, `http_option_dosprot_mode` an integer
0..4, `storage_mode` one of 0x50, 0x51, 0x53, 0xA0, 0xA1, 0xA3,
`storage_disk0size` at least 1. `policy` cannot be sent (set once at
initialisation; the device refuses the whole request [OAS] 2237-2241).
User-key rotation, TLS import, CSR generation, the not-initialised bootstrap
and wipe use the same endpoint but have their own calls (REQ-SYS-013 to
REQ-SYS-016, REQ-SYS-035, REQ-SYS-042).

**Rationale:** Administering a device after provisioning means changing
these settings. Keeping the dangerous uses of the endpoint out of this call
is what REQ-API-012 requires. On firmware 1.3.1 each field is validated on
its own: an invalid field is not applied while the others are, the failed
field is not reported, and the reply is 200 `updated:true` whenever
anything changed, 200 `{"updated":false}` when nothing changed, and 400
`{"updated":false}` only when a field failed and nothing changed
[OAS] 2243-2245, 2257-2263. A concurrent save is 409 `{"updated":false}`
(repeat the request); a flash erase or write failure is 406
`{"updated":false}`, after which the next boot may still restore the new
values [OAS] 2264-2268, 2495-2536. Checking the device's rules before
sending (REQ-API-005) makes the "silently not applied" case impossible for
the fields the library sends; the 1.2.2 limit of 32 characters for `user`
would wrongly refuse valid names. The call works in any FLS state and is
refused with 409 only while an install or the post-init disk format runs
[OAS] 2163-2168; an external-authenticator token gets 403 [OAS] 2230-2233.
Changing `storage_mode`'s Disk1 nibble or `storage_disk0size` re-formats
both disks [OAS] 10643-10657. Introduced in M3; revised in M4 for firmware
1.3.1 — re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The scope used is `system:config`; only the given settings are sent.
- [x] The result contains `updated`, and `reboot_required` when present.
- [x] A 400 whose body has the shape of the success response exposes that
      body on the error; still true on 1.3.1 for the 400, 406 and 409
      bodies `{"updated":false}` [OAS] 10671-10690.
- [x] Each limit above is checked before sending: a value outside it raises
      `HemValidationError` and nothing is sent (unit test per field,
      boundary values included: `user` of 63 characters accepted, 64
      refused, a non-printable character refused, `storage_disk0size` 0
      refused). — STEP-M4A-080 (2026-11-29): `tests/unit/system-config-write.test.ts` (per field with boundaries). `ctx` is checked as 0..2147483647, narrower than the statement: the device's JSON parser clamps a written value beyond int32 ([OAS] 10589-10594); the statement's range is on the STEP-M4A-290 review list for the user.
- [x] The TSDoc states the 1.3.1 save rule (`updated:true` does not mean
      every field was applied — read the configuration back), the 409
      "repeat the request", the 406 "read back after the next restart", and
      that changing `storage_mode`'s Disk1 nibble or `storage_disk0size`
      re-formats both disks. — STEP-M4A-080 (2026-11-29): `SystemApi.updateConfig`, `ConfigUpdate`.
- [x] Live on the local virtual HEM (rewritten from the open M3B box —
      user decision 2026-11-29: the virtual HEM settles it): `user` is
      changed, read back with REQ-SYS-008 and restored. — STEP-M4A-080 (2026-11-29): run 20261129T064916Z, pin f475f49f0d85c915977a7e0544720f994b75ea17, both legs: `user` and `allow_keysearch` changed (`updated: true`), read back, the same value again `updated: false`, restored (`tests/integration/system.test.ts`).
      Physical unit, STEP-M4B-010, attended run 2026-12-08
      (`tests/attended/open-items-m4.test.ts`, item-tts): `trusted_ts`
      ([OAS] 10580-10582) written false — `updated` true, no
      `reboot_required`, read back false, the status reporting trusted time
      off with the clock still set; written back true — `updated` true, read
      back true, the status reporting trusted time on.
