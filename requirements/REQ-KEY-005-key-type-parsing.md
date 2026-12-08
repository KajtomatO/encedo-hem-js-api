---
id: REQ-KEY-005
title: Key type presented as flags and algorithm
status: verified
priority: must
revision: 9
source: user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 11229-11243 type table, 11264-11280 type string, 11417-11420 type names); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Key type presented as flags and algorithm

The library SHALL present a key's `type` string as a set of attribute flags
plus an algorithm name.

**Rationale:** List, search, get and the create / derive replies return the
type as comma-joined flags followed by the type name, such as
`ATT,PKEY,ECDH,ExDSA,SECP256R1` [OAS] 11264-11280. Callers need to ask "can
this key sign" without parsing strings. Firmware 1.3.1 [OAS]:
- the flags, in this order: `ATT`, `PKEY`, `ECDH`, `ECDH_RAW` (always after
  `ECDH`), `ExDSA`, `CERT`, `PQC`, `HPKE` (an HPKE-only key); then one of
  the 24 type names of 11417-11420 or `GENERIC_DER` 11267-11278;
- an unknown subtype leaves the name empty (e.g. `PKEY,`) 11278-11279;
- get now uses the same flag form as the list 11218-11226; a bare name
  still occurs for a key without flags (a derived symmetric key, an
  imported `SECP*` key without mode) 11229-11241, 5033-5034, 5164-5169.

The firmware 1.2.2 get literal `DER_PKEY` stays recognised for tolerance.
Introduced in M1; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The flags `ATT`, `PKEY`, `ECDH`, `ECDH_RAW`, `ExDSA`, `CERT`, `PQC` and
      `HPKE`, the 24 type names (incl. `SHA1`) and `GENERIC_DER` are
      recognised — unit-tested with every flag combination of the [OAS]
      11229-11243 table — STEP-M4A-100 (2026-11-29):
      `tests/unit/key-type.test.ts` (28 type strings of the table and the
      create flag list).
- [x] A bare algorithm name parses to that algorithm with no flags.
- [x] An unknown token does not raise an error; the original string stays
      available.
- [x] A type string with an empty name (`PKEY,`) parses to its flags and no
      algorithm — STEP-M4A-100 (2026-11-29): `tests/unit/key-type.test.ts`.
- [x] The exported flag list has the eight flags; the migration notes
      (REQ-API-016) list the two new ones — STEP-M4A-100 (2026-11-29):
      `KEY_FLAGS`; the migration item "Key vocabulary".
- [x] (M1B) the type strings of every key on the test device parse; any
      token not in the reference is recorded — firmware 1.2.2 record, kept
      as history. 2026-10-09: `ATT,AES128`, `ATT,AES256`,
      `ATT,PKEY,ECDH,CURVE25519`, `ATT,SHA2-256`, `CERT,GENERIC_DER`,
      `ECDH,CURVE25519`, `PKEY,GENERIC_DER` all parsed; no token outside
      the reference.
- [x] Live on the local virtual HEM: the type strings of every record the test
      run creates or finds, the TLS records included, parse with no unknown
      token — STEP-M4A-100 (2026-11-29), runs 20261129T084519Z and
      20261129T090529Z, both policy legs: `tests/integration/keys.test.ts`,
      `tests/integration/keys-secp-mode.test.ts`.
- [x] Live on the local virtual HEM: the type string of a pairing record
      (`EXTAID` description, OAS 11285-11295) parses with no unknown token —
      for STEP-M4A-200, the first step that creates a pairing record live (the
      fresh module has none). — STEP-M4A-200 (2026-11-29): `tests/disposable/40-ext-authenticator.test.ts`, run 20261129T160017Z, hem-playground f475f49, both policy legs: `ECDH,CURVE25519` in list and get, no unknown token.
- [x] (M4B) the same on the physical 1.3.1 device; any token not in the
      [OAS] is recorded. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/keys.test.ts`, `keys-secp-mode.test.ts`):
      `ATT,AES128`, `ATT,AES256`, `ATT,PKEY,ExDSA,ED25519`, `ATT,SHA2-256`,
      `CERT,GENERIC_DER`, `ECDH,CURVE25519`, `PKEY,GENERIC_DER` and the 24
      created types all parsed; no token outside the [OAS].
