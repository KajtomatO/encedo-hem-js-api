---
id: REQ-OPS-007
title: Verify an ECDSA or EdDSA signature
status: verified
priority: must
revision: 7
source: start_point §4; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 436, 5864-5986, 5943-5967, 11955-12021); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-OPS-004", "REQ-OPS-006", "REQ-AUTH-005", "REQ-API-005", "REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Verify an ECDSA or EdDSA signature

The library SHALL provide a call for `POST /api/crypto/exdsa/verify` that
checks a signature over a message with a stored key.

**Rationale:** Verification on the device completes the signing operation
for callers that hold no verification code of their own. Firmware 1.3.1
verifies with a key pair or an imported public key that carries the `ExDSA`
flag [OAS] 11963-11969. The signature is at most 148 bytes; an ECDSA
signature is raw `r || s` of exactly twice the curve size — a DER signature
or any other length is 400 after the key lookup — while a wrong-length EdDSA
signature gives `verified: false` [OAS] 436, 11977-11985. Algorithm,
message and context follow the signing rules of REQ-OPS-006, without `det`
[OAS] 11986-12011. The result is the `verified` field (REQ-OPS-004)
[OAS] 5870-5874, 12013-12021. Statuses: 400 for field and key-type errors
[OAS] 5943-5951, 404 for an unknown key [OAS] 5960-5963, 409 for a device
state [OAS] 5964-5967; there is no 406. The ECDSA length depends on the
key's curve, which the library does not know, so that check is left to the
device. Introduced in M2; revised in M4 for firmware 1.3.1 — re-approved:
user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid, msg, sign, alg}` plus `ctx` when given; the scope
      used is `keymgmt:use:<kid>` — `crypto.verify`, STEP-M2A-020
      (2026-10-27).
- [x] The result follows REQ-OPS-004 (split off 2026-11-29 from the box
      above, whose 1.2.2 result rule no longer holds) — STEP-M4A-030 (2026-11-29).
- [x] An empty signature or one longer than 148 bytes raises
      `HemValidationError`, and so does every key-independent rule of
      REQ-OPS-006 for `alg`, `msg` and `ctx`; `det` is not a parameter of
      this call; all with zero `fetch` calls. — STEP-M4A-140 (2026-11-29):
      `tests/unit/crypto-sign-verify.test.ts` (`VerifyParams.det` is typed
      `undefined`; a given `det` is refused).
- [x] The TSDoc states that an ECDSA signature is raw `r || s` of exactly
      twice the curve size and that a DER signature is refused by the
      device (400, `HemBadRequestError`). — STEP-M4A-140 (2026-11-29):
      `CryptoApi.verify`, `VerifyParams.sign`.
- [x] (M2B) on the test device a signature from REQ-OPS-006 verifies as
      `true`, and one over a different message as `false` — firmware 1.2.2
      record, kept as history. Live 2026-10-27 (STEP-M2B-020), for both the
      P-256 and the Ed25519 key.
- [x] Live on the local virtual HEM: signatures from REQ-OPS-006 with a
      P-256 and an Ed25519 key verify as `true` and over another message as
      `false`; a DER-encoded P-256 signature raises `HemBadRequestError`; a
      P-256 signature made locally with Web Crypto verifies as `true`
      against the public key imported with mode `ExDSA`. — STEP-M4A-140 (2026-11-29):
      `tests/integration/signatures.test.ts` (run 20261129T110808Z, hem-playground f475f49, both policy legs): P-256 and Ed25519 own
      signatures true, other message false; the DER form (71-72 bytes) 400
      `HemBadRequestError`; a Web Crypto P-256 signature true on the
      imported `ExDSA` key, false over another message.
- [x] (M4B) the `true` / `false` cases on the physical 1.3.1 device. —
      STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/signatures.test.ts`): P-256, Ed25519 and Ed448
      signatures `true`, over another message `false`; Ed25519ctx with another
      context `false`; a DER P-256 signature 400 `HemBadRequestError`; a Web
      Crypto P-256 signature `true` on the key imported with mode `ExDSA`,
      `false` over another message.
