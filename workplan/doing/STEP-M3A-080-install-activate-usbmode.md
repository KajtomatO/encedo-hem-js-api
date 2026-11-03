---
id: STEP-M3A-080
title: Firmware install, dashboard activation, USB mode
milestone: M3A
implements: ["REQ-SYS-022", "REQ-SYS-025", "REQ-SYS-026"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M3A-010"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `client.system.installFirmware()`, `client.system.activateDashboard()` and `client.system.rebootIntoUsbMode()` exist as separate calls; the two that restart the device use the restart semantics of STEP-M3A-010.

**Notes:**
- `GET /api/system/upgrade/install_fw`: restart class, mass-storage only;
  406 (no verified image) → `HemOperationFailedError`; 409 (another
  install) → `HemDeviceStateError`; dedicated method (REQ-API-012), never a
  side effect of upload or check [YAML].
- `GET /api/system/upgrade/install_ui`: answers normally, no restart;
  200 resolves; 406 (no verified dashboard) and 409 (install in progress)
  as above; mass-storage only.
- `GET /api/system/upgrade/usbmode`: restart class; 406 (reboot branch not
  taken) and 409 as above. The reference calls the target USB mass-storage
  mode [YAML], the API doc repo a serial mode for firmware upload [DOC]:
  state both in the TSDoc; the `(M3B)` box records what the device shows.
- All three: scope `system:upgrade`, fresh-optional.
- No orchestration helper (upload → check → install) in this milestone;
  the README shows the sequence instead.

**Definition of done**
- [ ] Each call: method, path, scope, fresh-optional; 406 and 409 mappings;
      install and USB mode resolve on a dropped connection and empty the
      token cache; activation resolves on 200 only.
- [ ] Each operation has unit tests asserting method, path, headers, body
      and response mapping (Node 24 and the browser run), and TSDoc stating
      scope and milestone (`Introduced in M3.`) and the mass-storage note.
- [ ] `implements:` and `verifies:` tags exist for the REQs above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      files (revision bumped).
- [ ] `npm run surface:update` adds entries only; `npm run check` passes.
