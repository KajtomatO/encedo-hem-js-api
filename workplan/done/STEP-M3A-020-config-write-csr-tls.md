---
id: STEP-M3A-020
title: Config write, CSR generation, TLS import
milestone: M3A
implements: ["REQ-SYS-012", "REQ-SYS-015", "REQ-SYS-014", "REQ-API-012"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#11-risks--open-questions"]
depends_on: ["STEP-M3A-010"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `client.system.updateConfig()`, `client.system.generateCsr()` and `client.system.importTls()` cover the general, CSR and TLS uses of `POST /api/system/config`; the general call cannot send `wipeout` or any other dangerous field.

**Notes:**
- Endpoint `POST /api/system/config`, scope `system:config` (prefix match,
  roles U and M), fresh-optional: on a factory-fresh device the body must
  be a `tls` object and no token is needed [YAML]. Not TLS-only: a device
  without TLS material serves only plain HTTP (REQ-SYS-014).
- **General settings** (`updateConfig`): `user` (max 32), `email`,
  `origin`, `trusted_ts`, `trusted_backend`, `allow_keysearch`, `ctx`,
  `http_option_hsts`, `http_option_dosprot_mode` (0–4), and on mass-storage
  hardware `dnsd`, `storage_mode`, `storage_disk0size`. `hostname` and `ip`
  are not settable after provisioning [YAML] and are not in the type. Only
  the given settings are sent. The input is checked as a plain object: any
  key outside the list — `wipeout`, `userkey*`, `tls`, `gen_csr` included —
  raises `HemValidationError` before sending (REQ-API-012). Result
  `{ updated, rebootRequired? }`. A 400 whose body parses as JSON exposes
  that body on `HemBadRequestError` (the reference says it has the shape of
  the success response). TSDoc warns that `storage_disk0size` reformats
  the storage.
- **CSR** (`generateCsr`): body `{ gen_csr: true }`; result `{ csr,
  genuine? }`; a 200 without `csr` is `HemProtocolError`. No parameter
  allows TLS material, since the device ignores `gen_csr` then [YAML].
- **TLS import** (`importTls`): `{ crt }` → body `{ tls: { crt } }`;
  `{ emp, key, crt }` → `{ tls: { emp, key, crt } }`; `key` is the
  `"<b64 IV>.<b64 AES-256-CBC>"` string of exactly 113 characters [YAML];
  `crt` and `emp` are bytes. Result `{ rebootRequired }` (the reference
  sends `reboot_required: true` after an import). Works on an `http:`
  client and bare on a fresh device. This is the working path for
  certificate renewal (quirk 16); record the resolution of §11 risk 7 in
  `ARCHITECTURE.md` at this step.
- Bump REQ-API-012's revision when ticking its first box; its other two
  boxes close in STEP-M3A-130.

**Definition of done**
- [x] `updateConfig`: only the given settings in the body; unknown keys and
      `wipeout` raise `HemValidationError` with zero `fetch` calls; result
      and 400-body mapping as above; `storage_disk0size` warning in TSDoc.
- [x] `generateCsr`: `{gen_csr: true}` only; `csr` required in the reply.
- [x] `importTls`: both body shapes; `key` length checked; works over
      `http:`; no token on an uninitialised device; `rebootRequired` in the
      result.
- [x] Each operation has unit tests asserting method, path, headers, body
      and response mapping (Node 24 and the browser run), and TSDoc stating
      scope and milestone (`Introduced in M3.`).
- [x] `implements:` and `verifies:` tags exist for the REQs above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      files (revision bumped); §11 risk 7 updated.
- [x] `npm run surface:update` adds entries only; `npm run check` passes.
