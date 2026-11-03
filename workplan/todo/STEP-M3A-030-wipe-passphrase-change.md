---
id: STEP-M3A-030
title: Device wipe and user passphrase change
milestone: M3A
implements: ["REQ-SYS-016", "REQ-SYS-013"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#51-passphrase-login"]
depends_on: ["STEP-M3A-020"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `client.system.wipe()` erases the device through its own call, and `client.auth.changePassphrase()` rotates the user key; both leave the session in a defined state.

**Notes:**
- **Precondition:** REQ-SYS-013 was reworded on 2026-11-03 (revision 2,
  the open criterion replaced by the computation from [DOC] and [MGR]) and
  is `draft` until the user approves it. The step starts only after that.
- **Wipe:** body exactly `{ wipeout: true }`, scope `system:config`,
  restart class (STEP-M3A-010): a 200 or a dropped connection resolves; a
  406 (wipe refused) is `HemOperationFailedError` [YAML]. Afterwards the
  session is logged out: credential and token cache gone. Dedicated method,
  nothing else on the client can send `wipeout` (REQ-API-012).
- **Passphrase change:** `GET /api/system/config` (scope `system:config`)
  for `eid`, `spk` and `nonce`; derive the new key from the new passphrase
  with the login derivation (PBKDF2-HMAC-SHA256, 600 000 iterations, salt =
  `eid` as received; REQ-AUTH-003) → X25519 pair; secret = X25519(new
  private key, `spk`); `userkey_hmac` = HMAC-SHA256 keyed with that secret
  over the decoded `nonce`; body exactly `{ userkey, userkey_hmac,
  userkey_nonce }` with `userkey_nonce` as received — [DOC] states the
  formula and Encedo Manager's passphrase-change flow computes it so [MGR].
  Scope `system:config`. On success the session's credential becomes the
  new derived key (bound to the same `eid`) and the token cache is emptied;
  a 406 (wrong role) is `HemOperationFailedError`. The three fields are
  never sent individually and never through `updateConfig`.
- Vector test: fixed `eid`, `spk`, `nonce` and passphrase; the expected
  `userkey` and `userkey_hmac` are computed in the test with Web Crypto
  along the Manager's steps, independently of the library code, and
  recorded in `tests/support/vectors.ts`.
- Only a passphrase client can change the passphrase; a mobile-mode
  client raises before any request.

**Definition of done**
- [ ] Wipe: body, scope, restart handling, 406 mapping; credential and
      cache empty afterwards; no other method accepts `wipeout`.
- [ ] Passphrase change: config read, derivation, HMAC and body as above;
      vector test passes in Node 24 and the browser run; the next call
      logs in with the new credential; 406 mapping.
- [ ] Each operation has unit tests asserting method, path, headers, body
      and response mapping (Node 24 and the browser run), and TSDoc stating
      scope and milestone (`Introduced in M3.`).
- [ ] `implements:` and `verifies:` tags exist for the REQs above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      files (revision bumped).
- [ ] `npm run surface:update` adds entries only; `npm run check` passes.
