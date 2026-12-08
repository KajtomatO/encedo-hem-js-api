---
id: REQ-SYS-011
title: Audit-log download as raw content
status: verified
priority: must
revision: 7
source: start_point §4; start_point M2.3; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 442 format v2, 514-523 new audit entries, 8229-8336 operation, 8235-8237 current file, 8239-8261 line format, chain and keys, 8293-8303 build, route, access and reply headers, 8325-8333 statuses, 9078-9085 `LoggerFileId`); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-011"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Audit-log download as raw content

The library SHALL provide a call for `GET /api/logger/{file}` that returns
the content of one audit-log file exactly as the device sent it.

**Rationale:** Parsing log lines and verifying the integrity chain are the
caller's job. Firmware 1.3.1 writes format v2: a `# <firmware name>` line,
then CRLF-terminated lines `<seq>|<ts>|<type>|<result>|<subject>|<data>|<sig>`,
each signed (Ed25519) with a per-file key that a header line certifies with
the device log key of REQ-SYS-009; the per-file key rotates at every
power-up and UTC day change, and each file verifies on its own
[OAS] 442, 8239-8261. The signatures cover the exact line bytes, so the
library must not re-encode or parse them. The file of the current session
is open for writing and answers 409 (was 406); 409 also means not
initialised or busy; another id shape is 400; 404 is an unknown file or the
EPA build [OAS] 8235-8237, 8325-8329. An I/O error can cut the body short of
the announced `Content-Length` [OAS] 8299-8303; a verifier would then see a
silently truncated file, so the library reports it. The [C-SDK] returns the
body verbatim too and found the open file to be 409 on 1.3.1. Introduced in
M2; revised in M4 for firmware 1.3.1 — re-approved: user decision
2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The scope used is `logger:get` — `logger.download(fileId)`,
      STEP-M2A-070 (2026-10-27).
- [x] The result gives the body bytes unmodified and offers a text view of
      them; no line is parsed — `LogFile { id, bytes, contentType?, text() }`
      through the new raw-response path `invokeRaw` of the binding core.
- [x] A file id that is not 8 hex characters raises `HemValidationError`
      (upper-case ids are accepted and sent in lower case).
- [x] A 409 (the current session's file, not initialised or busy) raises
      `HemDeviceStateError`; the 1.2.2 mapping of 406 is gone from the TSDoc
      — STEP-M4A-020 (2026-11-29): TSDoc of `logger.download`,
      `tests/unit/logger.test.ts`, `tests/unit/status-mapping.test.ts`.
- [x] A body shorter than the `Content-Length` the device announced raises
      `HemProtocolError` instead of returning a truncated file (unit test) —
      STEP-M4A-210 (2026-11-29): `tests/unit/logger.test.ts` (a short body from a
      substituted fetch; no check without `Content-Length` or with a content coding) and
      `tests/unit/logger-cut-body.node.test.ts` (a loopback server that cuts the body,
      through the built-in node:https transport and Node's fetch: the dropped connection,
      a `HemUnreachableError` with status 200, becomes `HemProtocolError` with it as cause).
- [x] The documentation states that the operation needs mass-storage
      hardware — TSDoc of `logger.download`, checked by the operation-docs
      test.
- [x] The TSDoc describes format v2 in one paragraph with the OAS lines and
      states that verification is the caller's — STEP-M4A-210 (2026-11-29): TSDoc of
      `logger.download`, `tests/unit/logger-storage-docs.node.test.ts`.
- [x] (M2B) a log file is downloaded from the test device; its content type
      and a sample of its format are recorded — firmware 1.2.2 record, kept
      as history. Live 2026-10-27 (STEP-M2B-060): the newest id (the
      current boot) → 406, as the reference said for the file being
      written; the previous file: `text/plain`, 10329 bytes, 162
      CRLF-terminated lines; line 1 is a `#` banner with the firmware name,
      then pipe-delimited records (`seq|…|…|…|base64url…`). An unknown id →
      `HemUnsupportedError` with status 404 and both causes named.
- [x] Live on the local virtual HEM: a downloadable file (from `logger.list`)
      is returned with a first line starting `# ` and a v2 header line; the
      `current` file raises `HemDeviceStateError`; the line terminator used
      is recorded in `docs/FW-1.3.1-DIFFERENCES.md` — STEP-M4A-210 (2026-11-29), run 20261129T170349Z, both legs:
      `text/plain`, `# Encedo nGINE FW v1.3.1-sim`, a v2 header certified by
      the logger key and every line signed (checked in the test); the
      current file 409; LF line ends (D-23)
      (`tests/integration/config-logger.test.ts`).
- [x] (M4B) a log file of the physical unit on 1.3.1 is downloaded; its v2
      header and line terminators are recorded. — STEP-M4B-010, integration
      run 2026-12-05 (`tests/integration/config-logger.test.ts`): 13 402
      bytes, `text/plain`, 94 lines terminated by CRLF; a `# Encedo nGINE FW
      v1.3.1-DIAG-DEBUG` line, then the v2 header certified by the logger key;
      all 93 lines signed, no sequence gap; the current file 409.
