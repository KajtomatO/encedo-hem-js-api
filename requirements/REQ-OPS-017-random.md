---
id: REQ-OPS-017
title: Random bytes from the device
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (every non-DIAG 1.3.1 operation bound); ref/api/hem-api-1.3.1.yaml (OAS 250-257, 289-296, 6872-7005, 6886-6900, 6919-6923, 9038-9048, 12419-12428); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-030", "REQ-SYS-017", "REQ-NET-003", "REQ-API-009"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour"]
---

# Random bytes from the device

The library SHALL provide a call for `GET /api/crypto/random` and
`GET /api/crypto/random/{n}` that returns random bytes from the device:
32 bytes when no length is given, otherwise the requested 1..8192 bytes.

**Rationale:** The bytes come from the device's Hash_DRBG seeded from its
TRNG, never raw TRNG output [OAS] 6879-6880, 12419-12428; firmware 1.2.2 had
no such endpoint. Access differs from the other crypto operations: no key
and no scope — any valid token on an initialised device (REQ-AUTH-030), no
token on an uninitialised one (REQ-SYS-017) [OAS] 250-257, 6886-6889 — and
HTTPS only [OAS] 289-296, 6886 (REQ-NET-003). The path takes 1..8192 in
decimal [OAS] 9038-9048; the library writes it without leading zeros. One
call is one request: a length above 8192 is refused rather than split, and
both routes sit behind this one call (REQ-API-017) — Claude's proposal,
on the STEP-M4A-290 review list for the user. 409 means FLS or busy only; an
uninitialised device is not a 409 here [OAS] 6919-6923. The device writes no
audit entry [OAS] 6896. Random output is secret material (REQ-API-009).
Introduced in M4. Approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] Without a length the call sends `GET /api/crypto/random`; with a
      length `n` it sends `GET /api/crypto/random/<n>` in decimal without
      leading zeros; the result is the decoded bytes. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` and `tests/unit/conformance.test.ts` (both paths, 1 / 7 / 32 / 64 / 1000 / 8192).
- [x] A length that is not an integer in 1..8192 raises
      `HemValidationError` with zero `fetch` calls. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (0, -1, 8193, 1.5, NaN, Infinity, text, null, 2^53) and the 1 / 8192 boundaries in `tests/unit/conformance.test.ts`.
- [x] A reply whose `rnd` does not decode to the requested length (32 by
      default) raises `HemProtocolError` that carries neither the bytes nor
      their base64 text. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (31 / 33 for the default, 15 / 17 for 16, not base64, missing field, non-JSON 200).
- [x] Unit tests with a substituted `fetch`: a cached token of another scope
      is sent (REQ-AUTH-030); on a device that reports itself as not
      initialised no `Authorization` header is sent (REQ-SYS-017). — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (a cached `keymgmt:use:<kid>` token, an empty cache, inited false with and without credentials) and `tests/unit/conformance.test.ts` (fresh-device set, any-token set).
- [x] Live on the local virtual HEM: the default call gives 32 bytes, calls
      for 1 and 8192 bytes give those lengths, and two calls differ; on a
      fresh uninitialised disposable module (behind
      `EHEM_TEST_DISPOSABLE=1`) the call succeeds without a token. — STEP-M4A-170 (2026-11-29): `tests/integration/random-kdf-otp.test.ts` (32, 1, 8192 bytes, two 8192-byte draws differ) and `tests/disposable/10-wipe-reinit.test.ts` (32 and 64 bytes without a token after the wipe), run 20261129T133248Z, hem-playground f475f49, both policy legs.
- [x] (M4B) 32 and 8192 bytes on the physical 1.3.1 device with a cached
      token of another scope. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/random-kdf-otp.test.ts`): after an HMAC with a
      `keymgmt:use:<kid>` token, `random(32)` and `random(8192)` ran with no
      further login, on the same bearer.
