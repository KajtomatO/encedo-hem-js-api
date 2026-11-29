---
id: REQ-SYS-023
title: Dashboard archive upload
status: needs-reverify
priority: must
revision: 4
source: start_point §5; start_point M3.5; user decision 2026-11-29 (standing approval; M3B cancelled; disposable virtual HEM policy); ref/api/hem-api-1.3.1.yaml (OAS 107-109 upload limits, 258-261 upload scopes, 3587-3668 operation, 3597-3615 access, check order, size and the `check_ui` file lock, 3485 EPA 400)
depends_on: ["REQ-SYS-017", "REQ-API-011", "REQ-NET-009", "REQ-NET-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#7-transport"]
---

# Dashboard archive upload

The library SHALL provide a call for `POST /api/system/upgrade/upload_ui`
that uploads a dashboard archive given as bytes, a `Blob` or a stream.

**Rationale:** The dashboard is replaced by uploading a signed `webroot.tar`
archive; the same upload mechanics as for firmware apply [OAS] 3587-3600.
Firmware 1.3.1: size 1 byte to 16 MiB inclusive (more is 413, an empty body
400), another name 400, a 409 while an install or the post-init disk format
runs, and a 500 while a running dashboard check holds the archive open —
poll the check to its end before uploading [OAS] 107-109, 3601-3613. The
body deadline is as for firmware (about 9 minutes for 16 MiB), so this
call's default time limit is derived from the archive size as in
REQ-SYS-020. An EPA answers 400 (REQ-API-011). On a disposable virtual-HEM
module the upload runs automatically (user decision 2026-11-29).
Introduced in M3; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is the raw archive with `Content-Type:
      application/octet-stream` and `Content-Disposition` naming
      `webroot.tar`; the scope used is `system:upgrade`.
- [x] An archive larger than the device's 16 MiB upload limit raises
      `HemValidationError` before sending.
- [x] An empty archive raises `HemValidationError` before sending; an
      archive of exactly 16 MiB is sent (unit test). — STEP-M4A-250 (2026-11-30):
      `tests/unit/upgrade-statuses.test.ts` ("dashboard archive size").
- [x] The TSDoc states the PPA-only rule with the EPA 400, the 409, the 500
      during a running check, and the body deadline. — STEP-M4A-250 (2026-11-30):
      `tests/unit/upgrade-docs.node.test.ts`; the size-derived time limit in
      `tests/unit/upgrade-statuses.test.ts`.
- [x] Live on a disposable local virtual-HEM module (rewritten from the open M3B
      box — user decision 2026-11-29: the virtual HEM settles it): a
      test archive is uploaded and the dashboard check of REQ-SYS-024 starts.
      — STEP-M4A-250 (2026-11-30): run 20261129T220653Z, hem-playground f475f49, both legs: a tar with a manifest and a trailer of no pinned
      publisher uploaded, its check started (`tests/disposable/60-upgrade.test.ts`).
