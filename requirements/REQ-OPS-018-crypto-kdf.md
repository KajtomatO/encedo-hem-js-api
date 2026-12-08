---
id: REQ-OPS-018
title: Key material derived from a stored HMAC key
status: verified
priority: must
revision: 5
source: user decision 2026-11-29 (every non-DIAG 1.3.1 operation bound); ref/api/hem-api-1.3.1.yaml (OAS 385-387, 441, 6739-6870, 6822-6850, 12364-12417); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-009", "REQ-API-019", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Key material derived from a stored HMAC key

The library SHALL provide a call for `POST /api/crypto/kdf` that returns
key material of a requested length derived from a stored HMAC key with HKDF
or the SP 800-108 counter-mode KDF.

- **Key:** a stored `SHA2-256`, `SHA2-384` or `SHA2-512` key; the PRF hash
  is the key type's; `SHA3-*`, `SHA1` and other keys are 400 after the
  lookup [OAS] 12371-12376.
- **Algorithm:** `HKDF` (RFC 5869, the key as IKM) or `SP800-108` (NIST
  SP 800-108r1 counter mode, K(i) = HMAC(key, [i]32 || info || [L]32))
  [OAS] 12377-12385.
- **Inputs:** `len` 16..128 bytes; `salt` 1..128 bytes, HKDF only; `info`
  1..128 bytes, for SP 800-108 the fixed input data built by the caller;
  an `info` beginning with `encedo-` is refused (400) [OAS] 385-387,
  12386-12407.

**Rationale:** The host gets data keys from a root key that never leaves the
device, in two standard constructions; to keep the result inside the device
as a new key the consumer uses key derive instead (KEY area)
[OAS] 6746-6750. New in 1.3.1 [OAS] 441. Statuses: 400 for field errors and
the key type [OAS] 6822-6829, 404 for an unknown key [OAS] 6838-6840, 406
for a KDF failure, with the output zeroed [OAS] 6841-6844, 409 for a device
state [OAS] 6845-6850. The output is secret material (REQ-API-009).
Introduced in M4. Approved: user decision 2026-11-29 (standing approval).
Revision 4 (M4B, STEP-M4B-030, reported by the first consumer): a new
criterion — the message of the route's 400 names the key-type reading, since
every field cause is refused before sending; class, status and body are
unchanged. Re-approved: user decision 2026-12-08 (impact analysis of
STEP-M4B-030, approved with OTP).

**Acceptance criteria:**
- [x] The body is `{kid, alg, len}` plus `salt` and `info` when given; the
      scope used is `keymgmt:use:<kid>`; the result is the output as bytes. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (RFC 5869 test case 1 reproduced from the fields sent; SP 800-108 16 / 32 / 64 / 128) and `tests/unit/conformance.test.ts`.
- [x] An unknown algorithm; a length that is not an integer in 16..128; a
      salt or info that is empty or longer than 128 bytes; a salt with
      `SP800-108`; or an info beginning with the bytes of `encedo-` raises
      `HemValidationError` with zero `fetch` calls. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (16 refusals with zero requests) and the boundaries in `tests/unit/conformance.test.ts`.
- [x] A reply whose `okm` does not decode to `len` bytes raises
      `HemProtocolError` that carries neither the output nor its base64
      text; a 400 raises `HemBadRequestError`, a 404 the not-found class and
      a 406 `HemOperationFailedError`. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (31 / 33 bytes, not base64, missing field, non-JSON 200; 400 / 404 / 406 / 409 / 403 classes).
- [x] Live on the local virtual HEM with a `SHA2-256` key: the 32-byte
      `SP800-108` output for an info equals the device's HMAC
      (REQ-OPS-001) of `[1]32 || info || [256]32`; `HKDF` outputs of 16 and
      128 bytes are returned, equal for equal inputs and different for
      another salt; a `SHA3-256` key raises `HemBadRequestError`. — STEP-M4A-170 (2026-11-29): `tests/integration/random-kdf-otp.test.ts` (SP800-108 32 B = the device HMAC of [1]32 || info || [256]32; HKDF 16 / 128 B stable per salt, another salt differs; SHA3-256 key 400; also byte-exact HKDF and SP 800-108 against the local derivation on a derived key), run 20261129T133248Z, hem-playground f475f49, both policy legs.
- [x] (M4B) the `SP800-108` / HMAC equality on the physical 1.3.1 device. —
      STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/random-kdf-otp.test.ts`): `SP800-108` of 32 bytes on
      a created `SHA2-256` key equals the device HMAC of [1]32 || info ||
      [256]32; on a derived key it is byte-exact for 16, 32, 64 and 128 bytes
      and without info.
- [x] A 400 of the `crypto.kdf` route keeps `HemBadRequestError` with its
      status, operation and body, and its message names the key-type reading
      (not an HMAC `SHA2-256` / `SHA2-384` / `SHA2-512` key) and a request the
      device refused as malformed; a 400 of the login the call ran keeps its
      own message; the message carries no request or output field [OAS]
      6822-6829. — closed by STEP-M4B-030 (2026-12-08): unit `tests/unit/crypto-random-kdf-otp.test.ts`, `tests/unit/random-kdf-otp-docs.node.test.ts`; live `tests/integration/random-kdf-otp.test.ts` (local virtual HEM run 20261208T153054Z, both policy legs).
