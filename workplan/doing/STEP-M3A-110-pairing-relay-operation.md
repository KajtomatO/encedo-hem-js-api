---
id: STEP-M3A-110
title: Pairing relay and the pairing operation
milestone: M3A
implements: ["REQ-AUTH-026"]
traces:
  architecture: ["ARCHITECTURE.md#53-mobile-approval", "ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#3-component-overview"]
depends_on: ["STEP-M3A-100"]
evidence:
  commits: []
  tests: []
  notes: null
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
- [ ] Relay interface, default relay with the four broker calls and their
      status handling, client option; relay failures are `HemRelayError`.
- [ ] Pairing operation: order, hand-over data and payload bytes (test
      vector built from fixed inputs), wait with timeout and abort,
      finalise, `kid` on a failed finalise.
- [ ] Unit tests (Node 24 and the browser run); TSDoc stating scope and
      milestone (`Introduced in M3.`) on every public operation.
- [ ] `implements:` and `verifies:` tags exist for the REQ above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      file (revision bumped).
- [ ] `npm run surface:update` adds entries only; `npm run check` passes.
