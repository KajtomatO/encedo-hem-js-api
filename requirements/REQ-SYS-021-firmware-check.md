---
id: REQ-SYS-021
title: Firmware verification as start-and-poll
status: needs-reverify
priority: must
revision: 4
source: start_point §5; start_point M3.4; user decision 2026-11-29 (standing approval; M3B cancelled; disposable virtual HEM policy); ref/api/hem-api-1.3.1.yaml (OAS 3093-3111 shared upgrade access and routing, 3139-3217 operation, 3155-3173 image check, 3175-3191 state machine, 3205-3214 404 / 406 / 409 / 500)
depends_on: ["REQ-SYS-017", "REQ-API-011"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Firmware verification as start-and-poll

The library SHALL provide a firmware-check operation that starts the
device's verification through `GET /api/system/upgrade/check_fw`, polls it
until it finishes, and returns a clear final result.

**Rationale:** The device verifies asynchronously: 404 when nothing was
uploaded, 201 when the check task was just started, 202 while it runs, 200
for a good image, 406 for a bad one — and 406 stays until the next upload
[OAS] 3175-3191. Callers should not have to write that loop. Firmware 1.3.1
checks the signature against the running firmware's publisher key, the
footer layout, a strict Intel HEX format, and refuses a downgrade (the same
version passes) [OAS] 3155-3173. A 409 now means only that the disks are
being formatted (the check is not blocked by an install) [OAS] 3207-3208,
3100-3106. A 500 means the task could not be created; the image stays and
the next call retries [OAS] 3212-3214 — the operation reports it as an
error and the TSDoc says that calling it again retries. A 404 is "nothing
uploaded" on PPA or the EPA build (REQ-API-011). Introduced in M3; revised
in M4 for firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing
approval).

**Acceptance criteria:**
- [x] With a `fetch` replaying 201, 202, 202, 200 the operation resolves as
      verified; with a final 406 it resolves as failed.
- [x] A 404 (nothing uploaded) raises an error saying so.
- [x] The poll interval and the overall time limit are configurable;
      exceeding the limit raises `HemTimeoutError`.
- [x] An `AbortSignal` stops the polling.
- [x] A 409 during polling raises `HemDeviceStateError` and a 500
      `HemDeviceError`; the TSDoc states their 1.3.1 meanings, the image
      checks including "no downgrade", and that a 406 is repeated until the
      next upload. — STEP-M4A-250 (2026-11-30): `tests/unit/upgrade-statuses.test.ts` (409 and 500
      while polling, a retry after the 500, the sticky 406),
      `tests/unit/upgrade-docs.node.test.ts`.
- [x] Live on a disposable local virtual-HEM module (rewritten from the open M3B
      box — user decision 2026-11-29: the virtual HEM settles it):
      after the upload of REQ-SYS-020 the check resolves as verified for an
      image the module accepts and as failed for one it refuses; the
      module's acceptance rule is recorded in `docs/FW-1.3.1-DIFFERENCES.md`.
      — STEP-M4A-250 (2026-11-30): run 20261129T220653Z, hem-playground f475f49, both legs: nothing uploaded → `HemUnsupportedError` (404); an image
      with an erased first byte → `verified: false` twice (sticky); the
      largest image → `verified: true` (`tests/disposable/60-upgrade.test.ts`);
      acceptance rule D-31.
