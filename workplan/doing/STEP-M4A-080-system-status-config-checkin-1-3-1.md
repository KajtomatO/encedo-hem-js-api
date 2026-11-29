---
id: STEP-M4A-080
title: "System status, version, config read and write, check-in, selftest 1.3.1; firmware compatibility check"
milestone: M4A
implements: ["REQ-SYS-001", "REQ-SYS-002", "REQ-SYS-003", "REQ-SYS-004", "REQ-SYS-005", "REQ-SYS-007", "REQ-SYS-008", "REQ-SYS-012", "REQ-SYS-027", "REQ-SYS-033", "REQ-SYS-034", "REQ-TEST-011"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `system.status()`, `version()`, `health()`, `config()`, `updateConfig()`, `selftest()` and the check-in parse and report the 1.3.1 replies; `system.checkFirmware()` tells a caller whether the device runs firmware the library supports; a check-in that locks the device empties the token cache.

**Notes:**
- Status [OAS] 1544-1621 (reply 10008-10135; fields present only in some
  states; `hostname` omitted when `Host` starts with it, 1565-1568; new
  `cc_mode`, `logger`, `defrag`, `keystore`, `tts`). Version
  [OAS] 1622-1698 (`fwv` 10145-10147, release CIDs `fwc`/`blc` when the
  footer has one 1644-1647, `fwk` meaning 10149-10151). Self-test
  [OAS] 1699-1799 (exactly `system:config` 1721-1722; fields
  10191-10246). Check-in GET [OAS] 1800-1871 and POST 1872-2037 (`newcrt`
  replaces the certificate 540-543, 10304-10314; actions with
  `trusted_backend` 1914-1933; a lock `L` regenerates the session key, all
  tokens die 216-221). Config GET [OAS] 2038-2154 (`devid` gone, `policy`
  required 2062-2063, 10325; nonce 15 min single use 2057-2058; a token is
  needed in every state 2048-2049 — not a fresh-device call). Config POST
  [OAS] 2155-2556 (validators; 400/406/409 carry `{"updated":false}`;
  others applied when one validator fails).
- `src/api/system.ts`: `SystemStatus` and `SystemVersion` fields; health
  (REQ-SYS-003) also unhealthy on `keystore: broken` and logger/defrag
  faults; `DeviceConfig.policy`; write validators and the partial-apply
  semantics; selftest fields and scope; check-in status union, `L` →
  token cache emptied (REQ-SYS-034), `W` answered with no reply;
  `checkFirmware()` (REQ-SYS-033): reads `fwv`, refuses below 1.3.0,
  never called automatically. `src/auth/recovery.ts`, `src/relay/checkin.ts`
  docs.
- REQ-TEST-011: live assertions on host name, CIDs and build only when the
  device reported them (`EHEM_TEST_HOSTNAME` optional).
- Unit: reply fixtures from [OAS] examples; health matrix; `checkFirmware`
  vectors; lock check-in drops the cache. Live (integration): status,
  version, health, check-in through `api.encedo.com`, config read with the
  leg's policy, a config write read → change → restore
  (`allow_keysearch`), self-test; (disposable) status before init after a
  wipe.
- Not on the simulator: `fwc`/`blc`, status fault strings, check-in
  actions and `newcrt` (always `ERROR` there), self-test statistics —
  difference-log rows and `(M4B)` boxes of REQ-SYS-001, 002, 003, 005, 008,
  027, 033. Size L.

**Definition of done**
- [ ] New fields parsed; `devid` gone and `policy` read; `checkFirmware()` exported.
- [ ] Config write semantics and check-in lock handling unit-tested.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
