---
id: REQ-OPS-023
title: HPKE seal
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (every non-DIAG 1.3.1 operation bound); ref/api/hem-api-1.3.1.yaml (OAS 252-257, 7333-7486, 7347-7397, 7450-7477, 12541-12653); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-AUTH-029", "REQ-AUTH-030", "REQ-API-002", "REQ-API-005", "REQ-API-019", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour"]
---

# HPKE seal

The library SHALL provide a call for `POST /api/crypto/hpke/seal` that
encrypts a message with HPKE (RFC 9180) in Base mode, single shot, to
exactly one recipient: a stored key (two for X-Wing) or an external public
key named with its KEM.

- **Suites** [OAS] 7347-7368, 12541-12557: KEMs `DHKEM-P256`, `DHKEM-P384`,
  `DHKEM-P521`, `DHKEM-X25519`, `DHKEM-X448`, `MLKEM512`, `MLKEM768`,
  `MLKEM1024`, `X-Wing`; KDFs `HKDF-SHA256`, `HKDF-SHA384`, `HKDF-SHA512`;
  AEADs `AES128-GCM`, `AES256-GCM`, `CHACHA20-POLY1305`; absent KDF / AEAD
  = the KEM's default.
- **Recipient** [OAS] 7376-7386: `kid` (with `ext_kid` for X-Wing) — an
  imported public key needs no flag, a key pair must carry the `HPKE` mode
  flag (403 otherwise); or `pubkey` + `kem`, the HPKE serialized public key
  of the KEM's size (NIST curves also compressed).
- **Inputs:** `msg` 1..2048 bytes, `info` 1..128 bytes (used as it is, no
  Encedo label), `aad` 1..256 bytes [OAS] 7370-7372, 12559-12622.
- **Reply:** `mode` `base`, `suite` (`kkkk-dddd-aaaa`), `kem`, `kdf`,
  `aead`, `enc` (the KEM's Nenc) and `ct` (message + 16-byte tag)
  [OAS] 12624-12653.

**Rationale:** HPKE output opens in any RFC 9180 implementation with the same
suite, which lets the device seal to outside recipients and receive from
them; new in 1.3.1. Tokens: a `kid` recipient needs `keymgmt:use:<kid>`,
with `ext_kid` both scopes in one token (REQ-AUTH-029); a `pubkey` recipient
needs any valid token (REQ-AUTH-030), and role `M` is refused
[OAS] 252-257, 7381-7386. Statuses: 400 for field errors and non-HPKE key
types, 403 for a missing scope, role `M` or a key pair without the `HPKE`
flag, 404 for an unknown key, 406 for an encapsulation or key-schedule
failure, 409 for a device state [OAS] 7450-7477. For a stored key pair of a
non-HPKE type (for example `ED25519`) the virtual HEM answers 403 where the
reference says 400 [C-SDK]; the difference log records it and the physical
device settles it. Library rules (Claude's proposal, on the STEP-M4A-290
review list for the user): exactly one recipient form; `extKid` only with
`kid` and different from it; `kem` required with `pubkey` and refused with
`kid`; KEM, KDF and AEAD names checked against the lists above
(REQ-API-005's convention; [C-SDK] passes unknown names through); the
`pubkey` length checked against the KEM; the reply checked for `mode`
`base`, the suite pattern, `enc` of the reported KEM's size and `ct` of the
message length + 16; the 403 message names both causes. Introduced in M4. Approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body carries `kid` (and `ext_kid`) or `pubkey` and `kem`, plus
      `kdf`, `aead`, `info` and `aad` when given, and `msg`; the token is
      for `keymgmt:use:<kid>`, the two-value set, or any valid token for a
      `pubkey` recipient; the result is `{ suite: { mode, suite, kem, kdf,
      aead }, enc, ciphertext }` with bytes for `enc` and `ciphertext`. — STEP-M4A-190 (2026-11-29): `tests/unit/crypto-hpke.test.ts`, `tests/unit/conformance.test.ts` (one description per recipient form).
- [x] Both or neither recipient forms; `extKid` without `kid` or equal to
      it; `kem` missing with `pubkey` or given with `kid`; an unknown KEM,
      KDF or AEAD name; a `pubkey` not of the KEM's size; a message, info or
      AAD that is empty or over its limit raises `HemValidationError` with
      zero `fetch` calls. — STEP-M4A-190 (2026-11-29): `tests/unit/crypto-hpke.test.ts`, `tests/unit/conformance.test.ts` (boundary vectors).
- [x] A reply whose `mode` is not `base`, whose `suite` does not match the
      pattern, whose `enc` is not the reported KEM's size or whose `ct` is
      not the message length + 16 raises `HemProtocolError`. — STEP-M4A-190 (2026-11-29): `tests/unit/crypto-hpke.test.ts` (also a suite whose ids differ from the names, or names that differ from the request).
- [x] A 403 raises `HemForbiddenError` whose message names a missing scope
      and a key pair without the `HPKE` flag as the two causes. — STEP-M4A-190 (2026-11-29): `tests/unit/crypto-hpke.test.ts`, `tests/unit/hpke-docs.node.test.ts` (a `pubkey` seal's 403 names role `M`).
- [x] Live on the local virtual HEM: a message sealed to a stored
      `HPKE`-mode key of each KEM (X-Wing with its two keys) opens through
      REQ-OPS-024; a message sealed to a locally generated X25519 key with
      the default suite (`0020-0001-0001`) opens with a test-only RFC 9180
      reference on Web Crypto; a stored `CURVE25519` key pair without the
      `HPKE` flag raises `HemForbiddenError`; a stored `ED25519` key pair
      gives 400 or 403, both accepted and recorded in
      `docs/FW-1.3.1-DIFFERENCES.md`. — STEP-M4A-190 (2026-11-29): `tests/integration/hpke.test.ts`, run 20261129T151350Z, hem-playground f475f49, both policy legs (the ED25519 key pair answered 403, D-20).
- [x] (M4B) a `DHKEM-X25519` and an `MLKEM768` round trip on the physical
      1.3.1 device, and the status for the `ED25519` key pair recorded. —
      STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/hpke.test.ts`): `DHKEM-X25519` (suite
      0020-0001-0001) and `MLKEM768` (0041-0001-0002) seals opened on the
      device, as did the other KEMs and X-Wing; a seal to an `ED25519` key
      pair 400 `HemBadRequestError`, the reference's status.
