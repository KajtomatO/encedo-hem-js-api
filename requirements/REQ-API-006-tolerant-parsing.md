---
id: REQ-API-006
title: Tolerant parsing of success responses
status: verified
priority: must
revision: 4
source: ARCHITECTURE.md §6; ref/api/hem-api-1.3.1.yaml (OAS 85-86 unknown fields; the `required` lists of the reply schemas)
depends_on: ["REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Tolerant parsing of success responses

A success response SHALL be accepted when, and only when, it contains every
field the reference marks as required for that operation, regardless of any
additional fields.

**Rationale:** Firmware newer than this library can add fields, and that
must not break callers. A missing required field, on the other hand, means
the reply is not what the binding expects and has to be reported rather than
turned into `undefined` values. Since M4 "the reference" is the firmware
1.3.1 description [OAS], whose reply schemas carry the `required` lists;
the device itself ignores unknown request fields the same way [OAS] 85-86.
Where the local virtual HEM omits a field the OpenAPI file marks as
required, that is a difference of the test vehicle, logged in
`docs/FW-1.3.1-DIFFERENCES.md` and settled on the physical device, not a
reason to relax this rule. Introduced in M1; citation refreshed for
firmware 1.3.1 in M4 (record-only edit, meaning unchanged).

**Acceptance criteria:**
- [x] A response with unknown extra fields is accepted.
- [x] A response missing a required field raises `HemProtocolError` naming
      the field.
- [x] A 2xx body that is not valid JSON, for an operation that returns JSON,
      raises `HemProtocolError`.
- [x] A 200 response with an empty body is accepted by operations whose
      success response is documented as empty.
