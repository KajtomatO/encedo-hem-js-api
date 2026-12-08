---
id: REQ-SYS-037
title: Signed attestation token with optional key proof of possession
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (standing approval; every non-DIAG operation bound — attestation POST named); ref/api/hem-api-1.3.1.yaml (OAS 292-294 TLS required with `kid`, 398-400 new route, 2690-2890 operation, 2701-2716 builds and access, 2718-2725 check order, 2727-2732 key block, 2734-2774 PoP methods and canonical input, 2872-2885 500 `atecc_6`, 10745-10832 body, PoP arguments and reply, 10834-11131 JWT header and payload); https://github.com/KajtomatO/encedo-hem-c-api (its attestation token call, 2.0.0)
depends_on: ["REQ-SYS-017", "REQ-AUTH-030", "REQ-AUTH-005", "REQ-NET-003", "REQ-API-004", "REQ-API-018"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#7-transport"]
---

# Signed attestation token with optional key proof of possession

The library SHALL provide a call for `POST /api/system/config/attestation`
that returns the device-signed attestation token for a verifier's nonce and
audience, optionally describing one stored key with a proof of possession.

- **Parameters** [OAS] 10745-10819: `nonce` 32..64 bytes (sent as standard
  base64 with padding), `aud` 1..64 printable ASCII characters, optional
  `kid` (32 hex characters), `includeMetadata` and a proof of possession —
  signature (`{}`), ECDH (`verifier_eph_pub`, at most 70 bytes), KEM
  (`ciphertext` of 768, 1088 or 1568 bytes) or HPKE (`enc` of 32, 56, 65,
  97, 133, 768, 1088 or 1568 bytes). `includeMetadata` and the proof are
  accepted only with `kid`; at most one proof method. A violation raises
  `HemValidationError` before sending.
- **Access** [OAS] 292-294, 2707-2716: without `kid` as REQ-SYS-017 /
  REQ-AUTH-030 (none when not initialised, any valid token afterwards); with
  `kid` a token for exactly `keymgmt:use:<kid>` with the hex case as sent,
  and HTTPS — on an `http:` client the call is refused before any login
  (REQ-NET-003).
- **Result:** the compact JWS `attestation` verbatim, plus its decoded
  header and payload as objects [OAS] 10821-10832, 10834-11131. A value
  that is not three base64url segments, or whose header or payload is not a
  JSON object, raises `HemProtocolError`. The library does not verify the
  signature or the proof.

**Rationale:** The token describes the device (`hwv`, `fwv`, `blv`,
`assurance` `hard` on PPA / `soft` on EPA, `cc_mode`, `policy`), the login
context of the caller's token and, with `kid`, one key with an optional
proof bound to the verifier's `aud` and `nonce`; it is ES256 with a raw
`r || s` signature [OAS] 2694-2705, 10834-11131 (new since 1.2.2,
[OAS] 398-400). The proof methods and their canonical inputs are defined in [OAS] 2734-2774,
so a verifier can check them with the key's public key. The `kid` 403 is not
audit-logged on the device, and a master token gets 403 with `kid`
[OAS] 2709-2716. An unknown `kid` gives a token without a key block unless a
proof was requested (then 400) [OAS] 2727-2732. A 409 also means an
install, the post-init disk format, an FLS state, or an EPA without its
attestation key; a signing failure is 500 with the bare tag `atecc_6`
[OAS] 2718-2725, 2872-2885. Verification helpers are not part of 1.0.0 (the
[C-SDK] also returns the token unverified). Introduced in M4.

**Acceptance criteria:**
- [x] Unit (substituted `fetch`): the body carries `nonce` as padded standard
      base64, `aud`, and `kid` / `include_metadata` / `pop_args` only when
      given; each proof method maps to its field (`{}` for signature). —
      STEP-M4A-230 (2026-11-29): `tests/unit/system-attestation-token.test.ts`, `tests/unit/conformance.test.ts`.
- [x] Unit: every rule of the parameters list is checked before sending
      (`HemValidationError`, no request): nonce of 31 and 65 bytes, empty or
      65-character `aud`, a non-printable `aud` character, a proof without
      `kid`, two proof fields, a KEM ciphertext of 1000 bytes. —
      STEP-M4A-230 (2026-11-29): `tests/unit/system-attestation-token.test.ts` (also metadata without `kid`, the
      `enc` and ephemeral-key sizes, empty proof values, unknown members),
      `tests/unit/conformance.test.ts` (the boundary values).
- [x] Unit: with `kid` the scope requested is `keymgmt:use:<kid>` as given,
      and on an `http:` client the call raises before any request; without
      `kid` the any-token rule of REQ-AUTH-030 applies. — STEP-M4A-230
      (2026-11-29): `tests/unit/system-attestation-token.test.ts`, `tests/unit/conformance.test.ts`.
- [x] Unit: the JWS is returned verbatim with header and payload decoded; a
      two-segment value or a non-JSON payload raises `HemProtocolError`; a
      500 `atecc_6` raises `HemDeviceError` with the tag available. —
      STEP-M4A-230 (2026-11-29): `tests/unit/system-attestation-token.test.ts` (also the required claims, named,
      and the binary claims as bytes).
- [x] The TSDoc states the access rules, the proof methods per key type
      ([OAS] 2734-2748), the status meanings and that nothing is verified. —
      STEP-M4A-230 (2026-11-29): `tests/unit/attestation-docs.node.test.ts`.
- [x] Live on the local virtual HEM: a device-only token parses (`typ`
      `encedo-attest+jwt`, `aud` and `nonce` echoed); with the `kid` of a
      P-256 ExDSA key and a signature proof the payload has a key block and
      a proof that the test verifies over the canonical input of
      [OAS] 2762-2764; the ECDH, KEM and HPKE proofs each return a token with
      `pop` for a matching key. — STEP-M4A-230 (2026-11-29):
      `tests/integration/attestation-token.test.ts` (the ES256 signature
      verifies with the header `jwk`; the device policy is the leg's; the
      ECDH and KEM `mac` and the HPKE `export` recomputed by the test match),
      runs 20261129T194508Z and 20261129T202103Z (after the review fixes),
      hem-playground f475f49, both policy legs; `assurance` `hard` on the virtual HEM is D-29 of
      docs/FW-1.3.1-DIFFERENCES.md.
- [x] (M4B) on the physical unit a device-only token and a token with a key
      proof are returned; `device.assurance` and the header key are
      recorded. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/attestation-token.test.ts`): the device-only token's
      signature verifies; header `ES256`, `typ` `encedo-attest+jwt`, a P-256
      key whose `kid` is the SHA-1 of its JWK and equals the `genuine` key id;
      `device.assurance` `hard`, `device.policy` the unit's; with a P-256
      `ExDSA` key the signature proof verifies over the canonical input, and
      the ECDH, KEM and HPKE proofs match.
