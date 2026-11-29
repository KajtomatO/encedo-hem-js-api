---
id: REQ-AUTH-004
title: Token cache keyed by scope set
status: needs-reverify
priority: must
revision: 5
source: start_point G10; ARCHITECTURE.md §5; user decision 2026-11-29 (firmware 1.3.x only; standing approval); OAS 224-251, 263-268, 1446-1458, 9209-9226 (ref/api/hem-api-1.3.1.yaml); https://github.com/KajtomatO/encedo-hem-c-api (its token cache keyed by scope set, 2.0.0)
depends_on: ["REQ-AUTH-001"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour"]
---

# Token cache keyed by scope set

The session SHALL cache each bearer token as one entry keyed by the scope
set it was obtained for, and serve every call whose required scope values
are all members of an unexpired entry's set from that entry, until it
expires or is invalidated.

- A scope set is 1..8 scope values (REQ-AUTH-028); a single scope is the
  one-value set. Order does not matter for the lookup; values are compared
  exactly.
- Entries for different sets coexist, and a value may belong to several
  entries; any unexpired one serves.
- An entry expires for all its members at once.

**Rationale:** Every login costs a deliberately slow round trip (OAS
734-739) plus 600 000 PBKDF2 iterations, and in mobile mode one phone
approval. Caching keeps the number of acquisitions equal to the number of
distinct sets in use. Introduced in M1 as "one token per exact scope
string". Revision 4 (M4, meaning change): firmware 1.3.1 matches the
required scope exactly against the token's scope, which may be an array of
up to 8 values, and the first matching value grants (OAS 244-251, 228); one
token therefore serves every member of its set, and an operation that needs
two values (X-Wing, HPKE with `ext_kid`, OAS 7197-7198, 7376-7377) needs
them in one token. The cache moves from exact strings to sets, as [C-SDK]
did for its 2.0.0. The device issues a token's `scope` claim as a string for
one value and an array for more, regardless of the requested type when the
token comes from `ext/token` (OAS 1446-1448), so entries are keyed by the
normalised requested set, never by the claim's JSON type. The fallback
expiry for a token without a readable `exp` was "the requested expiry"; a
mobile-mode token has none, so the device's own default of 5 minutes (OAS
231, 1455-1458) is used instead of "never" (`+Infinity`). Re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] Two calls needing the same scope cause one login.
- [x] Calls needing different scopes obtain separate tokens.
- [x] Values are compared exactly: an entry for `keymgmt:use:<kid A>` does not
      serve `keymgmt:use:<kid B>`, and an entry for `keymgmt:list` does not
      serve `keymgmt:search` (rewritten 2026-11-29 from the exact-string cache
      key). — STEP-M4A-070 (2026-11-29): `tests/unit/scope-sets.test.ts`.
- [x] An entry for the set {`keymgmt:list`, `keymgmt:gen`} serves a call
      needing `keymgmt:list`, one needing `keymgmt:gen` and one needing the
      set in the other order, with no further login; a call needing
      `keymgmt:del` obtains an entry of its own. — STEP-M4A-070 (2026-11-29):
      `tests/unit/scope-sets.test.ts`; live, the set {`keymgmt:list`,
      `keymgmt:search`} served `keys.list` and `keys.search` with one token
      (`tests/integration/scopes.test.ts`, run 20261129T055827Z,
      hem-playground f475f49, both legs).
- [x] The expiry is read from the token's own `exp` claim, falling back to the
      requested expiry when the token cannot be decoded, and to 300 seconds
      after receipt when no expiry was requested (mobile mode) (rewritten
      2026-11-29; was "the requested expiry" only). — STEP-M4A-070
      (2026-11-29): `tests/unit/session.test.ts` (requested expiry),
      `tests/unit/approval-calls.test.ts` (300 s for a redeemed token without
      `exp`).
- [x] Dropping a scope (key delete, REQ-KEY-007) drops every entry whose set
      contains it. — STEP-M4A-070 (2026-11-29):
      `tests/unit/scope-sets.test.ts` (`keys.delete`).
- [x] The cache belongs to one client instance and exists only in memory.
