---
id: REQ-SYS-036
title: Attestation bound to a caller nonce
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (standing approval; every non-DIAG operation bound); ref/api/hem-api-1.3.1.yaml (OAS 398-400 new route, 2891-2966 operation, 2895-2903 `genuine` with nonce, 2905-2907 provisioning refuses it, 2909-2914 routing and check order, 8993-9006 `SystemAttestationNonce`, 10736-10743 `genuine`); https://github.com/KajtomatO/encedo-hem-c-api (its nonce attestation, 2.0.0)
depends_on: ["REQ-SYS-018", "REQ-SYS-017", "REQ-AUTH-030", "REQ-API-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Attestation bound to a caller nonce

The library SHALL provide a call for `GET
/api/system/config/attestation/{nonce}` that takes a caller challenge of 32
to 64 bytes and returns the attestation material with a `genuine` token
bound to that challenge.

- **Nonce:** sent in the path as base64url without padding (43..86
  characters) [OAS] 8993-9006; a challenge outside 32..64 bytes raises
  `HemValidationError` before sending.
- **Reply:** as REQ-SYS-018; `genuine` is `<nonce>.<SKID>.<TS>.<SIG>`, the
  nonce exactly as sent, SIG a raw `r || s` P-256 signature over SHA-256 of
  `<nonce>.<SKID>.<TS>` [OAS] 2895-2903, 10736-10743. A `genuine` whose
  first segment is not the sent nonce, or that does not have four non-empty
  segments, raises `HemProtocolError`.
- **Access:** as REQ-SYS-018: any valid token on an initialised device,
  none on one that is not initialised [OAS] 2897.

**Rationale:** The nonce-less token can be replayed;
a verifier that sends its own challenge gets a token that cannot (DEV-474,
new since 1.2.2) [OAS] 398-400, 2895-2899. The device takes the whole path
remainder as the nonce and answers 400 for an invalid one after its 401 and
409 checks [OAS] 2909-2914, so the library validates first. A nonce-bound
token is too long for the provisioning write (REQ-SYS-019) [OAS] 2905-2907;
the TSDoc says so. The [C-SDK] binds the same route and recorded 43- and
86-character nonces giving four-segment tokens on the virtual HEM.
Introduced in M4.

**Acceptance criteria:**
- [x] Unit (substituted `fetch`): 32- and 64-byte challenges are sent as
      43- and 86-character base64url path segments without padding; 31 and
      65 bytes raise `HemValidationError` with no request. — STEP-M4A-230
      (2026-11-29): `tests/unit/system-attestation-token.test.ts`, `tests/unit/conformance.test.ts`.
- [x] Unit: a reply whose `genuine` starts with another nonce, or has three
      segments, raises `HemProtocolError`; a matching reply returns the
      material of REQ-SYS-018. — STEP-M4A-230 (2026-11-29): `tests/unit/system-attestation-token.test.ts`.
- [x] The TSDoc states the token format, the access rule and that the
      provisioning write needs the nonce-less form. — STEP-M4A-230
      (2026-11-29): `tests/unit/attestation-docs.node.test.ts`.
- [x] Live on the local virtual HEM: 32- and 64-byte challenges return
      tokens that start with the sent nonce and have four segments. —
      STEP-M4A-230 (2026-11-29): `tests/integration/attestation-token.test.ts`
      (178 / 221 characters, the SKID of the nonce-less token, SIG 64 bytes
      verifying with the key of `crt`, `crt` required by the test), runs 20261129T194508Z and
      20261129T202103Z (after the review fixes), hem-playground f475f49, both policy legs.
- [x] (M4B) on the physical unit a nonce-bound token is returned; its
      signature verifies with the public key of the returned `crt`. —
      STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/attestation-token.test.ts`): with 32- and 64-byte
      nonces the `genuine` starts with the sent nonce, has four segments and
      the same key id as the nonce-less form, and its 64-byte signature
      verifies with the key of `crt`.
