---
id: REQ-AUTH-005
title: Scope chosen and token attached by the library
status: needs-reverify
priority: must
revision: 10
source: start_point G9; start_point G10; https://github.com/KajtomatO/encedo-hem-c-api; user decision 2026-11-29 (firmware 1.3.x only; every non-DIAG operation bound; standing approval); OAS 244-287, 7197-7198, 7275-7276, 7376-7377, 7507-7508 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-004", "REQ-AUTH-028"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#6-protocol-bindings"]
---

# Scope chosen and token attached by the library

For each authenticated operation the library SHALL determine the required
scope value — or, for an operation that needs two values in one token, the
required scope set — itself and attach a token whose scope contains it, so
that the caller never supplies a scope or a token for it.

**Rationale:** Firmware 1.3.1 matches the required scope exactly against
the token's scope values, case-sensitively, with no prefix match except the
storage disk value (OAS 244-251); crypto operations need exactly
`keymgmt:use:<kid>` for the kid as sent (OAS 286). Getting this right is
mechanical and belongs in the library. Introduced in M1. Revision 7 (M4,
meaning change): (1) "a token of exactly that scope" becomes "a token whose
scope set contains the value" — a token may carry up to 8 values
(REQ-AUTH-004, REQ-AUTH-029); (2) X-Wing encapsulation / decapsulation and
HPKE with `ext_kid` require `keymgmt:use:<kid>` and `keymgmt:use:<ext_kid>`
in one token (OAS 7197-7198, 7275-7276, 7376-7377, 7507-7508), so a binding
may declare a two-value set; (3) the operations that accept any valid token
and no particular scope are REQ-AUTH-030's; (4) every non-DIAG operation of
the 1.3.1 contract is bound (user decision 2026-11-29), so the table of
ARCHITECTURE.md §6 grows. The M1B evidence below is from firmware 1.2.2
(where a broader scope was refused by prefix rules, [C-SDK]). Re-approved:
user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] A table-driven unit test over every authenticated operation shows the
      scope value or set requested at login equals the one listed for it in
      ARCHITECTURE.md §6, for the 1.3.1 operation list (rewritten
      2026-11-29: the list now covers every non-DIAG 1.3.1 operation). —
      STEP-M4A-270 (2026-11-30): `tests/unit/conformance.test.ts` (each operation
      of `ALL_OPERATIONS`, the 73 bound ones with their request variants,
      logs in for and sends the scope or set of its §6 entry; the map is
      complete, or the test fails) and the new
      `tests/unit/architecture-scopes.node.test.ts` (each operation's
      declared scope appears in a §6 row of its group, two-value sets as
      one token holding both; negative run: removing `keymgmt:imp` from §6
      fails it).
- [x] Crypto operations and key get request `keymgmt:use:<kid>` with the key
      id in lower-case hex.
- [x] X-Wing encapsulation / decapsulation and HPKE with `ext_kid` request
      the set {`keymgmt:use:<kid>`, `keymgmt:use:<ext_kid>`} in one token.
      X-Wing part done — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts`, `tests/unit/conformance.test.ts`; HPKE
      seal and open with `ext_kid` — STEP-M4A-190 (2026-11-29): `tests/unit/crypto-hpke.test.ts` (proof and bearer `scope` claim the two-value array), `tests/unit/conformance.test.ts`.
- [x] The token is sent as `Authorization: Bearer <token>`.
- [x] No device operation has a parameter for passing a token.
- [x] (M1B) each M1 operation is accepted by the device with the scope the
      library chose, and one `keymgmt:use:<kid>` token serves both key get
      and a crypto operation on that key — 2026-10-09, all answered 200:
      create `keymgmt:gen`; get, wrap, unwrap, hmac `keymgmt:use:<kid>`;
      list `keymgmt:list`; search `keymgmt:search`; delete `keymgmt:del`;
      status, version, check-in without a token. `get` then `hmac` on one
      key needed exactly one login (tests/integration/crypto.test.ts).
      Firmware 1.2.2 evidence.
- [x] Live on the local virtual HEM: every operation's live test is accepted with the
      scope value or set the library chose (no 403), including X-Wing and
      HPKE with `ext_kid` on one two-value token. — STEP-M4A-270 (2026-11-30),
      run 20261130T001006Z (hem-playground f475f49f0d85c915977a7e0544720f994b75ea17, both policy legs: integration 26 files / 170 tests, disposable 12 files / 42 passed, 2 skipped): every live test passed with the scope the library chose; the
      only 403s are the ones tests provoke (a `keymgmt:list` token on HMAC,
      raw ECDH without the policy on the `none` leg); X-Wing encaps / decaps
      (`tests/integration/pqc.test.ts`) and HPKE seal / open with `extKid`
      (`tests/integration/hpke.test.ts`) each on one two-value token.
