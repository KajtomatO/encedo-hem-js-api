---
id: STEP-M3A-040
title: Provisioning: init challenge and provision
milestone: M3A
implements: ["REQ-AUTH-021", "REQ-AUTH-022"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#5-auth--session", "ARCHITECTURE.md#51-passphrase-login"]
depends_on: []
evidence:
  commits: ["eb814c0"]
  tests: ["verifies: REQ-AUTH-021 (tests/unit/provisioning.test.ts, tests/unit/conformance.test.ts)", "verifies: REQ-AUTH-022 (tests/unit/provisioning.test.ts, tests/unit/conformance.test.ts)"]
  notes: "npm run check on 2026-11-03: 115 files, 2615 tests passed in Node v24.21.0 and headless Chromium (2539 before). Surface snapshot: 33 additions, nothing changed (AuthApi.initChallenge/provision; InitChallenge, ProvisionParams, ProvisionConfig, ProvisionStorageConfig, ProvisionResult and their fields). JWT layout confirmed at step start from the C client's init code and its device-verified M10 gate (2026-10-10) and from Encedo Manager: the full login-proof header (the firmware refuses one without alg), claims jti, aud, exp (the challenge's), iat, iss (master public key), cfg, HMAC keyed with X25519(master private key, spk); buildInitProof in src/auth/ejwt.ts shares the signer with the login proof, and the unit test recomputes the tag. REQ-AUTH-022 rationale updated (revision 2, meaning unchanged) with the verified layout and a recorded source conflict: Manager and the C client derive the master key from a BIP39 mnemonic seed, this requirement from a master passphrase (PBKDF2); implemented as approved, the conflict is for the user. Deviation from the step note: the user passphrase is not adopted as the session credential after provisioning (the session's token source is fixed at construction); the TSDoc says to construct the client with the user passphrase to go on. The token is cached under system:config with the reference's 8-hour lifetime as the fallback expiry. The mass-storage settings are one optional nested object given together. The (M3B) boxes stay open."
reopened: []
cancelled: null
---

**Goal:** `client.auth.initChallenge()` reads the provisioning challenge of a factory-fresh device and `client.auth.provision()` takes such a device to a working state in one dedicated call, caching the returned token.

**Notes:**
- Challenge: `GET /api/auth/init`, no token; result `exp`, `spk`, `jti`,
  `genuine`, `eid` in the same representation as the login challenge; 406
  (already initialised) → `HemOperationFailedError`; 403 (clock not set)
  → `HemForbiddenError` whose message says a check-in is needed. No
  automatic check-in here: the 403 is the caller's cue [C-SDK].
- Provision: `POST /api/auth/init` with `{ init: <JWT> }`, no token, not
  TLS-only (a fresh device may have no TLS). Input: user passphrase, master
  passphrase, configuration. Both keys are derived with the login
  derivation (salt = the challenge `eid` as received; REQ-AUTH-003); their
  public keys go into `cfg.userkey` and `cfg.masterkey`. Required `cfg`:
  `user`, `masterkey`, `userkey`, `hostname`, `origin`, `trusted_ts`,
  `trusted_backend`, `allow_keysearch`, `email`; mass-storage hardware
  also `ip` (CIDR), `storage_mode`, `storage_disk0size`, `dnsd` — given
  together or not at all; optional `ctx`, `gen_csr` [YAML]. A missing
  required field raises `HemValidationError` before any request.
- JWT layout as the C client sends it, accepted by a device at its M10
  gate on 2026-10-10 [C-SDK]: signed like the login proof but with the
  **master** key (HMAC key = X25519(master private key, `spk`)); claims
  `jti` (challenge), `aud` (`spk`), `exp` (the challenge's `exp`), `iat`,
  `iss` (master public key, standard base64), `cfg`. Confirm the header
  and claim order against the C client's init code at step start and
  record them in the TSDoc; the `(M3B)` box of REQ-AUTH-022 confirms them
  on a device. Update REQ-AUTH-022's rationale (revision bump, meaning
  unchanged): a §8 source has since verified the layout.
- Result `{ instanceid, token, rebootRequired?, csr?, genuine? }`; the
  token is cached under `system:config` through a new `Session` seeding
  method, never returned to the caller (D12). 406 → `HemOperationFailedError`;
  401 (JWT rejected, nonce replay) is not retried; the call is never
  repeated automatically. Both operations are `sensitive`.
- The master passphrase is used once for the derivation and not retained;
  the user passphrase becomes the session credential only if the client
  was constructed without one (else nothing changes).

**Definition of done**
- [x] Challenge: fields, no `Authorization` header, 406 and 403 mappings
      with the check-in hint.
- [x] Provision: validation before sending; both derivations; JWT with the
      recorded claim set and the master-key signature, verified in a unit
      test by recomputing the tag; result fields; token cached under
      `system:config`; 406 raises; no automatic repetition.
- [x] Each operation has unit tests asserting method, path, headers, body
      and response mapping (Node 24 and the browser run), and TSDoc stating
      scope and milestone (`Introduced in M3.`).
- [x] `implements:` and `verifies:` tags exist for the REQs above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      files (revision bumped); REQ-AUTH-022's rationale updated.
- [x] `npm run surface:update` adds entries only; `npm run check` passes.
