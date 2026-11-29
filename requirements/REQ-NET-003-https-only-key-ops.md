---
id: REQ-NET-003
title: Key-management, crypto and key-attestation calls refused over plain HTTP
status: needs-reverify
priority: must
revision: 7
source: start_point G8; start_point G16; user decision 2026-11-29 (standing approval; every non-DIAG 1.3.1 operation bound); ref/api/hem-api-1.3.1.yaml (OAS 289-296 TLS required, 354 status 418); https://github.com/encedo/hem-playground (plain HTTP on the local virtual HEM answers 418 for key management and crypto)
depends_on: ["REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#7-transport", "ARCHITECTURE.md#6-protocol-bindings"]
---

# Key-management, crypto and key-attestation calls refused over plain HTTP

The client SHALL refuse to send a key-management operation, a cryptographic
operation, or a key attestation (`POST /api/system/config/attestation` with
a `kid`) when the device URL does not use `https:`.

**Rationale:** These calls carry key material, data to be protected, or a
proof bound to a stored key. Firmware 1.3.1 answers 418 over plain HTTP for
every `/api/keymgmt/*` and every `/api/crypto/*` endpoint and for
`POST /api/system/config/attestation` whenever `kid` is sent, with or
without `pop_args`; every other endpoint also works over HTTP [OAS]
289-296, 354. Refusing on the client side keeps the data off the wire and
gives one error. On firmware 1.2.2 key delete and HMAC answered 409 instead
of 418 (the old quirk 1); 1.3.1 is consistent, so the client check now only
mirrors the device. The set is no longer a property of the operation alone:
the attestation POST is refused only when the call carries a `kid` (the
device attestation without `kid` stays allowed), so the check is decided
per call. The 1.3.1 crypto additions (random, KDF, OTP, X-Wing, HPKE) are
`/api/crypto/*` routes and fall under the rule, and so does the key list
with public keys (`/api/keymgmt/list/…/pubkey`). Revised in M4 for firmware
1.3.1 — re-approved: user decision 2026-11-29 (standing approval).
Introduced in M1.

**Acceptance criteria:**
- [x] Every key-management and crypto operation of the 1.3.1 surface
      (the 1.3.1 additions included) called on an `http:` client raises
      `HemTlsRequiredError` with zero `fetch` calls — the test enumerates
      the operations from the binding table, so a new binding cannot miss
      it. — STEP-M4A-260 (2026-11-30): `tests/unit/conformance.test.ts`
      ("plain HTTP"): every description of `ALL_OPERATIONS` (random, KDF,
      OTP, X-Wing, HPKE and the key list with public keys included) on an
      `http:` client — the TLS-only ones raise `HemTlsRequiredError` with
      zero requests, the rest are sent; the flag test pins the set to the
      `keymgmt` and `crypto` groups plus the key attestation.
- [x] A key attestation (with `kid`, with and without a proof of
      possession) on an `http:` client raises `HemTlsRequiredError` with
      zero `fetch` calls; the device attestation without `kid` and the
      attestation GET are sent. — STEP-M4A-230 (2026-11-29):
      `tests/unit/system-attestation-token.test.ts` (without a proof, with a
      signature and an ECDH proof, with metadata; the login included),
      `tests/unit/conformance.test.ts` ("plain HTTP": the `kid` description
      is the one TLS-only system description; the device form, the GET and
      the nonce GET are sent over `http:`).
- [x] System and auth operations on an `http:` client are sent.
- [x] A 418 from the device also raises `HemTlsRequiredError`.
- [ ] Live on the local virtual HEM over `http://` (its plain-HTTP door):
      `system.status()` answers, and a key-management call raises
      `HemTlsRequiredError` without a request being sent.
