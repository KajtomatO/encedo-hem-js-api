---
id: STEP-M3A-010
title: Restart semantics, fresh-device token policy, reboot, shutdown
milestone: M3A
implements: ["REQ-API-013", "REQ-SYS-017", "REQ-SYS-028", "REQ-SYS-029"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#7-transport"]
depends_on: []
evidence:
  commits: ["65d546e"]
  tests: ["verifies: REQ-API-013 (tests/unit/system-power.test.ts, tests/unit/conformance.test.ts, tests/unit/node-transport.node.test.ts)", "verifies: REQ-SYS-017 (tests/unit/system-power.test.ts, tests/unit/conformance.test.ts)", "verifies: REQ-SYS-028 (tests/unit/system-power.test.ts)", "verifies: REQ-SYS-029 (tests/unit/system-power.test.ts)"]
  notes: "npm run check on 2026-11-03: 101 files, 2177 tests passed in Node v24.21.0 and headless Chromium (2113 before). Surface snapshot: 6 additions, nothing changed (HemErrorOptions.requestSent, HemUnreachableError.requestSent, RestartResult and its field, SystemApi.reboot, SystemApi.shutdown); the first attempt put requestSent into the constructor signature, which the snapshot check refused as a change, so it lives in HemErrorOptions. Restart class: OperationSpec.restarts, invokeRestart in src/api/core.ts resolves {acknowledged} and calls tokens.forgetAll(); HemUnreachableError.requestSent is true/false from the Node transport ('finish' event before 'error') and undefined from a generic fetch, so there any rejection of a restart call counts as dropped. A 200 whose body is cut off resolves acknowledged on a fetch that delivers the status; the Node transport loses the status with the body and reports requestSent: true (acknowledged: false). Fresh-device policy: OperationSpec.freshDevice; invokeRaw probes GET /api/system/status once when tokens.has(scope) is false and sends bare on inited: false; a probe failure is attributed to the operation with requestSent: false. Session gains has() and forgetAll(). REQ-API-013 box 1 (all five operations) stays open until wipe (030) and install/USB mode (080) land; boxes 2–4 ticked. The (M3B) boxes stay open."
reopened: []
cancelled: null
---

**Goal:** `client.system.reboot()` and `client.system.shutdown()` exist; an operation that restarts the device resolves when the connection drops after the request was sent; operations the reference marks as unauthenticated on a factory-fresh device are sent without a token when the device reports itself uninitialised. Both mechanisms are reused by the later M3A steps.

**Notes:**
- Reboot: `GET /api/system/reboot`, scope `system:config`, fresh-optional;
  the device answers 200, closes the connection and restarts about 2 s
  later. Shutdown: `GET /api/system/shutdown`, scope `system:shutdown`,
  always with a token. Both answer 409 while a software install is in
  progress (`HemDeviceStateError`) [YAML].
- **Restart class** (`OperationSpec.restarts`): reboot, shutdown, and in
  later steps wipe, firmware install and USB mode. The result is
  `{ acknowledged: boolean }`: `true` for a 200, `false` when `fetch`
  rejected after the request was dispatched. The Node transport knows when
  the request was written before the socket failed; the generic `fetch`
  path cannot tell, so there any rejection of a restart-class call counts
  as dropped and is documented as such — the `(M3B)` box of REQ-API-013
  records what each runtime reports. Error statuses (401 with its single
  re-authentication, 403, 406, 409) stay errors.
- After any restart-class success the token cache is emptied (new
  `Session` method that keeps the credential); only wipe (STEP-M3A-030)
  also discards the credential.
- **Fresh-device policy** (`OperationSpec.freshDevice`): config write,
  attestation, self-test, reboot, USB mode, and firmware and dashboard
  upload, check and install [YAML]. Rule: a cached token for the scope is
  used as is; otherwise the binding runs the public status call once and,
  when it reports `initialised: false`, sends without `Authorization` and
  without logging in; when initialised, the usual login applies. Shutdown
  is never fresh-optional.
- Conformance tables (`tests/unit/conformance.test.ts`) gain columns for
  the restart class and the fresh-device flag so STEP-M3A-130 can check
  every M3 operation against the reference's lists.
- TSDoc of every new public operation states the scope and `Introduced in
  M3.` (REQ-API-007); the restart-class operations document the dropped
  connection and the emptied token cache.

**Definition of done**
- [x] Reboot and shutdown: method, path, scope and 409 mapping as above;
      shutdown always carries a token; reboot goes bare on an
      uninitialised device.
- [x] A `fetch` that rejects after dispatch resolves a restart-class call
      with `acknowledged: false`; a 200 resolves with `true`; 401/403/406/409
      raise; the token cache is empty afterwards and the credential is kept.
- [x] Fresh-device policy: with a status reply of `inited: false` the
      flagged operations send no `Authorization` header and no login
      request; with an initialised device they send a token of their scope;
      a cached token skips the probe.
- [x] Unit tests for all of the above assert method, path, headers, body
      and response mapping (Node 24 and the browser run), using the
      recorded-request fake `fetch`.
- [x] `implements:` and `verifies:` tags exist for the REQs above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      files (revision bumped).
- [x] `npm run surface:update` adds entries only; `npm run check` passes.
