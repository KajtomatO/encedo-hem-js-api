---
id: STEP-M3A-060
title: Firmware and dashboard upload (raw-body requests)
milestone: M3A
implements: ["REQ-SYS-020", "REQ-SYS-023"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#7-transport"]
depends_on: ["STEP-M3A-010"]
evidence:
  commits: ["2c5d083"]
  tests: ["verifies: REQ-SYS-020 (tests/unit/system-upload.test.ts, tests/unit/conformance.test.ts)", "verifies: REQ-SYS-023 (tests/unit/system-upload.test.ts, tests/unit/conformance.test.ts)"]
  notes: "npm run check on 2026-11-03: 117 files, 2667 tests passed in Node v24.21.0 and headless Chromium (2615 before). Surface snapshot: 9 additions, nothing changed (BodySource, FirmwareFilename, FirmwareUploadOptions, FIRMWARE_FILENAMES, MAX_FIRMWARE_BYTES, MAX_DASHBOARD_BYTES, SystemApi.uploadFirmware/uploadDashboard). Decision, deviating from the step note and open to the user: no runtime streams an upload — a Blob or a ReadableStream is read to the end (bodyBytes in src/transport/transport.ts) before the limit check and the request, because the device needs a Content-Length it recognises (411 otherwise, quirk 18) and a browser's fetch cannot stream a request body to an HTTP/1.1 server; REQ-SYS-020's stream criterion is met by the documentation saying so. Invocation gained rawBody and contentDisposition; invokeRaw skips the JSON size check for raw bodies. Limits before sending: firmware 3 MiB and the two file names (quirk 13), dashboard 16 MiB, both non-empty. Both operations are fresh-optional and mass-storage only. The exported file-name list had to be frozen (client.test guards exported mutables), and the surface snapshot had to be regenerated from the committed baseline after that. The (M3B) boxes stay open."
reopened: []
cancelled: null
---

**Goal:** `client.system.uploadFirmware()` and `client.system.uploadDashboard()` send a raw image or archive given as bytes, a `Blob` or a stream, with the headers the device requires and the limits checked before sending.

**Notes:**
- `POST /api/system/upgrade/upload_fw` and `upload_ui`, scope
  `system:upgrade`, fresh-optional, mass-storage only. Body: the raw
  file, `Content-Type: application/octet-stream`,
  `Content-Disposition: attachment; filename="firmware.bin"` (or
  `firmware.hex`) and `webroot.tar` respectively — not multipart [YAML].
  `Content-Disposition` is already in the allowed header set
  (REQ-NET-009).
- Transport: a raw-body request path next to the JSON one, for
  `Uint8Array`, `Blob` and `ReadableStream<Uint8Array>`. The device needs
  a `Content-Length` it recognises (411 otherwise, §2 and quirk 18), so a
  stream is sent with a caller-given `size` on the Node transport, and
  buffered where the runtime's `fetch` cannot stream a request body (a
  browser); the TSDoc states which runtimes stream. On Node the header
  names keep their exact spelling (REQ-NET-013).
- Limits before sending (`HemValidationError`, zero `fetch` calls):
  firmware larger than 3 MiB or a filename other than the two allowed —
  the device closes the connection without a response in those cases
  (quirk 13); dashboard larger than 16 MiB. For a stream the size given by
  the caller is checked; without one the limit cannot be checked, which the
  TSDoc says.
- Mappings: 406 (body ended early) → `HemOperationFailedError`; 413 →
  `HemPayloadTooLargeError`; 404 → `HemUnsupportedError`.
- No install or check is triggered by an upload (REQ-SYS-022).

**Definition of done**
- [x] Both uploads: method, path, scope, both headers, raw body for bytes,
      `Blob` and stream (Node transport test with a real local server from
      `tests/fixtures/tls`); mass-storage note in the TSDoc.
- [x] Size and filename limits raise before sending; stream handling
      documented per runtime.
- [x] Each operation has unit tests asserting method, path, headers, body
      and response mapping (Node 24 and the browser run), and TSDoc stating
      scope and milestone (`Introduced in M3.`).
- [x] `implements:` and `verifies:` tags exist for the REQs above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      files (revision bumped).
- [x] `npm run surface:update` adds entries only; `npm run check` passes.
