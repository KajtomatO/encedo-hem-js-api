---
id: REQ-SYS-024
title: Dashboard verification as start-and-poll
status: needs-reverify
priority: must
revision: 4
source: start_point §5; start_point M3.4; user decision 2026-11-29 (standing approval; M3B cancelled; disposable virtual HEM policy); ref/api/hem-api-1.3.1.yaml (OAS 3093-3111 shared upgrade access, 3265-3349 operation, 3280-3283 access and file lock, 3285-3310 task checks incl. the pinned publishers, 3312-3320 state machine, 3337-3346 406 / 409 / 500)
depends_on: ["REQ-SYS-017", "REQ-API-011"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Dashboard verification as start-and-poll

The library SHALL provide a dashboard-check operation that starts the
device's verification through `GET /api/system/upgrade/check_ui`, polls it
until it finishes, and returns a clear final result.

**Rationale:** The dashboard check is asynchronous: 201 started (also when
nothing was uploaded — the check then fails), 202 running, and once it has
finished the next call reports the result once — 200 passed or 406 failed —
and resets to idle [OAS] 3312-3320. Firmware 1.3.1 accepts only archives
signed by one of three pinned Encedo web-UI publisher keys and checks tar
headers, untar and the manifest strictly [OAS] 3285-3310; a 409 now means
only that the disks are being formatted, and a 500 that the task could not
be created [OAS] 3337-3346. The operation stops at the first 200 or 406, so
"reported once" fits. Introduced in M3; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] With a `fetch` replaying 201, 202, 200 the operation resolves as
      verified; with a final 406 it resolves as failed.
- [x] A 409 (disk format in progress) raises `HemDeviceStateError` and a
      500 `HemDeviceError`; the TSDoc states the 1.3.1 meanings, the pinned
      publishers and that a check without an upload ends as failed. — STEP-M4A-250 (2026-11-30):
      `tests/unit/upgrade-statuses.test.ts`, `tests/unit/system-upgrade-check.test.ts`,
      `tests/unit/upgrade-docs.node.test.ts`.
- [x] The poll interval and the overall time limit are configurable;
      exceeding the limit raises `HemTimeoutError`.
- [x] Live on a disposable local virtual-HEM module (rewritten from the open M3B
      box — user decision 2026-11-29: the virtual HEM settles it): a
      check after the upload of an archive not signed by a pinned publisher
      resolves as failed; a check without an upload resolves as failed, or
      the module's different answer is recorded in
      `docs/FW-1.3.1-DIFFERENCES.md`. — STEP-M4A-250 (2026-11-30): run 20261129T220653Z, hem-playground f475f49, both legs
      (`tests/disposable/60-upgrade.test.ts`): the archive's check
      `verified: false`; without an upload the module answered 201 on every
      poll and the bounded check ended with `HemTimeoutError` — recorded as
      D-31.
