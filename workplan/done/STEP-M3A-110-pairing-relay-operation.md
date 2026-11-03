---
id: STEP-M3A-110
title: Pairing relay and the pairing operation
milestone: M3A
implements: ["REQ-AUTH-026"]
traces:
  architecture: ["ARCHITECTURE.md#53-mobile-approval", "ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#3-component-overview"]
depends_on: ["STEP-M3A-100"]
evidence:
  commits: ["97165ea"]
  tests: ["verifies: REQ-AUTH-026 (tests/unit/pairing.test.ts, tests/unit/pairing-relay.test.ts)"]
  notes: "npm run check on 2026-11-03: 113 files, 2539 tests passed in Node v24.21.0 and headless Chromium (2491 before). Surface snapshot: 47 additions, nothing changed (PairingRelay and its four calls, EncedoPairingRelay, the relay types, PendingPairing, PairOptions, PairingWaitOptions, PairingOutcome, the two default constants, HemClientOptions.pairingRelay, AuthApi.beginPairing/waitForPairing/pair). Shape chosen: begin/wait like mobile approval plus pair({onReady}) — the hand-over is the resolved PendingPairing, so no callback is needed with begin/wait. The configuration read of the operation uses scope auth:ext:pair (the reference lists it among the scopes the read accepts), so one token serves the whole operation; the (M3B) box confirms the device accepts it. The payload is the Manager's compact JSON {link, hash, user, email, hostname} with hash = standard base64 of 97165ea-256 over the request (vector test with 97165ea-256('abc')); the relay key comes from the device-bound POST /session {eid} as the C SDK found necessary. Only the relay's check leg is retried while waiting; a device failure or a failed finalise ends the wait, the latter as HemRelayError whose message names the stored key id. Timeout raises HemApprovalTimeoutError (operation auth.waitForPairing). sha256 added to the Web Crypto shim. The (M3B) box stays open."
reopened: []
cancelled: null
---

**Goal:** `client.auth.pair()` runs the device's pairing calls and a replaceable pairing relay in order, hands the caller what the phone must be shown, waits for the app, and finishes the pairing; a default relay for the Encedo broker ships.

**Notes:**
- `PairingRelay` interface in `src/relay/pairing.ts`, next to the approval
  relay, with its own `fetch` (REQ-AUTH-016 pattern): `session(eid)` →
  `{ epk, exp, paired }`; `register({ epk, eid, request })` → `{ rid,
  link }`; `check(rid)` → pending or `{ pid, reply }`; `finalise(rid, { kid,
  code })`. Default `EncedoPairingRelay` at `https://api.encedo.com/notify`:
  `POST /session` with `{ eid }` — the eid-bound form; a key from the
  bare `GET /session` is refused by `register/init` with 401 [C-SDK] —,
  `POST /register/init`, `GET /register/check/<rid>` (202 pending, 200
  with the reply), `POST /register/finalise/<rid>` with the validate
  result passed through unchanged [C-SDK]. Client option `pairingRelay`
  (`null` disables pairing; the device calls of STEP-M3A-100 still work).
- Order: config read (`auth:ext:pair` prefix-matches the config read's
  scope [YAML], so one token serves) for `eid`, `user`, `email`,
  `hostname` → `session(eid)` → `ext/init(epk)` → `register` → hand over
  → wait → `ext/validate` → `finalise`.
- Hand-over before the wait: `{ link, payload, device: { user, email,
  hostname } }` where `payload` is the compact JSON the Encedo app expects
  in the QR code — keys `link`, `hash`, `user`, `email`, `hostname` in that
  order, `hash` = standard base64 of SHA-256 over the `request` string —
  as Encedo Manager builds it and the app verifies (a wrong `hash` is
  refused: [C-SDK] finding of 2026-10-20). Drawing the QR code is the
  caller's job. Shape: a begin/poll/wait engine like mobile approval, or
  `pair({ onReady, timeoutMs, pollIntervalMs, signal })`; decide at the
  step and keep the surface small. Defaults: poll 5 s, wait 300 s; a
  timeout raises `HemApprovalTimeoutError`.
- If `finalise` fails after `ext/validate` succeeded, the error (a
  `HemRelayError`) carries the `kid` the device already stored, so the
  caller can `keys.delete` it (REQ-KEY-007).
- Unit tests with in-memory fakes for device and relay check the order and
  that every value is passed on unchanged; relay tests against canned
  broker responses; a browser-safe SHA-256 through the Web Crypto shim.

**Definition of done**
- [x] Relay interface, default relay with the four broker calls and their
      status handling, client option; relay failures are `HemRelayError`.
- [x] Pairing operation: order, hand-over data and payload bytes (test
      vector built from fixed inputs), wait with timeout and abort,
      finalise, `kid` on a failed finalise.
- [x] Unit tests (Node 24 and the browser run); TSDoc stating scope and
      milestone (`Introduced in M3.`) on every public operation.
- [x] `implements:` and `verifies:` tags exist for the REQ above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      file (revision bumped).
- [x] `npm run surface:update` adds entries only; `npm run check` passes.
