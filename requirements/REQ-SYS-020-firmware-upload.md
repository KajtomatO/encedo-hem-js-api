---
id: REQ-SYS-020
title: Firmware image upload
status: needs-reverify
priority: must
revision: 6
source: start_point §5; start_point M3.5; user decision 2026-11-29 (standing approval; M3B cancelled; disposable virtual HEM policy); ref/api/hem-api-1.3.1.yaml (OAS 107-108 upload limits, 258-261 upload scopes, 431-433 answered refusals, 3471-3586 operation, 3485 EPA 400, 3487-3491 access, 3493-3508 check order and state reset, 3513-3520 body deadline and connection close, 3526-3533 `Content-Disposition`, 3541-3552 size)
depends_on: ["REQ-SYS-017", "REQ-API-011", "REQ-NET-009", "REQ-NET-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#7-transport"]
---

# Firmware image upload

The library SHALL provide a call for `POST /api/system/upgrade/upload_fw`
that uploads a firmware image given as bytes, a `Blob` or a stream.

**Rationale:** Firmware images are megabytes of binary; requiring them as
one in-memory JSON value would add limits the platform does not have. The
device takes the raw image with a `Content-Disposition` header naming it
`firmware.bin` or `firmware.hex` [OAS] 3471-3480, 3526-3533. Firmware 1.3.1
answers the refusals it dropped silently on 1.2.2: an image of 3 MiB
(3 145 728 bytes) or more is 413, another name 400, an empty body 400
[OAS] 107-108, 431-433, 3493-3501; the largest accepted image is 3 145 727
bytes [OAS] 3541-3552, so the library's limit (an exported constant) moves
down by one byte — a migration-notes item. The library still checks size
and name before sending (REQ-API-005): a 400 after those checks most likely
means an EPA, where every upload is 400 (REQ-API-011, [OAS] 3485). A 409
means a firmware check is running, an install or the post-init disk format
is in progress; once that check has passed, the device forgets a previously
checked image even if this upload then fails [OAS] 3493-3508. The device
allows the body 15 s plus 1 s per 32 KB (about 110 s for 3 MiB), else 406
[OAS] 3513-3514, so the call's time limit must not be shorter (REQ-NET-004); the
library therefore derives this call's default time limit from the image
size, a choice made by Claude under the standing approval (user decision
2026-11-29) and on the STEP-M4A-290 review list.
`system:upgrade` stays the scope used; `system:config` is also accepted
since 1.3.1 [OAS] 258-261, 3487-3491. On a disposable virtual-HEM module the
upload runs automatically (user decision 2026-11-29). Introduced in M3;
revised in M4 for firmware 1.3.1 — re-approved: user decision 2026-11-29
(standing approval).

**Acceptance criteria:**
- [x] The body is the raw image with `Content-Type:
      application/octet-stream` and the required `Content-Disposition`
      header; the scope used is `system:upgrade`.
- [x] An empty image, an image of 3 145 728 bytes or more, or a file name
      other than the two allowed raises `HemValidationError` before sending;
      an image of 3 145 727 bytes is sent (unit test at both boundaries). —
      STEP-M4A-010 (2026-11-29): `MAX_FIRMWARE_BYTES` 3 145 727, `tests/unit/system-upload.test.ts`,
      `tests/unit/conformance.test.ts`.
- [x] A stream body is sent without being buffered where the runtime
      supports it; where it does not, the documentation says so.
- [x] The TSDoc states the PPA-only rule with the EPA 400, the 409 meanings
      and the state reset, and the body deadline with the call option that
      raises the time limit for a large image; the default time limit for
      this call is at least the device's deadline for the image size.
      Partial (STEP-M4A-020, 2026-11-29): the TSDoc states the EPA 400, the
      409 meanings, the state reset and the body deadline. — STEP-M4A-250 (2026-11-30): without
      `timeoutMs` the limit is the client's plus `uploadDeadlineMs(bytes)`
      (15 s + 1 s per started 32 000 bytes); `timeoutMs` replaces it;
      `tests/unit/upgrade-statuses.test.ts` ("upload time limit"),
      `tests/unit/upgrade-docs.node.test.ts`.
- [x] Live on a disposable local virtual-HEM module (rewritten from the open M3B
      box — user decision 2026-11-29: the virtual HEM settles it): a
      test image is uploaded and the firmware check of REQ-SYS-021 starts.
      — STEP-M4A-250 (2026-11-30): run 20261129T220653Z, hem-playground f475f49, both legs: a 4 096-byte refused image and a 3 145 727-byte image
      uploaded, each check started (`tests/disposable/60-upgrade.test.ts`).
