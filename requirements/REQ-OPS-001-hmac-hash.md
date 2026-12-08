---
id: REQ-OPS-001
title: HMAC with a stored key
status: verified
priority: must
revision: 7
source: start_point §3; ref/api/hem-api-1.3.1.yaml (OAS 289-296, 5295-5435, 5306-5317, 5348-5351, 5405-5410, 11724-11759); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# HMAC with a stored key

The library SHALL provide a call for `POST /api/crypto/hmac/hash` that
returns the HMAC of a message computed with a stored key.

**Rationale:** This is how the consumer derives data keys from a root key
that never leaves the device. With a stored key (no peer) the key must be an
HMAC key of a `SHA2-*` or `SHA3-*` type; the hash is the one of the key type,
and an `alg` field is validated but ignored [OAS] 5306-5309, 11733-11736
(quirk 10), so the library still sends none. Firmware 1.3.1 keeps 406 for
every failure of this one operation — an unknown key, a repository that is
not ready, an `SHA1` (OTP seed) or AES key — where the other crypto routes
answer 404 for a missing key [OAS] 5348-5351; plain HTTP is 418 as on every
crypto route [OAS] 289-296 and is refused before sending (REQ-NET-003). The
ECDH-agreed modes of this endpoint are REQ-OPS-015. Introduced in M1.
Revision 5 (M4, record only): the sources move to the 1.3.1 contract; the
checked criteria hold unchanged on 1.3.1 (`msg` 1..2048 bytes
[OAS] 11737-11743, the 406 rule [OAS] 5348-5351). The (M1B) record is from
firmware 1.2.2; the same live test re-runs on the local virtual HEM in
STEP-M4A-140 and on the physical 1.3.1 device in STEP-M4B-010.
Revision 6 (M4B, STEP-M4B-030): a new criterion — without a peer, the
message of the route's 406 names the stored-key readings [OAS] 5405-5410;
class, status and body are unchanged. Re-approved: user decision 2026-12-08
(impact analysis of STEP-M4B-030, approved with OTP).

**Acceptance criteria:**
- [x] The body is `{kid, msg}` with the message in base64 and no `alg`; the
      scope used is `keymgmt:use:<kid>`; the result is the MAC as bytes.
- [x] An empty message, or one longer than 2048 bytes, raises
      `HemValidationError`.
- [x] A 406 (key not found or wrong key type) raises
      `HemOperationFailedError`.
- [x] (M1B) the HMAC returned by the test device for a `SHA2-256` key is 32
      bytes long and is the same for the same message twice — firmware
      1.2.2 record, kept as history. 2026-10-09: 32 bytes, identical for the
      same message, different for another (tests/integration/crypto.test.ts).
- [x] Without a peer, a 406 of the `crypto.hmac` route keeps
      `HemOperationFailedError` with its status, operation and body, and its
      message names an unknown key, a key repository that is not ready, a
      stored key that is not an HMAC key (`SHA1`, AES, asymmetric) and an HMAC
      failure; a 406 of the login the call ran keeps its own message [OAS]
      5348-5351, 5405-5410. — closed by STEP-M4B-030 (2026-12-08): unit `tests/unit/crypto.test.ts`, `tests/unit/cipher-docs.node.test.ts`; live `tests/integration/crypto.test.ts`, an AES key gives 406 with the stored-key reading (local virtual HEM run 20261208T153054Z, both policy legs).
