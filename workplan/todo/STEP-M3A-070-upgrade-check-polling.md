---
id: STEP-M3A-070
title: Firmware and dashboard verification as start-and-poll
milestone: M3A
implements: ["REQ-SYS-021", "REQ-SYS-024"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
depends_on: ["STEP-M3A-010"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `client.system.checkFirmware()` and `client.system.checkDashboard()` start the device's verification, poll until it ends and return a clear result.

**Notes:**
- `GET /api/system/upgrade/check_fw` and `check_ui`, scope
  `system:upgrade`, fresh-optional, mass-storage only. Statuses: 201
  started, 202 still running, 200 verified, 406 failed; firmware: 404 no
  image staged; dashboard: 409 unexpected task state [YAML]. Encedo
  Manager polls every 5 s [MGR]: defaults poll 5 s, overall limit 300 s,
  both configurable per call; exceeding the limit raises
  `HemTimeoutError`; the caller's `AbortSignal` stops the loop with
  `HemAbortError`. Timers through the injectable clock so tests use
  `tests/support/timers.ts`.
- Result `{ verified: boolean }`: 200 → `true`, 406 → `false`. The
  response parser must accept 201/202 with an empty body as "pending".
- Firmware 404 means "nothing uploaded" [YAML], but 404 is also what
  hardware without mass storage answers: keep the mass-storage mapping
  (`HemUnsupportedError`) with a message naming both causes, through
  `unsupportedOn404(spec, error, alsoMeans)`, which exists for this.
  Dashboard 409 → `HemDeviceStateError`.
- Each poll is one device request through the queue; no login per poll
  (the token is cached).

**Definition of done**
- [ ] With a `fetch` replaying 201, 202, 202, 200 the firmware check
      resolves verified; 201, 202, 200 the dashboard check; a final 406
      resolves failed; 404 and 409 raise as above.
- [ ] Interval and limit configurable; limit → `HemTimeoutError`; abort →
      `HemAbortError`; the poll count matches the fake clock.
- [ ] Each operation has unit tests asserting method, path, headers, body
      and response mapping (Node 24 and the browser run), and TSDoc stating
      scope and milestone (`Introduced in M3.`) and the mass-storage note.
- [ ] `implements:` and `verifies:` tags exist for the REQs above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      files (revision bumped).
- [ ] `npm run surface:update` adds entries only; `npm run check` passes.
