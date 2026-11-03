---
id: STEP-M3A-100
title: Mobile-app pairing device calls
milestone: M3A
implements: ["REQ-AUTH-023", "REQ-AUTH-024", "REQ-AUTH-025"]
traces:
  architecture: ["ARCHITECTURE.md#53-mobile-approval", "ARCHITECTURE.md#6-protocol-bindings"]
depends_on: []
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `client.auth` offers the three pairing calls of the device — pairing request, pairing reply, identity proof — each with scope `auth:ext:pair` and its inputs checked before sending.

**Notes:**
- `POST /api/auth/ext/init` `{ epk }` → `{ request, eid }`;
  `POST /api/auth/ext/validate` `{ pid, reply }` → `{ kid, code }`;
  `POST /api/auth/ext/mac` `{ epk }` → `{ nonce, mac, eid }` as bytes
  [YAML]. Scope `auth:ext:pair` for all three (a user-role token).
  Names (tentative, fixed at the step): `auth.pairingRequest`,
  `auth.pairingReply`, `auth.identityProof`.
- `epk` and `pid` are taken as `Uint8Array` and must be 32 bytes
  (`HemValidationError` otherwise); the library encodes base64. `request`
  and `reply` stay opaque strings (relay-style values, REQ-API-004).
- The device demands the user role, so a mobile-mode client cannot pair:
  the three calls raise `HemUnsupportedError` before any device or relay
  request — no push is sent [C-SDK].
- Validate 406: a full table (8 apps) and an already-paired app cannot be
  told apart [C-SDK]: `HemOperationFailedError` whose message names both.
- The identity proof: MAC = HMAC-SHA256 over the nonce keyed with the
  ECDH secret between the device identity key and `epk` [YAML]; the
  library returns the material and documents the check; a unit test
  verifies a fake device's reply with Web Crypto to show the documented
  check is right. The `(M3B)` box does it against the device.
- Pairing-removal is a key delete of the returned `kid` (REQ-KEY-007):
  state it in the TSDoc.

**Definition of done**
- [ ] Three calls: body, scope, result fields; 32-byte checks; 406
      message on validate; mobile-mode refusal with zero `fetch` calls.
- [ ] Each operation has unit tests asserting method, path, headers, body
      and response mapping (Node 24 and the browser run), and TSDoc stating
      scope and milestone (`Introduced in M3.`).
- [ ] `implements:` and `verifies:` tags exist for the REQs above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      files (revision bumped).
- [ ] `npm run surface:update` adds entries only; `npm run check` passes.
