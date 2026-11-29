---
id: STEP-M4A-120
title: "Key derive redesign: HKDF-SHA512, optional peer for an HMAC parent, hkdf_salt, SHA1 and SECP targets, 409 duplicate"
milestone: M4A
implements: ["REQ-KEY-009", "REQ-KEY-014", "REQ-TEST-011"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-100"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `keys.derive()` implements the 1.3.1 derivation: ECDH with a peer, or an HMAC SHA2 parent with no peer; HKDF-SHA512 with an optional salt and the documented info string, reproducible off the device; 18 target types incl. `SHA1` and `SECP*`; duplicates report 409.

**Notes:**
- `POST /api/keymgmt/derive` [OAS] 5132-5290, request 11576-11640:
  IKM = ECDH(kid, `ext_kid` or `pubkey`) or, with neither, the secret of an
  HMAC SHA2-256/384/512 parent; both peers → 400 [OAS] 5142-5153; KDF
  HKDF-SHA512, salt `hkdf_salt` (1..128 B, 11629-11636), info
  `encedo-derive:v1:<target type lowercase>` [OAS] 5155-5162; `SECP*`
  targets by scalar reduction [OAS] 5158, 5164-5167; six modes; descr ≤ 128
  B with `EXTAID` refused; duplicate 409 [OAS] 5170-5171; ML-KEM/ML-DSA or
  unknown targets 400; IKM failures 406. 1.2.x-derived keys are not
  reproducible [OAS] 5155-5162. Scope stays `keymgmt:gen` (both
  `keymgmt:gen` and `keymgmt:derive` grant, [OAS] 282, 285).
- `src/api/keymgmt.ts` (`DeriveKeyParams.peer?`, `hkdfSalt?`, TSDoc with the
  formula), `src/api/peer.ts` (an optional-peer variant; ECDH keeps the
  strict one), `src/api/key-type.ts` (`DERIVABLE_KEY_TYPES + SHA1`). The
  echo guard (reply kid = source kid → `HemProtocolError`) is kept as
  defence; quirks 4, 12, 21 become history.
- The former `(M2B)` box of REQ-KEY-009 (no `SECP*` derive, quirk 21) is
  a virtual-HEM criterion now: a `SECP256R1` target derives.
- REQ-TEST-011: the 1.2.2 derive record is removed from the live tests.
- Unit: HKDF-SHA512 with Web Crypto reproduces the derived secret for
  HMAC targets (with and without salt, HMAC and X25519 parents).
  Live (integration): derive an `SHA2-256` key and compare a device HMAC
  with a local HMAC under the locally derived key; `SECP256R1` target;
  second identical derive 409; HPKE-only parent 406.
- `(M4B)`: the `SECP256R1` no-mode derive and the byte-exact case on the
  physical unit (REQ-KEY-009). Size M.

**Definition of done**
- [ ] Optional peer, salt, `SHA1`, `SECP*` targets and 409; derivation reproducible in a unit test; the former SECP box settled on the virtual HEM.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
