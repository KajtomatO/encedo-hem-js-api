---
id: REQ-AUTH-028
title: Requested scopes checked against the 1.3.1 scope grammar
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (firmware 1.3.x only; standing approval); OAS 263-287, 409-410, 719-726, 734-739, 812-817, 1342, 1377-1379, 9199-9226 (ref/api/hem-api-1.3.1.yaml); https://github.com/KajtomatO/encedo-hem-c-api (client-side scope grammar, 2.0.0)
depends_on: ["REQ-API-005", "REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#53-mobile-approval", "ARCHITECTURE.md#4-public-api--conventions"]
---

# Requested scopes checked against the 1.3.1 scope grammar

Before any request, the library SHALL refuse with `HemValidationError`
every requested scope or scope set that the 1.3.1 scope rules reject.

- **Values** (exact, case-sensitive, at most 44 characters; OAS 9199-9207):
  `auth:ext:pair`, `system:config`, `system:upgrade`, `system:shutdown`,
  `logger:get`, `logger:del`, `keymgmt:list`, `keymgmt:search`,
  `keymgmt:get`, `keymgmt:del`, `keymgmt:gen`, `keymgmt:upd`,
  `keymgmt:imp`, `keymgmt:derive`; `keymgmt:use:` followed by exactly 32
  hexadecimal digits of either case (the key need not exist, OAS 286);
  `storage:disk0` and `storage:disk1`, each optionally followed by `:ro` or
  `:rw`. Everything else is refused: `storage:disk2` (a DEBUG-build value,
  OAS 287, 9206-9207), the x509 scopes (OAS 410), another case, a
  space-separated string, trailing data.
- **Sets** (OAS 265-268, 9209-9226): 1..8 values, no value twice, at most
  one value starting with `storage:`. An empty string or an empty array is
  refused.
- **Where:** every scope that leaves the library passes this check: the
  session's acquisitions (library-chosen and caller-given scopes, passphrase
  and mobile mode), `auth.login`, the approval calls (`requestApproval`,
  `beginApproval`, `approve`) and the scope given to `redeemApproval`.
- **Residual device 400:** a 400 on the proof or on `ext/request` raises
  `HemBadRequestError` whose message names the requested scope.

**Rationale:** Firmware 1.3.1 made the requested scope required and
validated it (OAS 263-268, 409-410); 1.2.2 copied any string and matched it
by prefix, so the library accepted any 1..1023-character text. The device
detects a refused scope at login only after the nonce is consumed (OAS
719-726, 812-817), and every refused login counts toward the device-wide
failure counter that slows every client's login to 1.5 s after more than
three failures (OAS 734-739). The rule is small and deterministic, so the
library checks it locally, as [C-SDK] does. The values the library chooses
for its own bindings are all valid (REQ-AUTH-005); the storage bindings'
disk range is REQ-SYS-030/031's.

**Acceptance criteria:**
- [x] Unit: each of the fourteen fixed names, `keymgmt:use:` with 32
      lower-case, upper-case and mixed-case hex digits, and the six storage
      forms are accepted; `keymgmt:use:` with 31 or 33 digits or a non-hex
      digit, `keymgmt:use:`, `storage:disk2`, `storage:disk1:xx`,
      `storage:disk`, `KEYMGMT:LIST`, `keymgmt:list keymgmt:gen` as one
      string, a 45-character value and `''` are refused. — STEP-M4A-070
      (2026-11-29): `tests/unit/scope.test.ts`.
- [x] Unit: a set of eight distinct valid values with one storage value is
      accepted; nine values, a duplicate, two storage values and `[]` are
      refused. — STEP-M4A-070 (2026-11-29): `tests/unit/scope.test.ts`,
      `tests/unit/conformance.test.ts`.
- [x] Unit (substituted `fetch`): an invalid scope through each entry point
      listed above raises `HemValidationError` naming the offending value,
      with zero requests (no challenge, no relay call). — STEP-M4A-070
      (2026-11-29): `tests/unit/scope-sets.test.ts` (login, requestApproval,
      beginApproval, approve, redeemApproval, a library-chosen scope with and
      without the initialisation probe, a mobile-mode acquisition).
- [x] Unit: a device 400 on the proof raises `HemBadRequestError` whose
      message names the requested scope. — STEP-M4A-070 (2026-11-29):
      `tests/unit/scope-sets.test.ts`; on `ext/request`
      `tests/unit/approval-calls.test.ts`.
- [x] Live on the local virtual HEM: two raw logins built past the check —
      scope `storage:disk2` and a nine-value array — are each refused by the
      device with 400, so the client rule matches the target; a difference is
      recorded in docs/FW-1.3.1-DIFFERENCES.md. — STEP-M4A-070 (2026-11-29):
      `tests/integration/scopes.test.ts`, run 20261129T055827Z, hem-playground
      f475f49, both policy legs: 400 for each; no difference. Physical
      unit, STEP-M4B-050, run 2026-12-08 started by the user's go (5 of 5
      passed; `fwv` `Encedo nGINE FW v1.3.1-DIAG-DEBUG`): the nine-value
      array refused with 400; `storage:disk2` issued a token (not used), as
      a DEBUG build does ([OAS] 287, 9206-9207; difference-log row D-32);
      the refusal by a release build is carried to a release image by the
      user decision of 2026-12-07.
- [x] The TSDoc of `auth.login` and of the approval calls states the grammar
      once and refers to it. — STEP-M4A-070 (2026-11-29): the grammar is
      stated at the exported type `Scope`; `auth.login`, `requestApproval`,
      `redeemApproval`, `beginApproval` and `approve` refer to it.
