---
id: REQ-OPS-009
title: AES and ChaCha20-Poly1305 decryption
status: verified
priority: must
revision: 6
source: start_point §4; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 440, 6144-6291, 6151-6156, 6236-6270, 12084-12149); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-OPS-008", "REQ-AUTH-005", "REQ-API-005", "REQ-API-002", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# AES and ChaCha20-Poly1305 decryption

The library SHALL provide a call for `POST /api/crypto/cipher/decrypt` that
decrypts a message with a stored AES key in CBC, GCM or ChaCha20-Poly1305
mode.

**Rationale:** The counterpart of encrypt; it takes back the IV, tag and
AAD that encrypt used. Firmware 1.3.1 [OAS] 12098-12131: the ciphertext is
1..2064 bytes (the cap is REQ-API-005's) and a multiple of 16 for CBC; the
IV is required — 16 bytes for CBC, 12 or 16 bytes for GCM (16 for
ciphertexts made before 1.3.x), 12 bytes for ChaCha20-Poly1305; the 16-byte
tag is required for GCM and ChaCha20-Poly1305; AAD is 1..256 bytes and must
equal the encryption's. 0.2.1 required a 16-byte IV for GCM and so could
not decrypt what 1.3.1 encrypt returns. 406 is an authentication failure or
bad CBC padding [OAS] 6257-6264; CBC is not authenticated — a changed block
that keeps a valid padding decrypts with 200 [OAS] 6151-6156; an unknown key
is 404 [OAS] 6254-6256. Kept from 0.2.1 as library decisions: an IV, tag or
AAD that the mode cannot use is refused (the device ignores a CBC tag but
validates it [OAS] 12116-12123). Material made by 1.2.2 in the agreed-key
modes does not decrypt on 1.3.1 (REQ-OPS-015). Introduced in M2; revised in
M4 for firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing
approval).

**Acceptance criteria:**
- [x] The body is `{kid, msg, alg}` plus `iv`, `tag` and `aad` as the mode
      requires; the scope used is `keymgmt:use:<kid>`; the result is the
      plaintext as bytes — `crypto.decrypt`, STEP-M2A-030 (2026-10-27).
- [x] An IV that is missing or of the wrong length for the mode (CBC 16,
      GCM 12 or 16, ChaCha20-Poly1305 12 bytes); a tag that is not 16 bytes
      or is missing for GCM or ChaCha20-Poly1305; a tag or AAD with CBC; an
      empty AAD or one longer than 256 bytes; a CBC ciphertext that is not a
      multiple of 16 bytes; or an algorithm outside REQ-OPS-008's list
      raises `HemValidationError` with zero `fetch` calls (rewritten
      2026-11-29 from the 0.2.1 rule "IV and tag exactly 16 bytes"). —
      STEP-M4A-150 (2026-11-29): `tests/unit/crypto-cipher.test.ts`,
      `tests/unit/conformance.test.ts`.
- [x] A 406 (decryption or authentication failure) raises
      `HemOperationFailedError`.
- [x] A 404 raises the not-found class; the TSDoc states that CBC is not
      authenticated and that agreed-key ciphertexts of firmware 1.2.2 do not
      decrypt on 1.3.1. — STEP-M4A-150 (2026-11-29): `tests/unit/crypto-cipher.test.ts`,
      `tests/unit/cipher-docs.node.test.ts`.
- [x] (M2B) the outputs of REQ-OPS-008 decrypt on the test device to the
      original message; a GCM message with an altered tag fails — firmware
      1.2.2 record, kept as history. Live 2026-10-27 (STEP-M2B-030): all
      three modes round-trip; an altered tag and a different AAD both → 406.
- [x] Live on the local virtual HEM: the CBC, GCM and ChaCha20-Poly1305
      outputs of REQ-OPS-008 decrypt to the original message; for GCM and
      ChaCha20-Poly1305 an altered tag and a different AAD raise
      `HemOperationFailedError`. — STEP-M4A-150 (2026-11-29), run 20261129T115101Z, both policy legs: all as stated (406);
      `tests/integration/cipher.test.ts`.
- [x] (M4B) the three round trips and the altered GCM tag on the physical
      1.3.1 device. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/cipher.test.ts`): CBC, GCM and ChaCha20-Poly1305
      round-trip; an altered tag and another AAD 406 `HemOperationFailedError`
      for GCM and ChaCha20-Poly1305.
