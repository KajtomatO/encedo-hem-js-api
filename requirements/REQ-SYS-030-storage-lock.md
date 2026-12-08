---
id: REQ-SYS-030
title: Hide a storage slot
status: verified
priority: must
revision: 5
source: start_point §5; start_point M3.6; user decision 2026-11-29 (standing approval; M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 248-251 storage prefix match, 266-268 one storage value per token, 287 storage scopes, 7802-7865 operation, 7814-7821 access and disks, 7822-7834 locked disk and automatic lock, 7849-7858 403 / 404 / 409)
depends_on: ["REQ-AUTH-005", "REQ-API-011", "REQ-AUTH-028"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Hide a storage slot

The library SHALL provide a call for `GET /api/storage/lock` that takes the
storage slot from the caller and hides that slot from the USB host.

**Rationale:** The device reads the slot from the token's scope, not from
the URL [OAS] 7808-7810, 248-251. The call therefore obtains a token whose
scope names the slot; slots are 0 and 1 (2 is the internal volume of DEBUG
builds only) [OAS] 287, 7821. Firmware 1.3.1: a digit that is not a disk of
the build, or a master token, is 403 (was 406); not initialised, an install
or the post-init disk format is 409, while an FLS state no longer blocks a
lock [OAS] 7814-7820, 7849-7858. A locked disk reports no medium, and an FLS
state or a USB bus reset (re-plug, host wake-up) also locks disk 1 by itself
[OAS] 7822-7834. The local virtual HEM has no USB host
(https://github.com/encedo/hem-playground), so the effect on the host is a
physical check. Introduced in M3; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] For slot N (0 or 1) the scope used is `storage:disk<N>`.
- [x] Any other slot value raises `HemValidationError`.
- [x] A 403 raises `HemForbiddenError` and a 409 `HemDeviceStateError`; the
      TSDoc states their 1.3.1 causes and no longer names a 406 — STEP-M4A-210 (2026-11-29):
      the causes in the message too, `tests/unit/storage.test.ts`,
      `tests/unit/logger-storage-docs.node.test.ts`.
- [x] The documentation states that the operation needs mass-storage
      hardware.
- [x] Live on the local virtual HEM: locking slot 0 and slot 1 succeeds —
      STEP-M4A-210 (2026-11-29), run 20261129T170349Z, both legs: empty 200 each, the status shows both `-`
      (`tests/disposable/50-storage.test.ts`).
- [x] (M4B) attended: exercised only if the user decides to, since it
      changes what the USB host sees; the host's view is recorded — carried
      from M3B — user decision 2026-11-29. — STEP-M4B-010, the user chose it
      (2026-12-05); attended run 2026-12-07
      (`tests/attended/passphrase-storage.test.ts`, check-l), status and
      host view after each step: at the start disk 0 `rw`, disk 1 `-` (host:
      `sdb` 29G read-write, `sdc` 0B); lock disk 0 → `-`, the host's `sdb`
      0B (no medium); lock disk 1 (after its read-only unlock) → `-`, `sdc`
      0B. The unit ended in its starting modes.
