---
id: REQ-AUTH-030
title: Operations that accept any valid token
status: verified
priority: must
revision: 7
source: user decision 2026-11-29 (firmware 1.3.x only; every non-DIAG operation bound; standing approval); OAS 252-257, 616, 6886-6889 (ref/api/hem-api-1.3.1.yaml); https://github.com/KajtomatO/encedo-hem-c-api (any-token rule, 2.0.0); ARCHITECTURE.md §6 quirk 20
depends_on: ["REQ-AUTH-004", "REQ-AUTH-005", "REQ-AUTH-008"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#6-protocol-bindings"]
---

# Operations that accept any valid token

For an operation that needs a valid token but no particular scope, the
session SHALL send the most recently obtained unexpired cached token, or,
when none is cached, a token for `keymgmt:list` obtained through the normal
acquisition.

- **Operations** (OAS 252-257, 616): `GET /api/crypto/random[/<n>]`,
  `POST /api/crypto/hpke/seal` to a `pubkey` recipient,
  `GET /api/system/config/attestation[/<nonce>]`, and
  `POST /api/system/config/attestation` without `kid`. Their bindings
  declare "any token" instead of a scope.
- **401:** a 401 on the reused token drops that entry, a new token for
  that entry's scope set is obtained, and the call is repeated exactly once
  (REQ-AUTH-008). No other cached token is tried: a 401 on an unexpired
  token means the per-boot session key changed, which invalidates every
  token obtained before it (OAS 216-221).
- **Not covered here:** the uninitialised device, where `crypto/random`
  needs no token at all (OAS 6886-6889), is REQ-SYS-017's mechanism;
  `hpke/seal` refusing a master token (OAS 256-257) is the device's 403.

**Rationale:** Reusing any cached token costs no extra login and no phone
approval. `keymgmt:list` is chosen for the fallback because it grants only
read-only key listing and search (OAS 278) and the Encedo app knows it,
whereas it showed `keymgmt:search` as unknown (quirk 20, ARCHITECTURE.md §6,
observed 2026-10-12; on 2026-12-08 the push reached the app, whose history
lists it as `keymgmt:search` (user statement 2026-12-08), and timed out
unanswered, approve or reject not observed; quirk 20 closed as resolved on
that observation by the user decision of 2026-12-09, REQ-AUTH-018);
[C-SDK] uses `keymgmt:search` for the same rule. The choice of
`keymgmt:list` is Claude's under the standing approval (user decision
2026-11-29 (standing approval)), on the STEP-M4A-290 review list.

**Acceptance criteria:**
- [x] Unit (substituted `fetch`): with a `keymgmt:use:<kid>` token cached, an
      any-token operation sends that token and performs no login. —
      STEP-M4A-070 (2026-11-29): `tests/unit/scope-sets.test.ts`.
- [x] Unit: with two unexpired tokens cached, the most recently obtained one
      is sent. — STEP-M4A-070 (2026-11-29): `tests/unit/scope-sets.test.ts`.
- [x] Unit: with an empty cache, one login for `keymgmt:list` is performed and
      its token is sent; a second any-token call performs no login. —
      STEP-M4A-070 (2026-11-29): `tests/unit/scope-sets.test.ts`.
- [x] Unit: a 401 on the reused token drops it, one new token for that
      entry's scope set is obtained, and the call is repeated once with it;
      with two cached tokens both rejected after a simulated reboot there is
      exactly one new acquisition and the call succeeds. — STEP-M4A-070
      (2026-11-29): `tests/unit/scope-sets.test.ts`.
- [x] Unit: the scope table of REQ-AUTH-005 lists these four operations as
      "any token". — STEP-M4A-230 (2026-11-29): `tests/unit/conformance.test.ts`
      ("declares \"any token\" for exactly the operations that take any valid
      token": both random paths, the HPKE seal to a `pubkey`, the attestation
      GET with and without a nonce and the attestation token without `kid`;
      every other description is checked not to), with the scopes of the
      ARCHITECTURE.md §6 table (`keymgmt:list` after an empty cache).
- [x] Live on the local virtual HEM: `crypto.random` on an initialised module succeeds
      using the token of a preceding key operation, with no extra login. — STEP-M4A-170 (2026-11-29): `tests/integration/random-kdf-otp.test.ts` (after `crypto.hmac` with `keymgmt:use:<kid>`: no login, the same bearer for 32 and 8192 bytes) and `tests/integration/scopes.test.ts` (after `keys.list`), run 20261129T133248Z, hem-playground f475f49, both policy legs.
