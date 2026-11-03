---
id: STEP-M3A-060
title: Firmware and dashboard upload (raw-body requests)
milestone: M3A
implements: ["REQ-SYS-020", "REQ-SYS-023"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#7-transport"]
depends_on: ["STEP-M3A-010"]
evidence:
  commits: []
  tests: []
  notes: null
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
- [ ] Both uploads: method, path, scope, both headers, raw body for bytes,
      `Blob` and stream (Node transport test with a real local server from
      `tests/fixtures/tls`); mass-storage note in the TSDoc.
- [ ] Size and filename limits raise before sending; stream handling
      documented per runtime.
- [ ] Each operation has unit tests asserting method, path, headers, body
      and response mapping (Node 24 and the browser run), and TSDoc stating
      scope and milestone (`Introduced in M3.`).
- [ ] `implements:` and `verifies:` tags exist for the REQs above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      files (revision bumped).
- [ ] `npm run surface:update` adds entries only; `npm run check` passes.
