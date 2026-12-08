---
id: REQ-API-011
title: Clear error for operations the hardware build does not provide
status: verified
priority: must
revision: 9
source: start_point G20; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 26-35 builds, 78 PPA-only routes on EPA, 107 and 3485 EPA uploads, 346 404 meaning, 2624, 2784, 2919, 3091 operations of all builds, 2979, 3151, 3206, 3228, 3278, 3366, 7812, 7877, 7929, 7963, 8110, 8161, 8200, 8293 PPA-only operations); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#2-context--constraints"]
---

# Clear error for operations the hardware build does not provide

An operation that the reference marks as PPA only SHALL fail with an
unsupported-operation error when the device's build does not provide it.

**Rationale:** Firmware 1.3.1 has two release builds: PPA, with mass
storage, and EPA, the multi-chip module without it [OAS] 26-35. PPA-only
are the attestation-certificate (provisioning) write [OAS] 2979, firmware
and dashboard check and install [OAS] 3151, 3228, 3278, 3366, the two
uploads [OAS] 3485, the storage operations [OAS] 7812, 7877, 7929, 7963,
and audit-log listing and download [OAS] 8110, 8161, 8200, 8293.
Attestation (`GET` with and without a nonce, `POST`) and the switch to USB
mode exist on both builds [OAS] 2624, 2784, 2919, 3091, so they leave the
1.2.2 "MSC build only" list. An EPA answers 404 for a PPA-only route
[OAS] 78 — the `upgrade/*` GET routes only after their access check
[OAS] 3151 — but 400 for an upload, after the generic name and size checks
[OAS] 107, 3485. Without translation either looks like a library bug.
Because the library checks the upload name and size before sending, a 400
from an upload most likely means an EPA build; the error names both causes.
Decision (Claude, standing approval 2026-11-29, STEP-M4A-020): such a 400
raises `HemUnsupportedError` with status 400 and the `HemBadRequestError`
as its `cause`; a 404 of a PPA-only operation keeps the device's
`HemNotFoundError` as the `cause` of its `HemUnsupportedError` in the same
way.
On 1.3.1 a 404 also means "object not found" [OAS] 346: an unknown log file
id, or for `check_fw` "nothing uploaded" [OAS] 3206, so those errors name
both causes too. The local virtual HEM runs a PPA module, so the EPA path
stays unit-tested. Introduced in M2; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The documentation of each PPA-only operation states that it needs a
      PPA (mass-storage) build (checked together with REQ-API-007); the
      attestation and USB-mode operations no longer carry that note. —
      STEP-M4A-220 (2026-11-29): attestation no longer `mscOnly`; `tests/unit/operation-docs.node.test.ts`
      (every `mscOnly` operation's note), `tests/unit/tls-wipe-attestation-docs.node.test.ts`
      (no note on attestation and USB mode).
- [x] A 404 from each PPA-only operation other than the two uploads (the
      provisioning write included, [OAS] 2979) raises `HemUnsupportedError`
      (unit test per operation) — STEP-M4A-020 (2026-11-29): eleven calls in
      `tests/unit/status-mapping.test.ts`, each with the `HemNotFoundError`
      as the `cause`.
- [x] A 400 from the firmware or dashboard upload, sent after the library's
      own name and size checks, raises `HemUnsupportedError` whose message
      names both causes: an EPA build, or input the device refused
      ([OAS] 107, 3485) — STEP-M4A-020 (2026-11-29):
      `unsupportedUpload` in `src/api/core.ts`,
      `tests/unit/status-mapping.test.ts`.
- [x] For audit-log download, where 404 also means an unknown file id, the
      error states both possible causes — STEP-M2A-070 (2026-10-27); still
      true on 1.3.1 ([OAS] 346, 8293).
- [x] For the firmware check, a 404 error states both possible causes:
      nothing uploaded, or an EPA build ([OAS] 3206) — STEP-M4A-020
      (2026-11-29): "nothing uploaded, or the last upload failed" next to
      "mass-storage hardware", `tests/unit/status-mapping.test.ts`.
- [x] (M2B) the M2 operations of this kind run on the test device, and its
      hardware build is recorded — firmware 1.2.2 record, kept as history.
      Live 2026-10-27 (STEP-M2B-060): the test device is a mass-storage
      build (`PPA rev 2.2`, `Encedo nGINE FW v1.2.2-DIAG`, status `storage`
      `["8388607:ro", "234364924:-"]`, the storage fields in the
      configuration); listing and download worked.
- [x] Live on the local virtual HEM (PPA module): audit-log listing and
      download, the storage operations and the upgrade flow (on a
      disposable module) succeed, so the PPA path is shown not to raise
      `HemUnsupportedError`. Listing, download and storage done — STEP-M4A-210 (2026-11-29),
      run 20261129T170349Z, both legs (`tests/integration/config-logger.test.ts`,
      `tests/disposable/50-storage.test.ts`). The upgrade flow — STEP-M4A-250 (2026-11-30): run 20261129T220653Z, hem-playground f475f49, both legs
      (`tests/disposable/60-upgrade.test.ts`: both uploads, both checks, the
      install and the activation's 406).
- [x] (M4B) the build of the physical 1.3.1 unit (PPA or EPA, from the
      version and status replies) is recorded, and the PPA-only operations
      the user allows run on it. — STEP-M4B-010: a PPA build (`hwv` `PPA rev
      2.2`, status `storage` `["60817407:rw", "181936124:-"]`, the storage
      fields in the configuration; REQ-TEST-009). PPA-only operations run:
      audit-log listing and download (integration run 2026-12-05,
      `tests/integration/config-logger.test.ts`), storage lock and unlock of
      disks 0 and 1 (attended run 2026-12-07,
      `tests/attended/passphrase-storage.test.ts`, check-l; REQ-SYS-030,
      REQ-SYS-031); none raised `HemUnsupportedError`. Not run: the
      provisioning-certificate write and the firmware and dashboard uploads;
      not chosen, so carried by the user decision of 2026-12-05 (no
      provisioning; the optional checks chosen were reboot and power,
      passphrase and storage, browser CORS and the approval on the paired
      phone).
