---
id: STEP-M4A-230
title: "Attestation with a caller nonce and the signed attestation token (POST, proof of possession)"
milestone: M4A
implements: ["REQ-API-004", "REQ-API-019", "REQ-AUTH-030", "REQ-SYS-017", "REQ-SYS-036", "REQ-SYS-037", "REQ-NET-003"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#7-transport"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-220"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** A caller can bind attestation to its own nonce and obtain a signed attestation token, optionally with a key proof of possession; with a `kid` the call is HTTPS-only and needs the key's scope, without one any valid token serves.

**Notes:**
- `GET /api/system/config/attestation/{nonce}` [OAS] 2891-2967 (nonce
  parameter 8993-9006); `POST /api/system/config/attestation`
  [OAS] 2690-2890 (schemas 10745-11131: JWS token, the `auth` login-context
  block, PoP with `kid` → HTTPS only and `keymgmt:use:<kid>`,
  [OAS] 289-296; without `kid` any valid token, 252-257).
- `src/api/system.ts` (or `src/api/attestation.ts`):
  `attestation({ nonce })`, `attestationToken({ kid? , … })` returning the
  decoded JWS parts and the raw token (REQ-API-004 bytes); the
  per-invocation `tlsOnly` of STEP-M4A-070 makes the `kid` form refuse an
  `http:` client before sending (REQ-NET-003); optional local verify
  helpers with Web Crypto against the returned `crt`.
- The optional binary `pop_args` fields (`verifier_eph_pub`, `ciphertext`,
  `enc`, [OAS] 10783-10817) follow REQ-API-019: an empty value is refused
  before sending (unit test, zero `fetch` calls) and the TSDoc says "omit
  for none; an empty value is refused". This keeps REQ-API-019 boxes 1 and
  3, ticked by STEP-M4A-190 for the operations bound so far, true.
- Unit: paths, nonce encoding, JWS decoding, the TLS rule per invocation,
  scope postures. Live (integration): a nonce-bound token verifies with
  the public key of the returned `crt` (the playground's generated
  attestation pair); a device-only token and one with a key proof.
- `(M4B)`: REQ-SYS-036, 037 on the physical unit (`device.assurance`, the
  header key). Size L.

**Definition of done**
- [ ] Nonce attestation and the attestation token bound; `kid` form TLS-only per invocation.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
