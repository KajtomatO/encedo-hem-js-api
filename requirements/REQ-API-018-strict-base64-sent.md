---
id: REQ-API-018
title: Base64 text sent to the device is strict canonical base64
status: approved
priority: must
revision: 1
source: user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 362-376 encodings, 416-417 strict base64 since 1.2.2)
depends_on: ["REQ-API-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#6-protocol-bindings"]
---

# Base64 text sent to the device is strict canonical base64

Every base64 value the library puts into a request to the device SHALL be
canonical standard base64 with padding, except opaque values it relays
unchanged between the device and the Encedo backend or an authenticator.

**Rationale:** Firmware 1.3.1 accepts base64 input only in the strict form:
standard alphabet, length a multiple of 4, `=` only at the end, unused bits
of the last character zero (`Zh==` is refused), no whitespace; anything
else is 400, or 401 / 406 inside the signed auth JWTs [OAS] 362-372; 1.2.2
also took the URL-safe alphabet and unpadded input [OAS] 416-417. Values
the library encodes itself from bytes are already canonical (REQ-API-004).
The risk is a base64 *string* that comes from a caller or a relay and is
forwarded — for example the ephemeral public key of an approval request —
which the 0.2.1 code checked with the tolerant decoder and sent as given
(its binding rule is REQ-AUTH-014; this requirement is the general one).
Such a value is either re-encoded from its decoded bytes or refused before
sending. Opaque payloads are the exception: JWTs (base64url segments,
[OAS] 373-376) and the check-in reply of the Encedo backend, whose
certificates may carry line breaks [OAS] 367-370, travel unchanged. The
tolerant decoder stays for device output; a strict decoder is used for
caller input. Introduced in M4.

**Acceptance criteria:**
- [ ] The codec has a strict decoder that refuses the URL-safe alphabet,
      missing or misplaced padding, non-zero unused bits (`Zh==`) and
      whitespace; unit tests cover each case and the 256 single-byte values.
- [ ] Every public operation that takes a base64 string bound for the device
      either re-encodes it canonically or raises `HemValidationError` for a
      non-canonical one, with zero `fetch` calls (unit test per operation,
      the approval request's ephemeral key included).
- [ ] A unit test over recorded request bodies of every binding finds no
      base64 field that the strict decoder refuses, the relayed check-in
      reply excepted.
- [ ] Live on the local virtual HEM, whose decoder is strict: the live suite
      runs without a 400 caused by base64 form.
