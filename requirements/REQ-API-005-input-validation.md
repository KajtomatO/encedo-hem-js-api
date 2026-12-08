---
id: REQ-API-005
title: Inputs validated against the documented hard limits before sending
status: verified
priority: must
revision: 11
source: start_point G17; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 104-106 request limits, 377-378 KIDs, 11397-11415 label and description, 5391, 5819, 6091, 6239, 6384, 6524 message sizes); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#2-context--constraints"]
---

# Inputs validated against the documented hard limits before sending

Before sending a request, the library SHALL reject inputs that violate these
limits of the reference: a key id that is not exactly 32 hexadecimal
characters; a label that is not 1 to 64 printable ASCII characters; a
description longer than 128 bytes; a message longer than 2048 bytes (2064
for the ciphertext of decrypt and unwrap); a serialised JSON body longer than
7300 bytes, with more than 128 structural tokens outside strings, or nested
deeper than 8 levels.

**Rationale:** Firmware 1.3.1 limits: KIDs exactly 32 hex characters, either
case [OAS] 377-378; a label 1..64 printable ASCII characters (0x20..0x7E) and
a description at most 128 decoded bytes [OAS] 11397-11415 (1.2.2: 32 and
64); a message 1..2048 bytes for HMAC, sign, encrypt and wrap
[OAS] 5391, 5819, 6091, 6384, and a ciphertext up to 2064 bytes for decrypt
and unwrap [OAS] 6239, 6524; a JSON body at most 7300 bytes (413, connection
closed), at most 128 structural tokens (`{` `[` `,` `:` outside strings) and
8 nesting levels (400) [OAS] 104-106. The device refuses a violation with
400 or 413, or closes the connection; failing early gives the caller a
precise error and spares the device a pointless request [C-SDK]. The
reserved `EXTAID` description prefix and the other per-binding limits
(scope grammar, HKDF context, AAD, upload sizes) belong to the binding
requirements that own those fields; how text limits stated in bytes are
measured is REQ-API-020. Introduced in M1; revised in M4 for firmware 1.3.1
— re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] Each violation of the statement raises `HemValidationError` naming the
      offending parameter, with zero `fetch` calls. — STEP-M4A-150
      (2026-11-29): `tests/unit/conformance.test.ts` (documented limits,
      the 2065-byte decrypt and 2072-byte unwrap ciphertext included),
      `tests/unit/crypto-cipher.test.ts`, `tests/unit/crypto.test.ts`.
- [x] Boundary values are accepted: a 64-character label, a 128-byte
      description, a 2048-byte message, a 2064-byte decrypt / unwrap
      ciphertext, a 7300-byte body, a body with 128 structural tokens, a
      body nested 8 levels; one more of each is refused. — STEP-M4A-150
      (2026-11-29): `tests/unit/conformance.test.ts` (decrypt 2064 sent,
      2065 refused; unwrap 2064 sent, 2072 refused), with the earlier
      vectors of STEP-M4A-040 and STEP-M4A-100.
- [x] A key id given in upper-case hex is accepted and sent in lower case.
- [x] An empty message is rejected for operations where the reference
      requires one.
- [x] (M1B) the device accepts a 32-character label and a 64-byte
      description and returns them unchanged — firmware 1.2.2 record, kept
      as history. 2026-10-09: both came back byte for byte in the listing.
- [x] Live on the local virtual HEM: a key created with a 64-character label
      and a 128-byte description is listed with both unchanged — STEP-M4A-100
      (2026-11-29), run 20261129T084519Z, both policy legs:
      `tests/integration/keys.test.ts`.
- [x] (M4B) the same on the physical 1.3.1 device. — STEP-M4B-010, integration
      run 2026-12-05 (`tests/integration/keys.test.ts`): a key with a
      64-character label and a 128-byte description was listed with both
      unchanged.
