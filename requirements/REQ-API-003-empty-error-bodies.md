---
id: REQ-API-003
title: Error mapping independent of the response body
status: verified
priority: must
revision: 5
source: start_point G15; ref/api/hem-api-1.3.1.yaml (OAS 326-327 response format); ref/api/hem-api-1.2.2.yaml (M1-M3 contract)
depends_on: ["REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#2-context--constraints"]
---

# Error mapping independent of the response body

Error mapping SHALL NOT depend on the presence or format of a response body.

**Rationale:** The device sends error responses with an empty body while
still labelling them as JSON. On firmware 1.3.1 every API reply, errors
included, carries `Content-Type: application/json; charset=utf-8` and an
error body is empty (`Content-Length: 0`) [OAS] 326-327. The listed
exceptions do not change the rule but show why the body must stay
available: some attestation 500 replies carry a short non-JSON tag
(`atecc_1` .. `atecc_6`) still labelled JSON, `defrag/start` 409 carries
the JSON reclaim report, and `POST /api/system/config` 400 / 406 / 409 carry
`{"updated": false}` [OAS] 327. A client that tries to parse every error
body fails with a parse error that hides the real status. The same held on
1.2.2 [YAML]. Introduced in M1; citations refreshed for firmware 1.3.1 in M4
(record-only edit, meaning unchanged).

**Acceptance criteria:**
- [x] Each error status with an empty body and `Content-Type:
      application/json` maps to its error class; no JSON parse exception
      escapes.
- [x] An error response with a non-JSON body maps to its error class, and
      the raw body text is available on the error.
- [x] An error response with a JSON body exposes the parsed body on the
      error.
- [x] (M1B) error responses from the real device are confirmed to have empty
      bodies and to map correctly — 2026-10-09: the 401, 401, 403, 406, 406
      responses of the run all had 0-byte bodies, each labelled
      `Content-Type: application/json`; all mapped by status alone.
