---
id: REQ-API-018
title: Base64 text sent to the device is strict canonical base64
status: approved
priority: must
revision: 3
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
- [x] The codec has a strict decoder that refuses the URL-safe alphabet,
      missing or misplaced padding, non-zero unused bits (`Zh==`) and
      whitespace; unit tests cover each case and the 256 single-byte values
      — STEP-M4A-040 (2026-11-29): `strictBase64ToBytes` in
      `src/codec/base64.ts`; `tests/unit/codec.test.ts` (also the empty
      string, CR LF, tab, every canonical length to 256 and every unused bit
      of each single-byte value).
- [x] Every public operation that takes a base64 string bound for the device
      either re-encodes it canonically or raises `HemValidationError` for a
      non-canonical one, with zero `fetch` calls (unit test per operation,
      the approval request's ephemeral key included) — STEP-M4A-040
      (2026-11-29): two such strings exist. The approval `epk` is refused by
      `auth.requestApproval` and, from the relay, by `auth.beginApproval`
      (`tests/unit/conformance.test.ts`, `tests/unit/approval-engine.test.ts`).
      The `key` of a `system.importTls` bundle (`"<IV>.<ciphertext>"`,
      OAS 10440-10447) has each segment decoded strictly (16-byte IV, 64-byte
      ciphertext) and is refused otherwise (`tests/unit/system-config-write.test.ts`,
      the conformance LIMITS rows). The pairing relay's key and `pid` are
      re-encoded from their bytes. The other strings sent are JWTs, the
      device's own `genuine` token passed back unchanged, or relayed backend
      values.
- [x] A unit test over recorded request bodies of every binding finds no
      base64 field that the strict decoder refuses, the relayed check-in
      reply excepted — STEP-M4A-040 (2026-11-29): `tests/unit/conformance.test.ts`
      "base64 in request bodies" walks every operation and the optional
      fields; every string field must be classified as base64, dotted
      base64 (the TLS bundle `key`, each segment decoded strictly) or text,
      so a new binding's field is checked too. The TLS-recovery bundle, relayed
      from the Encedo backend like the check-in reply, is the other
      exception.
- [x] Live on the local virtual HEM, whose decoder is strict: the live suite
      runs without a 400 caused by base64 form. — STEP-M4A-060 (2026-11-29, handed over by STEP-M4A-040): baseline run 20261129T045940Z, hem-playground f475f49, both policy legs: no `HemValidationError` in any log; every 400 in the logs is a deliberate probe (an AES256 algorithm on an AES128 key, an uncompressed P-384 peer, two derive targets the device does not take, a signature with an ECDH-only key), none caused by base64 form.
