---
id: REQ-AUTH-015
title: Mobile approval step 2 — redeem the reply
status: verified
priority: must
revision: 8
source: start_point M1.2; https://github.com/KajtomatO/encedo-hem-c-api (seed under the requested set, 300 s fallback, 2.0.0); criterion 1 rewording approved by the user 2026-10-12; user decision 2026-11-29 (firmware 1.3.x only; M3B cancelled; standing approval); OAS 157-166, 228-231, 1404-1538, 9942-10006 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-004", "REQ-AUTH-029", "REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#53-mobile-approval"]
---

# Mobile approval step 2 — redeem the reply

The library SHALL provide a call for `POST /api/auth/ext/token` that redeems
a mobile app's reply for a bearer token.

**Rationale:** This is the second device step of mobile approval; like the
first it needs no token (OAS 1414). Introduced in M1. Revision 6 (M4,
meaning change), from the 1.3.1 contract: (1) a 401 can also mean that the
reply's `ctx` differs from the request's — the reply nonce is then not
consumed and the right reply can still be redeemed (OAS 1432-1438,
1503-1504); (2) a 406 can also mean that the scope the app sealed breaks
the token-request scope rules (OAS 1446-1452, 1515-1525); (3) a 409 means
not initialised, busy or in a self-test failure state (OAS 1526-1528,
157-166); (4) the token's lifetime is the reply's `exp` capped at 12 hours,
5 minutes when absent (OAS 1455-1458), which is the fallback when the token
cannot be decoded (REQ-AUTH-004); (5) the request may be a scope set, and
the device issues a string `scope` claim for one approved value and an
array for more (OAS 1446-1448), so the token is cached under the requested
set, normalised. The device does not compare the approved scope with the
requested one (OAS 1452-1454); the library, like [C-SDK], caches under the
requested set without reading the claim — whether the real app ever
narrows a set is an (M4B) observation. The M1B evidence is from firmware
1.2.2. Re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{authreply}`; no `Authorization` header is sent; the
      token is cached under the requested scope, and the call resolves with
      `{ scope, role, expiresAt }` — the token itself is never returned
      (reworded 2026-10-12, STEP-M1B-130; was "the result is the token").
- [x] The token is cached under the scope or scope set that was originally
      requested, normalised as in REQ-AUTH-004, with the expiry taken from
      its `exp` claim, or 300 seconds after receipt when the claim cannot be
      read (rewritten 2026-11-29: sets and the fallback added). — STEP-M4A-200 (2026-11-29): `tests/unit/approval-calls.test.ts` (the `exp` claim; a set without a readable `exp` kept 300 s, STEP-M4A-070), `tests/unit/sim-authenticator.test.ts` (a set approved through the simulated relay).
- [x] A 401 raises `HemUnauthenticatedError` naming the causes "invalid,
      expired or already used, or its `ctx` differs from the request's"; a
      406 raises `HemOperationFailedError` naming "unknown pairing, key
      mismatch, undecryptable scope, or an approved scope that breaks the
      scope rules"; a 409 raises `HemDeviceStateError` (rewritten
      2026-11-29; was 401 and 406 with the 1.2.2 causes). — STEP-M4A-200 (2026-11-29): `EXT_TOKEN_MEANINGS` (`src/api/auth.ts`), also through the approval engine; `tests/unit/approval-calls.test.ts`, `tests/unit/sim-authenticator.test.ts`.
- [x] (M1B) attended: a token obtained through approval on the real phone is
      accepted by the device; its lifetime is recorded ([C-SDK] observed 15
      minutes with the Encedo app) — 2026-10-20 [device]: `keys.list` with
      the approved token succeeded; the token's `exp` was 3597 s ahead
      (about 1 hour, not 15 minutes); the role reported is
      `{kind: "app", id: …}`. Firmware 1.2.2 evidence.
- [x] Live on a disposable local virtual HEM (simulated authenticator): a reply built
      by the simulated authenticator for a module the run paired is
      redeemed, and the token serves `keys.list`; a reply with a `ctx` that
      differs from the request's is refused with `HemUnauthenticatedError`,
      and the right reply is redeemed afterwards. — STEP-M4A-200 (2026-11-29): `tests/disposable/40-ext-authenticator.test.ts`, run 20261129T160017Z, hem-playground f475f49, both policy legs: the redeemed token served `keys.list`; replies with another `ctx` and with none → `HemUnauthenticatedError` 401, the right reply redeemed afterwards, the same reply again 401.
- [x] (M4B) attended, physical 1.3.1 device: a token obtained through
      approval on the real phone is accepted, its lifetime is recorded, and
      whether the app approves a two-value set unchanged is recorded. —
      STEP-M4B-010, attended run 2026-12-05
      (`tests/attended/mobile-approval.test.ts`,
      `mobile-approval-m4.test.ts`): approved tokens were accepted (key list;
      HMAC on two keys, one push per key), role `app`, lifetime `exp − iat`
      3599 s (1 h); the two-value set {`keymgmt:list`,
      `keymgmt:use:<kid>`} got no answer within 180 s on the first attempt
      (`HemApprovalTimeoutError`); the user then updated the Encedo app (user
      statement 2026-12-05; the app versions were not recorded) and the rerun
      was approved unchanged — the token's `scope` claim is the array equal
      to the set.
