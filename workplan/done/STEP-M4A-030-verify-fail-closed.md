---
id: STEP-M4A-030
title: "Verify calls fail closed on the verified field (HMAC, ExDSA, ML-DSA; ML-DSA 409 lock is an error)"
milestone: M4A
implements: ["REQ-OPS-004", "REQ-OPS-005", "REQ-OPS-007", "REQ-OPS-014", "REQ-OPS-020"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-010"]
evidence:
  commits: ["e1dda80", "c7d79e5", "6db5d43", "9f5b780", "c51d10f", "f3522a0"]
  tests: ["verifies: REQ-OPS-004 (tests/unit/crypto-sign-verify.test.ts, tests/unit/crypto-pqc.test.ts, tests/unit/conformance.test.ts)", "verifies: REQ-OPS-005 (tests/unit/crypto-sign-verify.test.ts)", "verifies: REQ-OPS-007 (tests/unit/crypto-sign-verify.test.ts)", "verifies: REQ-OPS-014 (tests/unit/crypto-sign-verify.test.ts, tests/unit/crypto-pqc.test.ts)", "verifies: REQ-OPS-004, REQ-OPS-005, REQ-OPS-014 live, written for the STEP-M4A-060 baseline (tests/integration/signatures.test.ts, tests/integration/pqc.test.ts)"]
  notes: "Final: npm run check on 2026-11-29 after the review fix: 133 files, 3228 tests passed (2 skipped, as before) in Node v24 and headless Chromium. Review fix f3522a0: the early implements: REQ-OPS-020 tag on the type-only VerifyReply is gone (nothing implements OTP verify yet, and the matrix would have shown code for it); STEP-M4A-170 tags otpVerify when it calls invokeVerify. REQ-OPS-020 stays in this step's implements list only because the shared reader is built here; no code or test carries its tag, and the DoD unit-test box does not cover it. Implementation: npm run check on 2026-11-29: 133 files, 3228 tests passed (2 skipped, as before) in Node v24 and headless Chromium. src/api/verify.ts rewritten: invokeVerify(context, spec, invocation, options) runs invokeRaw and hands the reply to readVerified(spec, response), which returns {verified, response} (response kept for the OTP step, REQ-OPS-020, STEP-M4A-170) and fails closed: a status other than exactly 200 (another 2xx: 201/202/203/204/206) is HemProtocolError (OAS 339: only 200 carries the verdict); parseResponse refuses empty, whitespace, non-UTF-8, non-JSON and non-object bodies and a missing or null verified; a verified that is not a JSON boolean ('true', 1, [true], {}) is HemProtocolError; a verified member given twice at the top level (also as an escaped name, e.g. verifi\\u0065d) is HemProtocolError, because JSON.parse keeps the last duplicate (as the C SDK refuses duplicates). readVerified throws TypeError for a spec that does not require verified or declares emptyResponse (programming error). Every request failure propagates unchanged; the old verified()/isMismatch (406 -> false) and isMldsaInvalid (any completed status but 401/403 -> false) are gone. src/api/crypto.ts: CRYPTO_HMAC_VERIFY, CRYPTO_VERIFY, CRYPTO_MLDSA_VERIFY lose emptyResponse and gain required: ['verified']; the three methods return (await invokeVerify(...)).verified. TSDoc of hmacVerify (OAS 5443-5447, 5491-5494, 5542-5550, 11796-11806), verify (OAS 5870-5874, 5943-5967, 11977-11985, 12013-12021) and mldsaVerify (OAS 502, 7722-7734, 12771-12777) states the fail-closed rule, the device-side failures that also give false, and the error classes (404 HemNotFoundError, 409 HemDeviceStateError incl. the ML-DSA lock, 400 HemBadRequestError). README 'Verify operations' bullet rewritten (it described the 1.2.2 rules and would mislead a 1.0.0 user); the rest of the README stays with STEP-M4A-270. Unit: tests/unit/crypto-sign-verify.test.ts 'verify result, fail closed' runs all three calls through true/false, 21 malformed 200 bodies, five non-200 2xx, 15 statuses (100, 302, 400, 401, 403, 404, 406, 409, 412, 413, 418, 500, 503, 795, 999, each with a {verified:true} body so a status can never turn into a verdict), the ML-DSA 409 lock, a transport failure, and the reader guard; hmacVerify 404 -> HemNotFoundError; tests/unit/crypto-pqc.test.ts: the 0.2.1 'returns false' cases (795, 100, 406, 400, 409, 412, 418, 500, 999) now each raise their class; tests/unit/conformance.test.ts: the fake device answers {verified:true}, a 'verify operations' block checks that every */verify spec is one of the three and requires verified without emptyResponse, and that verified:false gives false and an empty 200 raises per spec; tests/unit/crypto-ecdh.test.ts hmacVerify reply updated. Surface: npm run surface:update left tests/surface/public-api.txt unchanged (no signature changed; verify.ts is internal). Migration notes: the 'Verify calls' item is Done, names CryptoApi.hmacVerify, CryptoApi.verify, CryptoApi.mldsaVerify as changed outcomes, and lists what raises now and what 0.2.1 did. CHANGELOG Unreleased: a Breaking 'verify calls fail closed' entry. REQ boxes ticked: REQ-OPS-004 boxes 1-4 (rev 3 -> 4); REQ-OPS-005 'result follows REQ-OPS-004' and the 404 box (rev 4 -> 5); REQ-OPS-007 'result follows REQ-OPS-004' (rev 4 -> 5); REQ-OPS-014 the status box (rev 4 -> 5). REQ-OPS-020 unedited: only the shared verdict reader exists (no trace tag); its tags and boxes are STEP-M4A-170's. Left to their steps: REQ-OPS-007 signature-size, DER and TSDoc-format boxes (STEP-M4A-140); REQ-OPS-014 box 4 (mode rules, refusal message naming HashML-DSA-*/ML-DSA-mu, 'imported public keys verify' TSDoc; STEP-M4A-180). Live: none run - the local virtual-HEM harness is STEP-M4A-060; its baseline run (hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17) takes over: tests/integration/signatures.test.ts (existing HMAC own/altered/other-message and P-256/Ed25519 true/false cases; new: hmacVerify of an unknown KID -> HemNotFoundError, and the stored-key asymmetric-key outcome logged, accepting verified:false (reference, OAS 5491-5494) or 404 (virtual HEM) - 060 records it in docs/FW-1.3.1-DIFFERENCES.md per REQ-OPS-005); tests/integration/pqc.test.ts (bad ML-DSA-65 signature: raw reply must be 200 {verified:false} and the library false; MLDSA44/65/87 good true, bad/wrong message/other parameter-set size false; unknown KID -> HemNotFoundError). The P-256 test in signatures.test.ts still expects DER and fails on 1.3.1 until STEP-M4A-140 (raw r||s) - 060 should mark it todo for 140. Not on the simulator: the ML-DSA 30 s lock 409 (REQ-OPS-013/014 M4B). No device, hosted module or hem.env was touched. Decisions taken (sensible defaults, not user decisions, so not on the STEP-M4A-290 review list): a 2xx other than 200 raises HemProtocolError; a duplicated verified member raises HemProtocolError (C SDK behaviour)."
reopened: []
cancelled: null
---

**Goal:** `hmacVerify`, `verify` and `mldsaVerify` return `true` only for a 200 whose body carries `verified: true`; `verified: false` gives `false`; any other body, and every non-200 including the ML-DSA lock 409, raises — no path turns an error or an unreadable reply into `true`.

**Notes:**
- Safety first among the code steps: on 1.3.1 a failed verification is
  200 `{"verified": false}` and "clients must read the field" [OAS] 339;
  today `mldsaVerify` returns `true` for every 200 and the HMAC/ExDSA
  calls treat 406 as invalid.
- Endpoints: `POST /api/crypto/hmac/verify` [OAS] 5437-5571 (5443-5447),
  `POST /api/crypto/exdsa/verify` [OAS] 5864-5987 (5870-5874),
  `POST /api/crypto/pqc/mldsa/verify` [OAS] 7705-7795 (7722-7728); ML-DSA
  lock (30 s) answers 409 [OAS] 502.
- `src/api/verify.ts`: one helper reading `verified` strictly (boolean
  only; missing, `null`, `"true"` → `HemProtocolError`), used again by OTP
  verify (REQ-OPS-020, STEP-M4A-170). `src/api/crypto.ts`: the three specs
  lose `emptyResponse`, gain `required: ['verified']`; `isMldsaInvalid` and
  the 406 → `false` rule go; 406 raises `HemOperationFailedError`, 409
  `HemDeviceStateError`, 400/404/413/500 their classes.
- Migration note: an invalid signature or MAC is no longer a 406 outcome.
- Unit: true / false / missing / wrong type / non-200 vectors per call; a
  conformance entry per spec. Live (from the STEP-M4A-060 baseline on):
  valid and tampered cases in `tests/integration/crypto.test.ts`,
  `signatures.test.ts`, `pqc.test.ts`.
- Not on the simulator: the ML-DSA lock ([C-SDK]: the simulator has none) —
  REQ-OPS-013/014 `(M4B)`. Size M.

**Definition of done**
- [x] The verify helper fails closed; no verify spec has `emptyResponse`.
- [x] Unit vectors for every outcome of the three calls, incl. the 409 lock.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`). (REQ-OPS-020: no test yet; its tests come with STEP-M4A-170.)
- [ ] Live tests written for this step pass against a fresh local virtual HEM in the baseline run of STEP-M4A-060 (the harness does not exist yet), and in every later live run. Handed to STEP-M4A-060 (see its Notes); open until that run.
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
