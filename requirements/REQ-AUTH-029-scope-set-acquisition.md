---
id: REQ-AUTH-029
title: One acquisition for a scope set
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (firmware 1.3.x only; every non-DIAG operation bound; standing approval); OAS 228, 244-251, 263-268, 770-772, 1342, 1446-1448, 7197-7198, 7275-7276, 7376-7377, 7507-7508, 9209-9226 (ref/api/hem-api-1.3.1.yaml); https://github.com/KajtomatO/encedo-hem-c-api (scope sets and prefetch, 2.0.0)
depends_on: ["REQ-AUTH-001", "REQ-AUTH-002", "REQ-AUTH-004", "REQ-AUTH-028"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#53-mobile-approval"]
---

# One acquisition for a scope set

When a token is needed for a scope set of 1..8 values, the session SHALL
obtain it with a single acquisition — one login, or in mobile mode one
approval — whose request carries the whole set: a JSON string for one
value, a JSON array of the values in the caller's order for more.

- **Wire form:** the `scope` claim of the login proof (REQ-AUTH-002) and
  the `scope` member of `ext/request` (REQ-AUTH-014). A one-value set is
  the 0.x form, byte for byte.
- **Who asks for sets:** `auth.login` with a set (REQ-AUTH-027); the
  approval calls with a set (`beginApproval`, `approve`,
  `requestApproval`); bindings that need two values in one token
  (REQ-AUTH-005).
- **Concurrency:** a call for a member of a set whose acquisition is in
  flight waits for that acquisition instead of starting its own
  (REQ-AUTH-013).

**Rationale:** Firmware 1.3.1 matches scopes exactly and lets one token
carry up to 8 values (OAS 228, 244-251, 263-268): without sets every value
costs a login — 600 000 PBKDF2 rounds plus the device's reply padding — and,
in mobile mode, one phone push per value. X-Wing and HPKE with `ext_kid`
cannot work at all with one value per token (OAS 7197-7198, 7275-7276,
7376-7377, 7507-7508). The device issues a login token's `scope` in the
requested type (OAS 770-772); `ext/token` issues a string for one approved
value and an array for more (OAS 1446-1448), which is why the cache keys
by the normalised set (REQ-AUTH-004). The device seals a set for the app
as the values joined by single spaces (OAS 1342). Modelled on [C-SDK]
2.0.0.

**Acceptance criteria:**
- [x] Unit: the proof for a one-value set has the claims of REQ-AUTH-002 byte
      for byte (`"scope":"keymgmt:gen"`); for the set {`keymgmt:list`,
      `keymgmt:gen`} the claim is `"scope":["keymgmt:list","keymgmt:gen"]`. —
      STEP-M4A-070 (2026-11-29): `tests/unit/scope-sets.test.ts`.
- [x] Unit (substituted `fetch`): `auth.login` with a two-value set performs
      exactly one challenge and one proof; afterwards calls needing either
      member perform no login. — STEP-M4A-070 (2026-11-29):
      `tests/unit/scope-sets.test.ts`.
- [x] Unit: a mobile-mode `approve` with a three-value set sends one
      `ext/request` whose `scope` is the JSON array and one relay submit;
      after approval, calls for each member cause no further approval. —
      STEP-M4A-070 (2026-11-29): `tests/unit/scope-sets.test.ts`.
- [x] Unit: while a set's acquisition is in flight, a concurrent call for one
      of its members causes no second challenge. — STEP-M4A-070 (2026-11-29):
      `tests/unit/scope-sets.test.ts`.
- [x] Live on the local virtual HEM: a login for the set {`keymgmt:list`,
      `keymgmt:search`} is issued a token whose `scope` claim is the array,
      and that one token serves both `keys.list` and `keys.search`. —
      STEP-M4A-070 (2026-11-29): `tests/integration/scopes.test.ts`, run
      20261129T055827Z, hem-playground f475f49, both policy legs: the issued
      `scope` claim was `["keymgmt:list","keymgmt:search"]`; one bearer for
      both calls.
- [ ] (M4B) attended, physical 1.3.1 device: one approval on the real phone
      for a two-value set serves calls for both values, and what the app
      shows for a set is recorded. — STEP-M4B-010, attended run 2026-12-05
      (`tests/attended/mobile-approval-m4.test.ts`, push 6, the rerun after
      the first attempt timed out after 180 s and the user updated the
      Encedo app — user statement 2026-12-05): one approval for
      {`keymgmt:list`, `keymgmt:use:<kid>`}, the token's `scope` claim the
      array of both, served `keys.list` (4 keys) and an HMAC (32 bytes)
      with one approval request in all. What the app showed for the set was
      not recorded and the user does not remember it — that part is carried
      by the user decision of 2026-12-07.
