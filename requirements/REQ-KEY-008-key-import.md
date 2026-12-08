---
id: REQ-KEY-008
title: Import an external public key
status: verified
priority: must
revision: 7
source: start_point §4; user decision 2026-10-27 (SECP default mode); user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 5009-5130 import, 5021-5031 key formats, 5033-5040 flags and modes, 5088-5099 400, 5114-5118 409, 11540-11574 request); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-002", "REQ-API-019", "REQ-KEY-014"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Import an external public key

The library SHALL provide a call for `POST /api/keymgmt/import` that stores
an external public key and returns its key id.

Importable types [OAS] 11544-11547: the `SECP*`, `CURVE*`, `ED*`, `MLKEM*`
and `MLDSA*` types (14). The key's decoded length must be exact for the
type [OAS] 5021-5031: `SECP256R1` 33, `SECP384R1` 49, `SECP521R1` 67,
`SECP256K1` 33 (compressed SEC1 points), `CURVE25519` 32, `CURVE448` 56,
`ED25519` 32, `ED448` 57, `MLKEM512` 800, `MLKEM768` 1184, `MLKEM1024`
1568, `MLDSA44` 1312, `MLDSA65` 1952, `MLDSA87` 2592 bytes. The optional
`mode` is one of `ECDH`, `ExDSA`, `ECDH,ExDSA` [OAS] 11560-11567; for a
`SECP*` type the library sends `mode: ECDH` when the caller gives no mode.

**Rationale:** A stored peer public key can be named by its key id in
ECDH-based operations, verify, encapsulation and HPKE seal [OAS] 5015-5019.
Firmware 1.3.1 [OAS]:
- the key id is computed from the key as sent, so importing the same key
  twice is now 409 (was 406) 5018-5019, 5114-5118;
- a wrong length for the type, an uncompressed point, a point failing the
  public-key check or an X25519 key failing the wolfSSL check is 400
  5021-5031, 5088-5099; the library checks the exact length before sending
  (decision by Claude under the standing approval of 2026-11-29; the C-SDK
  only caps at 2592 bytes) and leaves the point checks to the device;
- `HPKE`, `ECDH_RAW` and `ECDH_RAW,ExDSA` are refused (400), so the import
  mode list stays the three 1.2.2 literals while create's grows 5033-5040;
- the mode matters for `SECP*` (its flags, none without) and `ED25519`
  (adds `ECDH`) and is ignored for the other types 5033-5036; the caller's
  mode is sent for any type it is given for;
- imported keys carry neither `PKEY` nor `ATT` 5015-5016;
- an empty description is a 400 here 11568-11574 (REQ-API-019 refuses it
  locally); the reserved `EXTAID` prefix is REQ-KEY-014.

A `SECP*` public key imported without `mode` cannot serve as an ECDH peer
(device 1.2.2, 2026-10-27, STEP-M2B-040; still "the `mode` flags only" on
1.3.1 [OAS] 5033), so the library defaults the mode to `ECDH` as key create
does (user decision 2026-10-27, §6.2 impact analysis at STEP-M2B-075).
Introduced in M2; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{label, pubkey, type}` plus `descr` when given, and `mode`
      — the caller's for any type, else `ECDH` for a `SECP*` type and nothing
      for another type; the scope used is `keymgmt:imp`; the result is the key
      id — unit-tested over all 14 types — STEP-M4A-100 (2026-11-29):
      `tests/unit/keys-update-import-derive.test.ts` (each of the 14 types
      with a key of its exact length).
- [x] A symmetric type raises `HemValidationError` — `IMPORTABLE_KEY_TYPES`
      holds the 14 asymmetric types of the reference.
- [x] A public key whose length is not the exact length of its type, or a mode
      outside the three import literals (incl. `HPKE` and `ECDH_RAW`), raises
      `HemValidationError` with zero `fetch` calls; a 2592-byte `MLDSA87` key
      is sent — STEP-M4A-100 (2026-11-29): `IMPORT_PUBKEY_BYTES`,
      `IMPORT_KEY_MODES`; `tests/unit/keys-update-import-derive.test.ts`,
      `tests/unit/conformance.test.ts`.
- [x] A 409 raises `HemDeviceStateError` whose message names a key already
      stored among the causes; a 400 raises `HemBadRequestError`; the 1.2.2
      406 re-message is gone — STEP-M4A-100 (2026-11-29):
      `tests/unit/keys-update-import-derive.test.ts`.
- [x] The documentation states the exact lengths, the device point checks, the
      import modes and the 409 duplicate; the migration notes (REQ-API-016)
      list the narrowed mode type and the 406 → 409 change — STEP-M4A-100
      (2026-11-29): TSDoc of `keys.import` and `ImportKeyParams`; the
      migration items "Key vocabulary" and "Key import".
- [x] (M2B) a freshly generated X25519 public key is imported, and a second
      import of it is refused — firmware 1.2.2 record, kept as history.
      Live 2026-10-27 (STEP-M2B-010): imported as type `ECDH,CURVE25519`
      (no `PKEY` flag: public only); `keys.get` returned the same 32 bytes;
      the second import → 406.
- [x] (M2B) a local P-256 public key imported without `mode` serves as the
      stored peer (`extKid`) of an ECDH — firmware 1.2.2 record, kept as
      history. Live 2026-10-27 (STEP-M2B-075): listed as `ECDH,SECP256R1`;
      the secret equals the one computed with the same key given raw
      (tests/integration/keys-secp-mode.test.ts).
- [x] Live on the local virtual HEM: an X25519 public key is imported and read
      back unchanged; a second import → 409 `HemDeviceStateError`; an
      `ED25519` key with `mode: ECDH` is listed `ECDH,ExDSA,ED25519`; a P-256
      key imported without `mode` serves as the stored peer of an ECDH; an
      X25519 key of 32 zero bytes → 400 `HemBadRequestError`; a real
      ML-KEM-768 public key imports — STEP-M4A-100 (2026-11-29), run
      20261129T084519Z, both policy legs: `tests/integration/keys-m2.test.ts`,
      `tests/integration/keys-secp-mode.test.ts` (the ML-KEM-768 key from
      node:crypto).
- [x] (M4B) the X25519 duplicate and the P-256 peer cases on the physical
      1.3.1 device. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/keys-m2.test.ts`, `keys-secp-mode.test.ts`): the
      same X25519 public key imported twice 409 `HemDeviceStateError`; a P-256
      public key imported without a mode (`ECDH,SECP256R1`) served as the
      stored ECDH peer with the same secret.
