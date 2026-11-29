---
id: REQ-AUTH-025
title: Proof that the device holds its identity key
status: verified
priority: must
revision: 4
source: start_point §5; user decision 2026-11-29 (firmware 1.3.x only; M3B cancelled); OAS 1233-1296, 9706-9714, 9827-9842 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#53-mobile-approval", "ARCHITECTURE.md#6-protocol-bindings"]
---

# Proof that the device holds its identity key

The library SHALL provide a call for `POST /api/auth/ext/mac` that takes a
32-byte public key and returns the device's nonce, MAC and identity key.

**Rationale:** The MAC is HMAC-SHA256 over the nonce, keyed with the ECDH
secret between the device identity key and the supplied key (OAS
1233-1241); whoever holds the matching private key can check that the
device is the one it claims to be. Introduced in M3. Revision 3 (M4):
citations to the 1.3.1 contract; the meaning holds. Access is a user-role
token whose scope contains exactly `auth:ext:pair` (OAS 1243-1244); a
low-order key is answered with 500 (OAS 1292-1294), which is documented.
The (M3B) box is rewritten for the virtual HEM: the call stores nothing and
needs no phone (user decision 2026-11-29).

**Acceptance criteria:**
- [x] The body is `{epk}`; the scope used is `auth:ext:pair`; the result
      contains `nonce`, `mac` and `eid` as bytes.
- [x] An `epk` that does not decode to 32 bytes raises `HemValidationError`.
- [x] Live on the local virtual HEM: the device's reply verifies against a
      locally generated key pair (HMAC-SHA256 over `nonce`, keyed with
      X25519(local private key, `eid`)). Rewritten 2026-11-29 from the
      (M3B) box "the device's reply verifies against a locally generated key
      pair"; the virtual HEM settles it (M3B cancelled, user decision
      2026-11-29). — STEP-M4A-200 (2026-11-29): `tests/integration/ext-auth.test.ts`, run 20261129T160017Z, hem-playground f475f49, both policy legs; a low-order key → 400 where the reference says 500 (D-21).
