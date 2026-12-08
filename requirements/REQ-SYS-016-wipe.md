---
id: REQ-SYS-016
title: Device wipe
status: verified
priority: must
revision: 6
source: start_point §5; start_point M3.2; start_point M3.3; user decision 2026-11-29 (standing approval; M3B cancelled; disposable virtual HEM policy); ref/api/hem-api-1.3.1.yaml (OAS 46 HTTPS listener, 452-463 upgrade from 1.2.2, 540-543 classic wipe keeps `/tmp`, 2163-2168 no FLS check, 2318-2328 `wipeout`, 10547-10558 `wipeout` field)
depends_on: ["REQ-API-012", "REQ-API-013"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Device wipe

The library SHALL provide a dedicated call that wipes the device through
`POST /api/system/config`.

**Rationale:** A wipe erases keys and configuration and cannot be undone. On
the wire it is the field `wipeout` of the configuration write [OAS]
2318-2328; in the library it is a call of its own (REQ-API-012). Firmware
1.3.1: the reply is 200 with an empty body, the wipe starts 2 s later and
the device reboots; every other field of the request is ignored; `false` or
an unknown string is 400 (was 406); the wipe works in any FLS state and over
plain HTTP, which makes it the way out of a lasting FLS state and of a
device upgraded from 1.2.2 whose key storage cannot be read [OAS] 452-463,
2163-2168, 10547-10558. A classic wipe on PPA keeps `/tmp` with the TLS boot
files and `/webroot`, so HTTPS starts again after it [OAS] 46, 540-543,
2318-2325; whether HTTPS still starts once the device is initialised again
(the listener then uses the key-storage record `DNS:<hostname>`, [OAS] 46)
is not stated and is recorded on the physical unit. The factory form is
REQ-SYS-035. On a disposable virtual-HEM module the run created, the wipe
runs automatically (user decision 2026-11-29); everywhere else it stays
attended. Introduced in M3; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The call sends `{wipeout: true}` and nothing else when no other form
      is requested.
- [x] A dropped connection after the request is handled per REQ-API-013.
- [x] After the call the session's credential and token cache are empty.
- [x] A 400 (wipe refused) raises `HemBadRequestError`; the 1.2.2 mapping
      of 406 is gone from the TSDoc. — STEP-M4A-220 (2026-11-29): `tests/unit/wipe-passphrase.test.ts`,
      `tests/unit/tls-wipe-attestation-docs.node.test.ts`.
- [x] The TSDoc states the 1.3.1 facts above (reboot after 2 s, works in an
      FLS state and over `http:`, PPA keeps the TLS boot files and the web
      UI) and points at the factory form. — STEP-M4A-220 (2026-11-29): `SystemApi.wipe`;
      `tests/unit/tls-wipe-attestation-docs.node.test.ts`; the wipe on an
      `http:` client in `tests/unit/wipe-passphrase.test.ts`.
- [x] Live on a disposable local virtual-HEM module (rewritten from the open M3B
      box — user decision 2026-11-29: the virtual HEM settles it): the
      wipe succeeds, the module comes back reporting not initialised, and
      the harness initialises it again. — STEP-M4A-060 (2026-11-29): `tests/disposable/10-wipe-reinit.test.ts` (baseline run 20261129T045940Z, hem-playground f475f49, both policy legs): wipe acknowledged in about 155 ms, status initialised false (clock unset) within 0.2 s, check-in and provisioning again with the saved personalisation and policy, both roles log in.
- [ ] (M4B) attended and destructive: after the physical unit's upgrade to
      1.3.1, the wipe over plain HTTP brings it to not initialised; whether
      HTTPS is served after the wipe and after the re-initialisation is
      recorded. — STEP-M4B-010: not run, the unit was upgraded and provisioned
      by the user before the step and the step made no wipe; carried to a
      future unit that may be wiped by the user decision of 2026-12-05,
      confirmed 2026-12-07; 1.0.0 is not blocked.
