---
id: REQ-API-004
title: Binary values exchanged as byte arrays
status: needs-reverify
priority: must
revision: 8
source: start_point G18; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 360-378 encodings, 9697, 10696, 10723 CSRs)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions"]
---

# Binary values exchanged as byte arrays

Public operations SHALL accept and return binary values as `Uint8Array`,
performing all base64, base64url and hexadecimal conversion internally.

**Rationale:** The device speaks base64 for payloads and hex for key ids.
On firmware 1.3.1 binary values in JSON are classic padded base64, strict on
input, and the device emits padded standard base64 without line breaks
[OAS] 362-372; base64url without padding is used only inside JWT segments,
for the optional nonce path segments (`/api/system/config/attestation/<nonce>`,
`/api/logger/key/<nonce>`) and in audit-log line fields [OAS] 373-376; KIDs
are 32 hex characters, accepted in either case and emitted in lower case
[OAS] 377-378. Leaving the conversion to callers invites alphabet and
padding mistakes, and `Uint8Array` is the one binary type both Node and
browsers share. The CSRs that 1.3.1 returns (provisioning `gen_csr`, the
configuration write with `gen_csr`, attestation) are base64 DER PKCS#10,
not PEM text [OAS] 9697, 10696, 10723, so they are binary values under this
rule; 0.2.1 returned them as strings, a breaking change the migration notes
list (REQ-API-016). Strictness of base64 strings the library forwards is
REQ-API-018. Introduced in M1; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] Codec round-trip unit tests cover standard base64 with padding,
      base64url without padding and lowercase hex, including the empty input
      and all 256 byte values.
- [x] Binary values are sent to the device in JSON request bodies as
      standard base64 with padding.
- [x] Binary values sent in a path segment (the attestation and logger-key
      nonces) are encoded as base64url without padding ([OAS] 373-376),
      checked by a unit test on the request URL. Logger-key nonce done —
      STEP-M4A-210 (2026-11-29): `logger.keyChallenge`, `tests/unit/logger.test.ts`; the
      attestation nonce — STEP-M4A-230 (2026-11-29): `system.attestation({ nonce })`,
      `tests/unit/system-attestation-token.test.ts` (32 and 64 bytes of 0xfb: `-` and `_`,
      no `=`), `tests/unit/conformance.test.ts`.
- [x] Binary values received from the device are decoded whether they use
      the standard or the URL-safe alphabet, with or without padding.
- [ ] No public operation takes or returns base64 text for a binary value,
      the CSR fields of provisioning, CSR generation and attestation
      included ([OAS] 9697, 10696, 10723). Key ids (hex strings) and opaque
      tokens (JWT strings) are text by nature and are the stated
      exceptions. — STEP-M4A-220 (2026-11-29), done: `CsrResult.csr` and `AttestationMaterial.csr`
      are `Uint8Array` (`ProvisionResult.csr` since STEP-M4A-050), the EPA
      bootstrap takes and returns bytes; `tests/unit/system-config-write.test.ts`,
      `tests/unit/system-selftest-attestation.test.ts`, `tests/unit/epa-bootstrap.test.ts`.
      STEP-M4A-230 (2026-11-29): the signed attestation token returns the
      binary claims as bytes (`payload.nonce`, `key.pubkey.primary` /
      `derived`, `key.descr`, `pop.signature` / `mac` / `export`) and the
      signature as bytes; the compact JWS itself is the stated JWT exception
      (`tests/unit/system-attestation-token.test.ts`).
      Open: the `genuine` attestation tokens, the TLS bundle `key`
      string `<base64 IV>.<base64 ciphertext>` and the attestation token's
      header `jwk` (a JSON Web Key whose `x` / `y` are base64url, kept in
      the form `crypto.subtle.importKey('jwk', …)` takes) stay text, as the
      Encedo tooling and RFC 7517 issue them. They are not among the stated exceptions; the
      user decides whether to accept them as opaque tokens or to revise the
      wording (STEP-M4A-290 review list).
- [x] The codec uses no `Buffer` or other Node-only API (it passes in the
      browser run of REQ-TEST-002).
