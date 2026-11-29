---
id: REQ-API-019
title: Empty optional binary inputs refused before sending
status: approved
priority: must
revision: 3
source: user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 11662-11679 hkdf_ctx / hkdf_salt, 12404 kdf info, 12612 HPKE info, 12617 HPKE aad, 12730 ML-DSA ctx, 11499-11503 and 11573-11574 key descriptions, 478-480 key update)
depends_on: ["REQ-API-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#6-protocol-bindings"]
---

# Empty optional binary inputs refused before sending

An optional binary parameter given as an empty byte array SHALL be refused
with `HemValidationError` before any request, except where the reference
gives the empty value a meaning of its own.

**Rationale:** Firmware 1.3.1 treats an empty optional binary field
inconsistently: the HKDF context and salt of the agreed-key modes, the KDF
info, the HPKE info and AAD and the ML-DSA context are 400 when present but
empty, and "absent" is the way to say "none" [OAS] 11662-11679, 12404,
12612, 12617, 12730; a key description given as an empty string means
absent in one operation and 400 in another [OAS] 11499-11503, 11573-11574.
An empty `Uint8Array` therefore either fails on the device or is silently
dropped, and neither is what the caller wrote. Refusing it locally makes
"omit the parameter" the one way to say "none". The exception is the key
update, where an empty description removes the stored one [OAS] 478-480
(its KEY requirement). Introduced in M4.

**Acceptance criteria:**
- [x] For every public operation with an optional binary parameter, a unit
      test passes an empty `Uint8Array` and gets `HemValidationError` naming
      the parameter, with zero `fetch` calls. — closed by STEP-M4A-190 (2026-11-29) with the HPKE `info` and `aad` of seal and open (`tests/unit/crypto-hpke.test.ts`, `tests/unit/conformance.test.ts`), the last ones open after STEP-M4A-180, plus the fixed-size `iv` of wrap and unwrap (`tests/unit/crypto.test.ts`) and the decrypt `tag` (`tests/unit/crypto-cipher.test.ts`). The attestation proof-of-possession fields (`pop_args`, OAS 10784-10819) — STEP-M4A-230 (2026-11-29): `AttestationPopArgs.verifierEphPub`, `ciphertext` and `enc` of `system.attestationToken`, each empty value refused naming `pop.<member>` with zero `fetch` calls (`tests/unit/system-attestation-token.test.ts`, `tests/unit/conformance.test.ts`).
- [ ] The key-update call is the stated exception: an empty description is
      sent as the removal its requirement defines.
- [x] The TSDoc of each such parameter says "omit for none; an empty value
      is refused". — closed by STEP-M4A-190 (2026-11-29): `HpkeContextParams.info` / `aad` (`tests/unit/hpke-docs.node.test.ts`) and `WrapParams.iv` (`tests/unit/cipher-docs.node.test.ts`); `DecryptParams.tag`, required for GCM and ChaCha20-Poly1305, says "an empty value is refused" only. The `pop_args` fields — STEP-M4A-230 (2026-11-29): `AttestationPopArgs.verifierEphPub`, `ciphertext`, `enc` (`tests/unit/attestation-docs.node.test.ts`).
