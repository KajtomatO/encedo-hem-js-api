---
id: REQ-KEY-001
title: Generate a key on the device
status: verified
priority: must
revision: 9
source: start_point §3; user decision 2026-10-27 (SECP default mode); user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 4730-4881 create, 4742-4761 flags per type, 4762-4765 ECDH_RAW, 4773-4785 check order and storage, 11417-11420 type names, 11475-11507 request); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-019", "REQ-KEY-014"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Generate a key on the device

The library SHALL provide a call for `POST /api/keymgmt/create` that
generates a key of a given type with a label and an optional description,
and returns its key id.

Key types [OAS] 11417-11420: `SECP256R1`, `SECP384R1`, `SECP521R1`,
`SECP256K1`, `CURVE25519`, `CURVE448`, `ED25519`, `ED448`, `MLKEM512`,
`MLKEM768`, `MLKEM1024`, `MLDSA44`, `MLDSA65`, `MLDSA87`, `SHA2-256`,
`SHA2-384`, `SHA2-512`, `SHA3-256`, `SHA3-384`, `SHA3-512`, `SHA1`,
`AES128`, `AES192`, `AES256`. The `SHA2-*` / `SHA3-*` types are HMAC keys;
`SHA1` is a 20-byte HOTP / TOTP seed usable only by the OTP operation
[OAS] 4757-4759. The optional `mode` is one of `ECDH`, `ExDSA`,
`ECDH,ExDSA`, `ECDH_RAW`, `ECDH_RAW,ExDSA`, `HPKE` [OAS] 11485-11497; `HPKE`
is accepted only for `SECP256R1`, `SECP384R1`, `SECP521R1`, `CURVE25519`,
`CURVE448` and the `MLKEM*` types [OAS] 4759, 4846-4847. For a `SECP*` type
the library sends `ECDH` when the caller gives no mode.

**Rationale:** The consumer creates its root keys on the device so that they
never exist outside it. On firmware 1.3.1 a `SECP*` key still gets exactly
the flags of its `mode` — "or none when `mode` is absent" [OAS] 4742-4746 —
and a key without a usage flag can neither sign nor run ECDH; the
firmware 1.2.2 device showed the same (2026-10-27, STEP-M2B-040). The
library therefore keeps supplying `ECDH` as the default for `SECP*` types
(user decision 2026-10-27, §6.2 impact analysis at STEP-M2B-075). The
C-SDK 2.0.0 passes the mode through with no default; this library diverges
deliberately. The mode literals are exact and case-sensitive (`ExDSA,ECDH`
is a 400) [OAS] 4841-4843.

Firmware 1.3.1 changes [OAS]:
- the new type `SHA1` and the modes `ECDH_RAW`, `ECDH_RAW,ExDSA` (the key
  returns its raw ECDH secret without the `raw_ecdh_enabled` policy; the
  device sets `ECDH,ECDH_RAW`) and `HPKE` (an HPKE-only key) 4742-4765;
- `HPKE` with another type is a 400 4759; the library refuses it before
  sending, as it refuses an unknown type (decision by Claude under the
  standing approval of 2026-11-29: the allowlists stay, updated to 1.3.1);
- the mode for `ED25519` (adds `ECDH` / `ECDH_RAW`), `CURVE25519` /
  `CURVE448` (`ECDH_RAW`, `HPKE`) and `MLKEM*` (`HPKE`) now matters, so the
  caller's mode is sent for every type it is given for 4742-4758;
- user keys cannot use the last 8128 bytes of the key storage; a full user
  part is 409 4784-4785, 4868-4869;
- the reply also carries the stored record — exposed by REQ-KEY-013; this
  call keeps returning the key id;
- label and description limits are REQ-API-005 (64 / 128), the reserved
  `EXTAID` prefix REQ-KEY-014, an empty description REQ-API-019.

Introduced in M1; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{label, type}` plus `descr` (base64) when given, and `mode`
      — the caller's for any type, else `ECDH` for a `SECP*` type and nothing
      for another type; the scope used is `keymgmt:gen`; the result is the key
      id — unit-tested over all 24 types and the six modes — STEP-M4A-100
      (2026-11-29): `tests/unit/keys-create-get.test.ts` (the 24 types × the
      six modes, HPKE only for the eight HPKE types: 128 bodies).
- [x] A type outside the 24, a mode outside the six literals, or `HPKE` with a
      type outside the eight HPKE types raises `HemValidationError` with zero
      `fetch` calls — STEP-M4A-100 (2026-11-29): `HPKE_KEY_TYPES`; the 16
      other types refused with mode HPKE,
      `tests/unit/keys-create-get.test.ts`.
- [x] Label and description limits are enforced per REQ-API-005 (64 characters
      / 128 bytes) — STEP-M4A-100 (2026-11-29):
      `tests/unit/keys-create-get.test.ts`, the limits table of
      `tests/unit/conformance.test.ts`.
- [x] The documentation states the flags each type gets for each mode ([OAS]
      4742-4761), the `SECP*` default `ECDH` supplied by the library, that
      `SHA1` serves only the OTP operation, and that a full user part of the
      key storage is a 409 `HemDeviceStateError` — TSDoc of `keys.create`,
      `CreateKeyParams.mode`, README — STEP-M4A-100 (2026-11-29).
- [x] The exported mode list has the six literals of create; the migration
      notes (REQ-API-016) list the grown type and mode lists — STEP-M4A-100
      (2026-11-29): `KEY_MODES`; the migration item "Key vocabulary" in
      `docs/MIGRATION-1.0.md`.
- [x] (M1B) an `AES256` key and a `SHA2-256` key are created on the test
      device and appear in the list — firmware 1.2.2 record, kept as
      history. 2026-10-09: listed with the types `ATT,AES256` and
      `ATT,SHA2-256` (tests/integration/keys.test.ts).
- [x] (M2B) a `SECP256R1` key created without `mode` is listed with the
      `ECDH` flag and completes an ECDH — firmware 1.2.2 record, kept as
      history. Live 2026-10-27 (STEP-M2B-075): listed as
      `ATT,PKEY,ECDH,SECP256R1`, 32-byte secret against a local P-256 peer;
      with `mode: ExDSA` the key is `ATT,PKEY,ExDSA,SECP256R1`
      (tests/integration/keys-secp-mode.test.ts).
- [x] Live on the local virtual HEM: each of the 24 types is created and
      listed; a `SECP256R1` key without `mode` is listed
      `ATT,PKEY,ECDH,SECP256R1`; `mode: ECDH_RAW` gives
      `ATT,PKEY,ECDH,ECDH_RAW,SECP256R1`; a `CURVE25519` key with `HPKE` is
      `ATT,PKEY,HPKE,CURVE25519`; a `SHA1` key is `ATT,SHA1`; every key is
      deleted again — STEP-M4A-100 (2026-11-29), run 20261129T084519Z, both
      policy legs: `tests/integration/keys-secp-mode.test.ts` (the 24 types
      with the flags of [OAS] 4742-4761; a device create without `mode` is
      `ATT,PKEY,SECP256R1`; the `ECDH_RAW` key returns its raw secret on both
      legs).
- [x] (M4B) the `SECP256R1` cases (no mode, `ECDH_RAW`) and the `SHA1` key
      on the physical 1.3.1 device give the same flags. — STEP-M4B-010,
      integration run 2026-12-05 (`tests/integration/keys-secp-mode.test.ts`):
      no mode `ATT,PKEY,ECDH,SECP256R1` (a 32-byte ECDH secret), `ECDH_RAW`
      `ATT,PKEY,ECDH,ECDH_RAW,SECP256R1`, `SHA1` `ATT,SHA1`; all 24 types
      listed with the flags of the reference.
