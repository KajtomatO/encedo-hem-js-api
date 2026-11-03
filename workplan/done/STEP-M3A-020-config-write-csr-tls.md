---
id: STEP-M3A-020
title: Config write, CSR generation, TLS import
milestone: M3A
implements: ["REQ-SYS-012", "REQ-SYS-015", "REQ-SYS-014", "REQ-API-012"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#11-risks--open-questions"]
depends_on: ["STEP-M3A-010"]
evidence:
  commits: ["28cac09"]
  tests: ["verifies: REQ-SYS-012 (tests/unit/system-config-write.test.ts, tests/unit/conformance.test.ts)", "verifies: REQ-SYS-015 (tests/unit/system-config-write.test.ts)", "verifies: REQ-SYS-014 (tests/unit/system-config-write.test.ts)", "verifies: REQ-API-012 (tests/unit/system-config-write.test.ts, tests/unit/conformance.test.ts)"]
  notes: "npm run check on 2026-11-03: 103 files, 2293 tests passed in Node v24.21.0 and headless Chromium (2177 before). Surface snapshot: 31 additions, nothing changed (ConfigUpdate and its 12 settings, ConfigUpdateResult, CsrResult, TlsCertificate, TlsBundle, TlsImportResult, TLS_BUNDLE_KEY_LENGTH, SystemApi.updateConfig/generateCsr/importTls). Three operation descriptions share POST /api/system/config (SYSTEM_CONFIG_WRITE requires updated; SYSTEM_CSR requires csr; SYSTEM_TLS_IMPORT accepts the empty reply of a fresh device), all fresh-optional. Settings are validated as a plain object: a key outside the 12 settings (wipeout, userkey*, tls, gen_csr, hostname, ip, or a wire name) is HemValidationError naming that key with zero fetch calls; an empty update is refused (parameter settings). The 400 body is exposed through the existing error mapping (HemBadRequestError.body). importTls accepts a certificate alone or the full bundle; key must be 113 characters '<b64>.<b64>'; rebootRequired is false on the empty fresh-device reply. The conformance limits test now ignores the status probe of fresh-device operations. ARCHITECTURE.md §11 risk 7: implemented note added; it closes at the M3B gate. REQ-API-012 box 1 ticked (revision 2); boxes 2 and 3 are STEP-M3A-130's. The done commit 24199d5 carried empty evidence by mistake (a templating error); filled in the next commit."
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
