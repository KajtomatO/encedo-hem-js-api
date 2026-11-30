---
id: REQ-OPS-004
title: Verify operations fail closed on the verified field
status: needs-reverify
priority: must
revision: 5
source: start_point M2.2; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 339, 5443-5447, 5491-5494, 5870-5874, 7722-7730, 11796-11806, 11868-11886, 12013-12021, 12771-12777); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#6-protocol-bindings"]
---

# Verify operations fail closed on the verified field

A verify operation SHALL take its result only from the JSON boolean
`verified` of the device's 200 reply — `true` and `false` are returned as
such — and raise an error for every other reply.

- **Operations:** HMAC verify (REQ-OPS-005), ExDSA verify (REQ-OPS-007),
  ML-DSA verify (REQ-OPS-014) and the verify mode of HMAC OTP
  (REQ-OPS-020, which returns the matching step beside the result).
- **Other replies:** a 200 whose `verified` is missing, `null` or not a
  JSON boolean, an empty 200 body and a non-JSON 200 body raise
  `HemProtocolError`; every non-success status raises its error class
  (REQ-API-002). No status is read as `false`.

**Rationale:** Firmware 1.3.1 answers a valid verify request with 200 and
`{"verified": true}` or `{"verified": false}` — "clients must read the
field" [OAS] 339, 5443-5447, 5870-5874, 7722-7728; every reply schema
requires the field [OAS] 11796-11806, 12013-12021, 12771-12777. Firmware
1.2.2 answered a match with an empty 200 and a mismatch with 406, and 0.2.1
was built on that: on 1.3.1 it would read the 200 `false` as a valid
signature (fail open). Reading the field, and refusing to guess when it is
absent, closes that. On 1.3.1 a 406 is not a verdict on these routes (HMAC
and ExDSA verify have none, ML-DSA verify uses 409 for its busy lock
[OAS] 7729-7730), so the 0.2.1 mapping of 406 to `false` goes. `false` still
does not always mean a bad signature: in HMAC verify it also covers an
asymmetric key in stored-key mode and every key or ECDH failure in the
agreed-key modes [OAS] 5491-5494, 11803-11806; in ExDSA verify a library
error [OAS] 12019-12021; in ML-DSA verify a wrong-size signature and every
internal failure but the lock [OAS] 7722-7728. Introduced in M2; revised in
M4 for firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing
approval). The three criteria of revision 2 described the 1.2.2 mapping and
are rewritten below.

**Acceptance criteria:**
- [x] For each verify operation a unit test with a substituted `fetch`
      shows: 200 `{"verified":true}` → `true`; 200 `{"verified":false}` →
      `false`; 200 with `verified` missing, `null`, `"true"`, `1`, an empty
      body or a non-JSON body → `HemProtocolError` — STEP-M4A-030 (2026-11-29):
      `tests/unit/crypto-sign-verify.test.ts` (also other types, a
      duplicated `verified`, non-UTF-8 and nested bodies, and a 2xx other
      than 200).
- [x] For each verify operation 400, 401, 403, 404, 406, 409, 413, 500 and
      a transport failure raise their error classes; no status other than
      200 yields a boolean (rewritten 2026-11-29 from the 1.2.2 rule
      "406 → `false`") — STEP-M4A-030 (2026-11-29): `tests/unit/crypto-sign-verify.test.ts`
      (also 100, 302, 412, 418, 503, 795, 999, each with a
      `{"verified":true}` body).
- [x] The operation specs of the verify calls require `verified` and none of
      them declares an empty response — STEP-M4A-030 (2026-11-29):
      `tests/unit/conformance.test.ts`; `readVerified` refuses a spec that
      does not.
- [x] The TSDoc of each verify operation states which device-side failures
      also give `false` (the per-operation cases above) — STEP-M4A-030 (2026-11-29):
      `crypto.hmacVerify`, `crypto.verify`, `crypto.mldsaVerify`.
- [x] Live on the local virtual HEM: HMAC, ExDSA and ML-DSA verify each give
      `true` for a good value and `false` for a tampered one (evidence in
      REQ-OPS-005, REQ-OPS-007, REQ-OPS-014). — STEP-M4A-270 (2026-11-30): those
      three REQs' live boxes are ticked (STEP-M4A-060, STEP-M4A-140,
      STEP-M4A-180), and the same tests passed again in run 20261130T001006Z (hem-playground f475f49f0d85c915977a7e0544720f994b75ea17, both policy legs: integration 26 files / 170 tests, disposable 12 files / 42 passed, 2 skipped)
      (`tests/integration/signatures.test.ts`, `tests/integration/pqc.test.ts`).
