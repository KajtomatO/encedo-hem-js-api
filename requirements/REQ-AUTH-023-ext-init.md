---
id: REQ-AUTH-023
title: Mobile-app pairing step 1
status: verified
priority: must
revision: 4
source: start_point §5; https://github.com/KajtomatO/encedo-hem-c-api; user decision 2026-11-29 (firmware 1.3.x only; M3B cancelled); OAS 1058-1131, 9706-9756 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#53-mobile-approval", "ARCHITECTURE.md#6-protocol-bindings"]
---

# Mobile-app pairing step 1

The library SHALL provide a call for `POST /api/auth/ext/init` that takes a
32-byte public key and returns the device's pairing request.

**Rationale:** Pairing a phone starts here. The device requires a user-role
token whose scope contains exactly `auth:ext:pair` (or `system:config`,
which the library does not use) (OAS 1068-1070, 1093). Introduced in M3.
Revision 3 (M4): citations to the 1.3.1 contract; the meaning holds. An
`epk` whose X25519 agreement fails (a low-order point) is now answered with
400 (OAS 1075, 1080-1082), and the call can see a 409 while the device is
busy or in a self-test failure state (OAS 1073); both are documented. The
library always sends the key canonically encoded, as the strict base64 rule
requires (OAS 362-372). The (M3B) box is rewritten for the virtual HEM: the
call stores nothing and needs no phone (user decision 2026-11-29).

**Acceptance criteria:**
- [x] The body is `{epk}`; the scope used is `auth:ext:pair`; the result is
      `{request, eid}`.
- [x] An `epk` that does not decode to 32 bytes raises `HemValidationError`.
- [x] On a mobile-mode client the call fails without sending a push, since
      the device demands the user role [C-SDK].
- [x] Live on the local virtual HEM: the device returns a pairing request for a freshly
      generated key. Rewritten 2026-11-29 from the (M3B) box "attended: the
      device returns a pairing request"; the virtual HEM settles it (M3B
      cancelled, user decision 2026-11-29). — STEP-M4A-200 (2026-11-29): `tests/integration/ext-auth.test.ts`, run 20261129T160017Z, hem-playground f475f49, both policy legs: the request verified with X25519(local key, EID), `aud` the key sent, `iss` the EID, `exp` 24 h ahead; a low-order key → 400.
