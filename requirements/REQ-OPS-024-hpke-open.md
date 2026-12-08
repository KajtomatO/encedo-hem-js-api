---
id: REQ-OPS-024
title: HPKE open
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (every non-DIAG 1.3.1 operation bound); ref/api/hem-api-1.3.1.yaml (OAS 7488-7588, 7500-7513, 7553-7578, 12655-12701); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-OPS-023", "REQ-AUTH-005", "REQ-AUTH-029", "REQ-API-002", "REQ-API-009", "REQ-API-019", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour"]
---

# HPKE open

The library SHALL provide a call for `POST /api/crypto/hpke/open` that
opens an HPKE (RFC 9180) Base-mode, single-shot message with a stored
`HPKE`-mode private key (two for X-Wing) and returns the plaintext.

- **Keys** [OAS] 7500-7505: private keys with the `HPKE` mode flag; a
  private key without it is 403, a public-only key or a non-HPKE type 400;
  X-Wing is `kid` `MLKEM768` + `ext_kid` `CURVE25519`.
- **Inputs** [OAS] 12655-12690: `enc` (the KEM's Nenc), `ct` 17..2064 bytes,
  and `kdf`, `aead`, `info`, `aad` equal to the sealing values.
- **Reply:** the suite fields and the plaintext (`ct` − 16 bytes)
  [OAS] 12692-12701.

**Rationale:** The counterpart of REQ-OPS-023 for messages sealed by the
device or by any RFC 9180 implementation; new in 1.3.1. The token needs
`keymgmt:use:<kid>`, with `ext_kid` both scopes in one token (REQ-AUTH-029)
[OAS] 7507-7513. A 406 is an authentication failure: a changed `ct`,
`info`, `aad`, KDF, AEAD or key, an invalid or low-order DHKEM `enc`, or an
ML-KEM / X-Wing implicit rejection [OAS] 7569-7577. The device ignores
`pubkey` and `kem` here; the library refuses them so that seal parameters
are not reused by mistake ([C-SDK] does the same) — Claude's proposal, with
the reply check below, on the STEP-M4A-290 review list for the user. The
plaintext is secret material (REQ-API-009). Introduced in M4. Approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid, enc, ct}` plus `ext_kid`, `kdf`, `aead`, `info` and
      `aad` when given; the token is for `keymgmt:use:<kid>` or the
      two-value set; the result is `{ suite: { mode, suite, kem, kdf,
      aead }, plaintext }`. — STEP-M4A-190 (2026-11-29): `tests/unit/crypto-hpke.test.ts`, `tests/unit/conformance.test.ts`.
- [x] `pubkey` or `kem` given; an `enc` that is empty or longer than
      1568 bytes; a `ct` shorter than 17 or longer than 2064 bytes; an info
      or AAD that is empty or over its limit; `extKid` equal to `kid`; or an
      unknown KDF or AEAD name raises `HemValidationError` with zero `fetch`
      calls. — STEP-M4A-190 (2026-11-29): `tests/unit/crypto-hpke.test.ts`, `tests/unit/conformance.test.ts`.
- [x] A reply whose `mode` is not `base` or whose plaintext is not `ct` − 16
      bytes raises `HemProtocolError` that carries neither the plaintext nor
      its base64 text. — STEP-M4A-190 (2026-11-29): `tests/unit/crypto-hpke.test.ts`.
- [x] The TSDoc lists the authentication causes of a 406 and the two causes
      of a 403 (scope, missing `HPKE` flag). — STEP-M4A-190 (2026-11-29): `tests/unit/hpke-docs.node.test.ts` (the error messages name them too, `tests/unit/crypto-hpke.test.ts`).
- [x] Live on the local virtual HEM: the outputs of REQ-OPS-023 open to the
      original message; another AAD, another info or one changed `ct` byte
      raises `HemOperationFailedError`; a private key without the `HPKE`
      flag raises `HemForbiddenError`; an imported public key raises
      `HemBadRequestError`. — STEP-M4A-190 (2026-11-29): `tests/integration/hpke.test.ts`, run 20261129T151350Z, hem-playground f475f49, both policy legs.
- [x] (M4B) the round trips of REQ-OPS-023 open on the physical 1.3.1
      device. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/hpke.test.ts`): every round trip of REQ-OPS-023
      opened with the default suite; a local seal (0020-0003-0002) opened on
      the device; another aad, info, aead or one changed `ct` byte 406.
