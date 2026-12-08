---
id: REQ-OPS-016
title: ECDH followed by HKDF on the device
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (every non-DIAG 1.3.1 operation bound); ref/api/hem-api-1.3.1.yaml (OAS 385-387, 441, 6575-6737, 6597-6599, 12250-12274, 12276-12362); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-OPS-010", "REQ-AUTH-005", "REQ-API-005", "REQ-API-009", "REQ-API-019", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# ECDH followed by HKDF on the device

The library SHALL provide a call for `POST /api/crypto/ecdh` with an
`HKDF-SHA2-*` algorithm and `hkdf_args` that returns, for one agreement
between a stored private key and a peer public key, one HKDF output per
requested derivation, in the order requested.

- **Algorithm:** `HKDF-SHA2-256`, `HKDF-SHA2-384` or `HKDF-SHA2-512`
  (RFC 5869 with the shared secret as IKM) [OAS] 12304-12312.
- **Derivations:** 1..8 items, each with an optional salt (`hkdf_salt`,
  1..128 bytes), an optional info (`hkdf_ctx`, 1..128 bytes, used as it is,
  no internal label, but `encedo-` reserved) and an optional length
  (`hkdf_len`, 16..128; default 32, 48 or 64 by the hash)
  [OAS] 385-387, 12250-12274, 12313-12346.
- **Reply:** `hkdf`, an array of the outputs in item order; the secret
  itself is never returned [OAS] 12357-12362.
- **Peer and errors:** as REQ-OPS-010 [OAS] 6685-6715.

**Rationale:** Two parties can derive several independent keys from one
agreement without the shared secret leaving the device, also on a device
provisioned without `raw_ecdh_enabled`: the raw-secret rule applies only to
a request without `alg` [OAS] 6590-6599. The device also offers a single
derivation through top-level `hkdf_salt` / `hkdf_ctx` / `hkdf_len`; this
call always sends `hkdf_args`, even for one item, so there is one wire form
and one reply shape — Claude's proposal, as [C-SDK] does; on the
STEP-M4A-290 review list for the user. The device validates every item before deriving
anything [OAS] 12336-12346. The outputs are secrets (REQ-API-009).
Introduced in M4. Approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid, alg, hkdf_args}` plus `ext_kid` or `pubkey`, each
      item carrying only the fields the caller gave; the scope used is
      `keymgmt:use:<kid>`; the result is an array of byte arrays in item
      order. — STEP-M4A-160 (2026-11-29): `crypto.ecdhHkdf`; `tests/unit/crypto-ecdh.test.ts` (bodies with `ext_kid` and `pubkey`, items `{hkdf_salt, hkdf_ctx}`, `{hkdf_len}`, `{}`, never the single fields; scope; outputs in order; default lengths 32 / 48 / 64; eight full items within the body limits; RFC 5869 A.1 reproduced with Web Crypto from the fields sent) and `tests/unit/conformance.test.ts`.
- [x] An algorithm other than the three `HKDF-SHA2-*` names; zero or more
      than 8 derivations; a salt or info that is empty or longer than
      128 bytes; an info beginning with the bytes of `encedo-`; a length
      that is not an integer in 16..128; or a peer error of REQ-OPS-010
      raises `HemValidationError` with zero `fetch` calls. — STEP-M4A-160 (2026-11-29): `tests/unit/crypto-ecdh.test.ts` (28 refusals with zero requests, the parameter named, e.g. `derivations[1].info`) and the boundary vectors of `tests/unit/conformance.test.ts` (8 / 9 and 1 / 0 derivations, length 16 / 15 and 128 / 129, info 128 / 129 and `encedo` / `encedo-`, salt 1 / 0 and 128 / 129).
- [x] A reply whose `hkdf` is not an array of exactly as many outputs as
      requested, each of the requested or default length, or that carries
      `ecdh`, raises `HemProtocolError` that carries none of the outputs. — STEP-M4A-160 (2026-11-29): `tests/unit/crypto-ecdh.test.ts` (missing, not an array, fewer, more, another length than the default and than the one requested, a non-string, not base64, `ecdh` beside `hkdf`; message, properties, JSON form, stack and cause free of the outputs).
- [x] Live on the local virtual HEM, policy leg 0x0: for a device X25519 key
      of mode `ECDH` and a locally generated peer, three derivations (one
      with salt and info, one of 16 bytes, one with defaults) under
      `HKDF-SHA2-256` equal the outputs computed locally with Web Crypto
      HKDF from the locally computed secret, with no 403. — STEP-M4A-160 (2026-11-29): `tests/integration/ecdh.test.ts`, run 20261129T123819Z (hem-playground f475f49), both legs: 32 / 16 / 32 bytes, all equal; also one `HKDF-SHA2-512` derivation of 128 bytes through a stored peer equal to the local one.
- [x] (M4B) one derivation on the physical 1.3.1 device equals the local
      one. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/ecdh.test.ts`): three HKDF-SHA2-256 derivations (32,
      16 and 32 bytes) equal Web Crypto HKDF over the local secret, and a
      128-byte SHA-512 one with a stored peer equals the local one; no 403
      under the unit's policy.
