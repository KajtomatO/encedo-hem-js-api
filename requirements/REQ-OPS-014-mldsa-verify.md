---
id: REQ-OPS-014
title: Verify an ML-DSA signature
status: verified
priority: must
revision: 7
source: start_point §4; start_point G16; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 339, 502, 7705-7795, 7715-7734, 7773-7793, 12747-12777); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-OPS-004", "REQ-OPS-013", "REQ-AUTH-005", "REQ-API-005", "REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#11-risks--open-questions"]
---

# Verify an ML-DSA signature

The library SHALL provide a call for `POST /api/crypto/pqc/mldsa/verify`
that checks an ML-DSA signature with a stored ML-DSA key and reports the
result as REQ-OPS-004 defines.

**Rationale:** Revision 3 treated every completed response that was neither
a success nor an authentication failure as an invalid signature, because
firmware 1.2.2 put a raw internal code into the status line on a failed
verification (quirk 3; 795 observed 2026-10-27). Firmware 1.3.1 answers 200
with `verified: true` or `false` — `false` also for a signature of the wrong
size and every internal failure but the lock [OAS] 7722-7728 — and a busy
ML-DSA lock is 409 [OAS] 339, 502, 7729-7730, 7785-7786. Under the old rule
the 200 `false` would read as valid and a 404 or 409 as invalid, so the rule
is withdrawn: every non-success status raises its error class. Any ML-DSA
key with a public part verifies, imported public keys included
[OAS] 7715-7717 (1.2.2 refused them). `mode` and `ctx` follow REQ-OPS-013;
the signature is 1..4627 bytes [OAS] 12747-12769. With an ML-DSA-87
signature only about 780 message bytes fit the 7300-byte body
[OAS] 7732-7734; the local check stays and its message points to the
`HashML-DSA-*` and `ML-DSA-mu` modes. Introduced in M2; revised in M4 for
firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid, msg, sign}` plus `ctx` when given; the scope used
      is `keymgmt:use:<kid>` — `crypto.mldsaVerify`, STEP-M2A-050
      (2026-10-27).
- [x] 200 follows REQ-OPS-004; 400, 401, 403, 404, 409 (also the lock), 413,
      500 and any other completed status raise their error classes — unit
      test with the 0.2.1 cases (795, 100, 406, 400, 409, 412, 418, 500,
      999), each now raising (rewritten 2026-11-29 from the 1.2.2 rule
      "any other completed status gives `false`") — STEP-M4A-030 (2026-11-29):
      `tests/unit/crypto-pqc.test.ts`, `tests/unit/crypto-sign-verify.test.ts`.
- [x] A request whose JSON body would exceed 7300 bytes raises
      `HemValidationError` (an ML-DSA-87 signature leaves room for roughly
      800 message bytes) — 798 bytes fit, 2048 do not; the signature itself
      is capped at 4627 bytes.
- [x] The message of that refusal names the `HashML-DSA-*` and `ML-DSA-mu`
      modes; the `mode` and `ctx` rules of REQ-OPS-013 apply here with zero
      `fetch` calls; the TSDoc states that imported public keys verify — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts`, `tests/unit/pqc-docs.node.test.ts`.
- [x] (M2B) on the test device a good signature gives `true` — firmware
      1.2.2 record, kept as history. Live 2026-10-27 (STEP-M2B-050).
- [x] (M2B) a bad signature is sent and what `fetch` reports in Node 24 is
      recorded — firmware 1.2.2 record, kept as history; the mapping it
      confirmed is withdrawn for 1.3.1 (revision 4). Live 2026-10-27
      (STEP-M2B-050): the device answered the status line `795` within
      0.3 s; the library's Node transport delivered it as `HemDeviceError`
      with status 795, and `crypto.mldsaVerify` returned `false` for the bad
      signature and for a wrong message. Browsers were not probed.
- [x] Live on the local virtual HEM, for `MLDSA44`, `MLDSA65` and `MLDSA87`
      keys: a good signature gives `true`; a bad signature and a wrong
      message give `false`; a signature of another parameter set's size
      gives `false` [OAS] 7722-7728; an unknown KID raises the not-found
      class — STEP-M4A-180 (2026-11-29): `tests/integration/pqc.test.ts`, run 20261129T142602Z, both policy legs, hem-playground f475f49f (good true; bad, wrong message, another set's size false; unknown KID 404).
- [x] (M4B) on the physical 1.3.1 device a good signature gives `true` and a
      bad one 200 `verified: false` (quirk 3 fixed), recorded with the
      response status. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/pqc.test.ts`): `MLDSA44`, `MLDSA65` and `MLDSA87`
      good `true`; a bad signature, a wrong message and another parameter set
      `false`; the bad signature's raw reply was 200 `{"verified":false}`
      (quirk 3 fixed). Attended run 2026-12-07
      (`tests/attended/short-gaps-m4.test.ts`, gap-mldsa): the four
      signatures of the concurrent check of REQ-OPS-013 (pure and
      `HashML-DSA-SHA256`, `MLDSA65`) verified `true`, each in its mode.
