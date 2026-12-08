---
id: REQ-OPS-006
title: ECDSA and EdDSA signature
status: verified
priority: must
revision: 6
source: start_point §4; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 436, 439, 5735-5862, 5816-5838, 11888-11953); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-002", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# ECDSA and EdDSA signature

The library SHALL provide a call for `POST /api/crypto/exdsa/sign` that
signs a message with a stored private key and returns the signature in the
device's raw encoding.

- **Algorithms** [OAS] 11911-11927: `SHA256WithECDSA`, `SHA384WithECDSA`,
  `SHA512WithECDSA` and the prehashed `ECDSA` for `SECP*` keys; `Ed25519`,
  `Ed25519ph`, `Ed25519ctx` for `ED25519`; `Ed448`, `Ed448ph` for `ED448`.
- **Message:** the device hashes it, except with `ECDSA`, where it is the
  caller's digest of 20..64 bytes [OAS] 11902-11910.
- **Context:** 1..255 bytes, used by `Ed25519ctx` (required there),
  `Ed25519ph`, `Ed448` and `Ed448ph` [OAS] 11928-11935.
- **Deterministic ECDSA:** `det: true` asks for an RFC 6979 nonce; with
  `ECDSA` the digest is then exactly 32, 48 or 64 bytes
  [OAS] 11902-11910, 11936-11941.
- **Signature:** ECDSA raw `r || s`, each half zero-padded to the curve
  size — 64 bytes (P-256, secp256k1), 96 (P-384), 132 (P-521); Ed25519
  64 bytes, Ed448 114 bytes [OAS] 436, 11943-11953.

**Rationale:** Firmware 1.3.1 returns ECDSA signatures as IEEE P1363
`r || s`, not DER as 1.2.2 did (device record 2026-10-27) [OAS] 436; Web
Crypto takes that form directly. The prehashed and deterministic variants
are new in 1.3.1 [OAS] 439. Statuses: 400 for field errors and, after the
key lookup, a key without the `ExDSA` flag or an algorithm that does not fit
the curve [OAS] 5816-5823; 404 for an unknown key [OAS] 5832-5835; 406 only
for a library failure [OAS] 5836-5838. The key-independent rules are checked
before sending — the `ECDSA` digest length, `Ed25519ctx` without a context,
`det` with an EdDSA algorithm (which the device ignores [OAS] 11936-11941,
refused here as a value the call cannot use, as a context with `Ed25519`
has been since 0.2.1); `det` is sent only when the caller sets it. These are
Claude's proposals, on the STEP-M4A-290 review list for the user. The DER-to-raw change
and the grown algorithm list are migration items (REQ-API-016). Introduced
in M2; revised in M4 for firmware 1.3.1 — re-approved: user decision
2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid, msg, alg}` plus `ctx` when given; the scope used is
      `keymgmt:use:<kid>`; the result is the signature as bytes —
      `crypto.sign`, STEP-M2A-020 (2026-10-27).
- [x] `SIGNATURE_ALGORITHMS` lists the nine algorithms above; `det: true` is
      in the body when the caller sets `det` and absent otherwise. —
      STEP-M4A-140 (2026-11-29): `tests/unit/crypto-sign-verify.test.ts`
      (`det: false` and `undefined` send no `det`).
- [x] An algorithm outside the list; an empty context or one longer than
      255 bytes; a context with an algorithm that takes none (`Ed25519`,
      `ECDSA`, `*WithECDSA`); `Ed25519ctx` without a context; `det` with an
      EdDSA algorithm; or an `ECDSA` digest that is not 20..64 bytes (with
      `det`: not 32, 48 or 64 bytes) raises `HemValidationError` with zero
      `fetch` calls (rewritten 2026-11-29 from the 0.2.1 list). —
      STEP-M4A-140 (2026-11-29): `tests/unit/crypto-sign-verify.test.ts`,
      `tests/unit/conformance.test.ts` (empty context).
- [x] A 400 raises `HemBadRequestError`, a 404 the not-found class and a 406
      `HemOperationFailedError` (unit test with a substituted `fetch`). —
      STEP-M4A-140 (2026-11-29), also 409 `HemDeviceStateError`.
- [x] The TSDoc states the raw encoding and length per key family, that
      `ECDSA` takes the digest, and that a `SECP*` key needs the `ExDSA`
      mode to sign (400 otherwise) — rewritten 2026-11-29 from the DER
      wording. — STEP-M4A-140 (2026-11-29): `CryptoApi.sign`,
      `SignParams`.
- [x] (M2B) signatures made on the test device with a P-256 key and an
      Ed25519 key verify locally with Web Crypto; the ECDSA encoding is
      recorded — firmware 1.2.2 record, kept as history. Live 2026-10-27
      (STEP-M2B-020): the P-256 signature is DER (70 bytes, `0x30` SEQUENCE
      of two INTEGERs), converted to r‖s for Web Crypto, which verified it
      against the decompressed 33-byte public key from `keys.get`; the
      Ed25519 signature is raw 64 bytes and verified against the 32-byte
      public key. `Ed25519ctx` with a context signed (64 bytes). A
      `SECP256R1` key created without the `ExDSA` mode cannot sign: 406
      (quirk 11 confirmed).
- [x] Live on the local virtual HEM: P-256, P-384 and P-521 signatures (with
      `SHA*WithECDSA` and with `ECDSA` over a locally made digest) are 64,
      96 and 132 bytes and verify with Web Crypto without conversion; a
      secp256k1 signature is 64 bytes; an Ed25519 signature is 64 bytes and
      verifies with Web Crypto; an Ed448 signature is 114 bytes; two
      `det: true` signatures of one message are byte-equal and two without
      `det` differ; a `SECP256R1` key without the `ExDSA` mode raises
      `HemBadRequestError`. — STEP-M4A-140 (2026-11-29):
      `tests/integration/signatures.test.ts` (run 20261129T110808Z, hem-playground f475f49, both policy legs): P-256 / P-384 / P-521
      64 / 96 / 132 bytes, hashed and prehashed, all verified by Web Crypto
      and the device; secp256k1 64, Ed25519 64 (Web Crypto true), Ed448 and
      Ed448ph 114; `det: true` twice byte-equal (also prehashed), without
      `det` different; the `ECDH`-mode `SECP256R1` key 400
      `HemBadRequestError`.
- [x] (M4B) on the physical 1.3.1 device a P-256 and an Ed25519 signature
      verify with Web Crypto without conversion, and two `det: true`
      signatures are byte-equal. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/signatures.test.ts`): a P-256 raw `r || s` of 64
      bytes and an Ed25519 signature of 64 bytes verify with Web Crypto
      without conversion (P-384 and P-521 too); two `det: true` signatures are
      byte-equal, two without `det` differ.
