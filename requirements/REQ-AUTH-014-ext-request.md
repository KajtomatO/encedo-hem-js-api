---
id: REQ-AUTH-014
title: Mobile approval step 1 — authorization request
status: verified
priority: must
revision: 6
source: start_point M1.2; https://github.com/KajtomatO/encedo-hem-c-api (strict epk, byte limits, ctx binding, 2.0.0); user decision 2026-11-29 (firmware 1.3.x only; standing approval); OAS 362-372, 413-414, 1298-1402, 9844-9873 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-API-005", "REQ-API-018", "REQ-API-020", "REQ-AUTH-028", "REQ-AUTH-029"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#53-mobile-approval"]
---

# Mobile approval step 1 — authorization request

The library SHALL provide a call for `POST /api/auth/ext/request` that takes
the relay-provided public key, a scope or scope set and an optional context
and note, and returns the device's authorization request.

**Rationale:** This is the first of the two device steps of mobile approval.
It needs no token (OAS 1309). What it returns is opaque to the client and is
meant for the paired apps; the device seals the scope for at most the first
8 paired apps (OAS 1337-1344). Introduced in M1. Revision 4 (M4, meaning
change), from the 1.3.1 contract: (1) `scope` follows the token-request
grammar and may be an array of up to 8 values (OAS 1377-1379, 9853-9854;
REQ-AUTH-028, REQ-AUTH-029), replacing the 1023-character free text; (2)
`epk` is checked strictly: standard alphabet, padded, canonical, exactly 32
bytes (OAS 362-372, 9848-9852) — the broker's key is canonical [C-SDK], a
custom relay's may not be; (3) `ctx` (1..64) and `note` (1..128) are
limited in UTF-8 bytes, not characters, and out-of-range values are now
refused by the device with 400 instead of being dropped (OAS 1318-1326,
1376-1377, 9855-9873); (4) `ctx` is bound into the request's nonce, so the
app's reply must carry exactly the same `ctx`, else `ext/token` answers 401
(OAS 413-414, 1318-1323, 1432-1435). Whether the Encedo app echoes `ctx`
is not known (only a simulated authenticator was tested, [C-SDK]); the
documentation of `ctx` says that it must be echoed, and no `ctx` is sent
unless the caller sets one. Re-approved: user decision 2026-11-29 (standing
approval).

**Acceptance criteria:**
- [x] The body is `{epk, scope}` plus `ctx` and `note` when given, with
      `scope` a JSON string for one value and a JSON array for a set; no
      `Authorization` header is sent; the result is `{authreq, epk}` as
      opaque strings (rewritten 2026-11-29: `scope` may be a set). — STEP-M4A-200 (2026-11-29): `tests/unit/approval-calls.test.ts`, `tests/unit/sim-authenticator.test.ts` (the whole cycle against an in-memory 1.3.1 device).
- [x] `HemValidationError` is raised with no request when `epk` is not
      canonical padded standard base64 of exactly 32 bytes (a URL-safe,
      unpadded or non-canonical form included), the scope fails
      REQ-AUTH-028, `ctx` is not 1 to 64 UTF-8 bytes or `note` is not 1 to
      128 UTF-8 bytes (rewritten 2026-11-29; was: lenient `epk`, scope up to
      1023 characters, lengths in characters). — STEP-M4A-200 (2026-11-29): `tests/unit/approval-calls.test.ts`, `tests/unit/conformance.test.ts`, `tests/unit/approval-engine.test.ts` (STEP-M4A-040 / 070 for `epk` and scope; multi-byte `ctx` / `note` at and past the limit here).
- [x] A 403 (clock not set) leads to the same single check-in recovery as a
      login (REQ-AUTH-009).
- [x] The TSDoc of the `ctx` parameter (approval details and mobile-login
      options) states the byte limit and that the app's reply must carry the
      same `ctx` or the redeem fails with 401. — STEP-M4A-200 (2026-11-29): `ApprovalDetails.ctx`, `ApprovalRequestParams.ctx`, `MobileApprovalOptions.ctx`; `tests/unit/ext-auth-docs.node.test.ts`.
- [x] (M1B) the device returns an authorization request for the scope
      `keymgmt:list` — 2026-10-20 [device]: `authreq` of 529 characters
      (a three-part JWS), `epk` echoed unchanged. Firmware 1.2.2 evidence.
- [x] Live on the local virtual HEM: the device returns an authorization request for
      `keymgmt:list`, for the set {`keymgmt:list`, `keymgmt:gen`} and with a
      `ctx` and a `note` of the maximum byte length. — STEP-M4A-200 (2026-11-29): `tests/integration/ext-auth.test.ts`, run 20261129T160017Z, hem-playground f475f49, both policy legs: each `authreq` verified with X25519(relay key, EID); `ctx` (64 bytes) and `note` (128 bytes) of multi-byte UTF-8 echoed; lifetime 3600 s.
- [x] (M4B) attended: whether the real Encedo app echoes a requested `ctx`
      in its reply, so that the approval is redeemed, is recorded. —
      STEP-M4B-010, attended runs 2026-12-05
      (`tests/attended/mobile-approval-m4.test.ts`, push 7): the user
      approved a request with `ctx` and redeeming the app's reply gave 401
      `HemUnauthenticatedError` at 20:40Z and, after the user had updated
      the Encedo app (user statement 2026-12-05; the app versions were not
      recorded), again at 20:47Z — consistent with the app not echoing
      `ctx`; the 401 does not show why the reply was refused.
