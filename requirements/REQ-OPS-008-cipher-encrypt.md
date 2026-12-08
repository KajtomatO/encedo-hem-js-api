---
id: REQ-OPS-008
title: AES and ChaCha20-Poly1305 encryption
status: verified
priority: must
revision: 6
source: start_point §4; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 440, 497-499, 5988-6142, 6000-6004, 6088-6121, 11694-11709, 12023-12082); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-002", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# AES and ChaCha20-Poly1305 encryption

The library SHALL provide a call for `POST /api/crypto/cipher/encrypt` that
encrypts a message with a stored AES key in CBC, GCM or ChaCha20-Poly1305
mode.

- **Algorithms** [OAS] 11694-11709: `AES128-CBC`, `AES192-CBC`,
  `AES256-CBC`, `AES128-GCM`, `AES192-GCM`, `AES256-GCM`,
  `CHACHA20-POLY1305`. The ECB algorithms are compiled out (400).
- **IV:** always made by the device and returned: 16 bytes for CBC,
  12 bytes for GCM and ChaCha20-Poly1305; GCM and ChaCha20-Poly1305 also
  return a 16-byte tag [OAS] 5993-5999, 12062-12082.
- **AAD:** 1..256 bytes, used by GCM and ChaCha20-Poly1305
  [OAS] 12045-12052. CBC input is padded by the device.

**Rationale:** The IV cannot be supplied by the caller [OAS] 5995-5998, so
the result has to carry everything decryption will need. Firmware 1.3.1
removes ECB, adds ChaCha20-Poly1305, shortens the GCM IV to 12 bytes and
raises the AAD limit to 256 bytes [OAS] 440, 11704-11709. With a stored key
the key size must equal the size in `alg`, and ChaCha20-Poly1305 needs an
`AES256` key; otherwise 400 after the key lookup [OAS] 497-499, 6000-6004
(on 1.2.2 a larger key served a smaller `alg`, and a smaller one gave 406).
An unknown key is 404 [OAS] 6105-6108; 406 is a library, derivation or peer
failure [OAS] 6109-6115. Kept from 0.2.1 as a library decision: AAD with CBC
is refused, though the device validates and ignores it [OAS] 12045-12052.
The reply is checked: an IV of the wrong length for the algorithm, or a
missing or wrong-length tag for GCM and ChaCha20-Poly1305, is a protocol
error ([C-SDK] does the same) — Claude's proposal, on the
STEP-M4A-290 review list for the user. The removed ECB names change the exported
algorithm list (migration item, REQ-API-016). The agreed-key modes are
REQ-OPS-015. Introduced in M2; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid, msg, alg}` plus `aad` for GCM and
      ChaCha20-Poly1305 when given; the scope used is `keymgmt:use:<kid>`
      (rewritten 2026-11-29: AAD was GCM-only). — STEP-M4A-150 (2026-11-29):
      `tests/unit/crypto-cipher.test.ts`.
- [x] `CIPHER_ALGORITHMS` is exactly the seven names above; an `AES*-ECB`
      name or another unknown algorithm, an empty AAD or one longer than
      256 bytes, or AAD with CBC raises `HemValidationError` with zero
      `fetch` calls (rewritten 2026-11-29 from the 0.2.1 list with ECB). —
      STEP-M4A-150 (2026-11-29): `tests/unit/crypto-cipher.test.ts`,
      `tests/unit/conformance.test.ts`.
- [x] The result contains the ciphertext, the IV and, for GCM and
      ChaCha20-Poly1305, the tag, all as bytes; a reply whose IV is not
      16 bytes (CBC) or 12 bytes (GCM, ChaCha20-Poly1305), or whose tag is
      missing or not 16 bytes where the mode has one, raises
      `HemProtocolError` (rewritten 2026-11-29 from the 1.2.2 shape). —
      STEP-M4A-150 (2026-11-29): `tests/unit/crypto-cipher.test.ts`.
- [x] A 400 raises `HemBadRequestError`, a 404 the not-found class and a 406
      `HemOperationFailedError`; the TSDoc states the key-size rule (an
      `AES256` key for ChaCha20-Poly1305) and that CBC is not authenticated.
      — STEP-M4A-150 (2026-11-29): `tests/unit/crypto-cipher.test.ts`,
      `tests/unit/cipher-docs.node.test.ts`.
- [x] (M2B) each of the three modes is run on the test device with an
      `AES256` key; the IV and tag lengths are recorded — firmware 1.2.2
      record, kept as history. Live 2026-10-27 (STEP-M2B-030): ECB 32 → 32
      bytes, no IV; CBC 47 → 48 bytes (PKCS#7 padding by the device),
      16-byte IV; GCM 47 → 47 bytes, 16-byte IV and 16-byte tag; two GCM
      encryptions of one message got different IVs. An `AES256-*` algorithm
      on an `AES128` key → 406.
- [x] Live on the local virtual HEM with an `AES256` key: CBC 47 → 48 bytes
      with a 16-byte IV; GCM 47 → 47 bytes with a 12-byte IV and a 16-byte
      tag; ChaCha20-Poly1305 47 → 47 bytes with a 12-byte nonce and a
      16-byte tag; two GCM encryptions of one message get different IVs;
      `AES128-GCM` on the `AES256` key raises `HemBadRequestError`. —
      STEP-M4A-150 (2026-11-29), run 20261129T115101Z, both policy legs: all as stated; also `AES256-CBC` and
      ChaCha20-Poly1305 on an `AES128` key 400;
      `tests/integration/cipher.test.ts`.
- [x] (M4B) the same lengths on the physical 1.3.1 device. — STEP-M4B-010,
      integration run 2026-12-05 (`tests/integration/cipher.test.ts`),
      `AES256` key: CBC 47 → 48 bytes, 16-byte IV, no tag; GCM 47 → 47 bytes,
      12-byte IV, 16-byte tag; ChaCha20-Poly1305 47 → 47 bytes, 12-byte nonce,
      16-byte tag; two GCM encryptions got different IVs; `AES128-GCM` on the
      `AES256` key, `AES256-CBC` and ChaCha20-Poly1305 on an `AES128` key 400.
