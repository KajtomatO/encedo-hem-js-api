---
id: REQ-OPS-011
title: ML-KEM encapsulation
status: verified
priority: must
revision: 6
source: start_point §4; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 439, 7006-7091, 7021-7025, 7069-7080, 12430-12468); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-002", "REQ-API-009", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# ML-KEM encapsulation

The library SHALL provide a call for `POST /api/crypto/pqc/mlkem/encaps`
that returns a shared secret and its ciphertext for a stored ML-KEM key.

**Rationale:** The ciphertext is 768, 1088 or 1568 bytes for ML-KEM-512,
-768 and -1024; the shared secret is 32 bytes [OAS] 12439-12468. Firmware
1.3.1 accepts any ML-KEM key with a public part: a key pair, an imported
public key and a key of mode `HPKE` [OAS] 439, 7021-7025. Another key type
is 400, an unknown key 404, and 406 is left for a failure of the
encapsulation itself [OAS] 7069-7080 (1.2.2 answered 406 for all three).
The reply is checked before it is returned — a parameter-set name outside
the three, a secret that is not 32 bytes or a ciphertext of the wrong size
for the name is a protocol error, reported without the secret
(REQ-API-009) — Claude's proposal, on the STEP-M4A-290 review list for the user.
Introduced in M2; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid}`; the scope used is `keymgmt:use:<kid>`; the result
      contains the parameter-set name, the shared secret and the ciphertext
      as bytes — `crypto.mlkemEncaps` → `{ alg, sharedSecret, ciphertext }`,
      STEP-M2A-050 (2026-10-27).
- [x] A 400 (not an ML-KEM key with a public part) raises
      `HemBadRequestError`, a 404 the not-found class and a 406
      `HemOperationFailedError` (rewritten 2026-11-29 from the 1.2.2 rule
      "406 for a missing or wrong key") — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts` (also 409 `HemDeviceStateError`).
- [x] A reply whose `alg` is not `MLKEM512`, `MLKEM768` or `MLKEM1024`,
      whose secret is not 32 bytes or whose ciphertext length does not match
      `alg` raises `HemProtocolError` that carries neither the secret nor
      its base64 text — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts` (message, properties, JSON form, stack, no body or cause).
- [x] The TSDoc states that imported public keys and `HPKE`-mode keys are
      accepted — STEP-M4A-180 (2026-11-29): `tests/unit/pqc-docs.node.test.ts`.
- [x] (M2B) encapsulation runs on the test device for an `MLKEM768` key; the
      lengths are recorded — firmware 1.2.2 record, kept as history. Live
      2026-10-27 (STEP-M2B-050): `alg` `MLKEM768`, secret 32 bytes,
      ciphertext 1088 bytes; key generation took 2.5 s.
- [x] Live on the local virtual HEM: encapsulation for created `MLKEM512`,
      `MLKEM768` and `MLKEM1024` keys gives 768, 1088 and 1568-byte
      ciphertexts with 32-byte secrets; an `MLDSA44` key raises
      `HemBadRequestError`; an unknown KID the not-found class — STEP-M4A-180 (2026-11-29): `tests/integration/pqc.test.ts`, run 20261129T142602Z, both policy legs, hem-playground f475f49f (768 / 1088 / 1568 B, 32-B secrets; MLDSA44 400; unknown 404).
- [x] (M4B) encapsulation for an `MLKEM768` key on the physical 1.3.1
      device; the lengths and the key generation time are recorded. —
      STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/pqc.test.ts`): `MLKEM768` 1088-byte ciphertext,
      32-byte secret; key generation 1038 ms (`MLDSA65` 177 ms); `MLKEM512`
      768 and `MLKEM1024` 1568 bytes.
