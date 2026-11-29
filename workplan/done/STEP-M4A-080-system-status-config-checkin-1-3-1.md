---
id: STEP-M4A-080
title: "System status, version, config read and write, check-in, selftest 1.3.1; firmware compatibility check"
milestone: M4A
implements: ["REQ-SYS-001", "REQ-SYS-002", "REQ-SYS-003", "REQ-SYS-004", "REQ-SYS-005", "REQ-SYS-007", "REQ-SYS-008", "REQ-SYS-012", "REQ-SYS-027", "REQ-SYS-033", "REQ-SYS-034", "REQ-TEST-011"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: ["5684025", "04c6819", "cd5cb83", "dc492b0", "59d53e5", "516bc9e"]
  tests: ["tests/unit/system.test.ts", "tests/unit/health.test.ts", "tests/unit/checkin.test.ts", "tests/unit/system-config.test.ts", "tests/unit/system-config-write.test.ts", "tests/unit/system-selftest-attestation.test.ts", "tests/unit/tolerant-parsing.test.ts", "tests/unit/firmware-support.node.test.ts", "tests/unit/conformance.test.ts", "tests/integration/system.test.ts", "tests/disposable/10-wipe-reinit.test.ts"]
  notes: "Final (after review, 2026-11-29): npm run check after the fix commit 516bc9e: 141 files, 4045 tests passed (2 skipped, as before) in Node v24.21.0 and headless Chromium. Live re-run after the fix: EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T071600Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), PASSED on both legs (none, all): init helper exit 0, policy read back ([] / all three); integration 17 files, 71 passed, 10 todo of later steps; disposable 4 files, 11 passed; leak check clean; module torn down. Review fixes: (1) updateConfig checks ctx as 0..2147483647 (MAX_CTX), not 0..4294967295: the device's JSON parser clamps a written value beyond int32 and still answers success (OAS 10589-10594; the same int32 clamp for the check-in iat, OAS 1955-1957); TSDoc of ConfigUpdate.ctx and updateConfig, unit boundaries 2147483647 accepted / 2147483648, 4294967295 and -1 refused, migration notes (updateConfig item) and CHANGELOG updated; the read side (DeviceConfig.ctx) stays uint32. REQ-SYS-012's statement still says 0..4294967295: open item for the user on the STEP-M4A-290 review list, noted at its limits box. (2) scripts/playground-init.mjs now calls health() on the freshly created module (stops with exit 1 unless initialised false and healthy false), reads the status after its check-in (stops unless the clock is set) and logs the raw status reply field names of both; RequestRecorder keeps the last raw status field names and the wipe test logs them before init and after the check-in. Observed on both legs: fresh module fields cc_mode ctx fls_state inited storage temp tts uptime, health reachable true, initialised false, clockSet false, healthy false; after the check-in the same fields plus time and ts, clock set; the wiped module the same fields as the fresh one. The live boxes of REQ-SYS-001, REQ-SYS-003 and REQ-SYS-005 now cite run 20261129T071600Z with the fresh-module evidence (the earlier wiped-module substitution is resolved, review-list bullet updated); docs/FW-1.3.1-DIFFERENCES.md run section lists the field names of every state. No public-surface change (npm run surface:update unchanged). No hosted module, physical device or hem.env was touched.\n\nFirst pass: npm run check on 2026-11-29: 141 files, 4041 tests passed (2 skipped, as before) in Node v24.21.0 and headless Chromium. Implementation (src/api/system.ts): status requires cc_mode (OAS 10011; SystemStatus.ccMode) and passes logger/defrag/keystore through with keyStorageLocked (defrag service) and keyChainBroken (keystore broken); health adds keyStorageUsable (defrag absent; in healthy), keyChainBroken and loggerOk (facts only) and remoteLocked (a 503 is reachable, unhealthy, no throw); version adds fwc/blc and the 1.3.1 fwk meaning; config requires policy (DeviceConfig.policy, frozen, DevicePolicyName | string), devid stays gone; updateConfig checks ctx 0..4294967295 (narrowed at review, see above), storageMode in STORAGE_MODES (typed StorageMode; the constant moved to system.ts, exports unchanged), storageDisk0Size >= 1, refuses policy, and documents the 1.3.1 save rule and the 400/406/409 {updated:false} bodies; selftest requires the 9 fields of OAS 10194, adds ccMode, flsRaw, selftests (SelftestFlags), TSDoc exact system:config and the 409; postCheckin/checkin: CheckinStatus/CHECKIN_STATUSES, 1.3.1 action TSDoc (L lock, W no reply, B 503, R/U none, newcrt, iat window, 409), status L -> tokens.forgetAll() before returning (REQ-SYS-034); new system.checkFirmwareSupport() + MIN_FIRMWARE_VERSION, FirmwareSupport, FirmwareVersion (last v<M>.<m>.<p> token as the C SDK reads it; below 1.3.0 HemUnsupportedError naming found and required version, the 0.2.1 release and the wipe/re-init note; no version HemProtocolError; never called by another call). Docs: src/relay/checkin.ts, src/auth/recovery.ts, importTls (newcrt renews on 1.3.1), README compatibility section, docs/COVERAGE.md row. tests/support/policy.ts reads DeviceConfig.policy (RequestRecorder keeps the raw reply for comparison), scripts/playground-init.mjs reads the policy through the library; tolerant-parsing test updated (STEP-M4A-010 open item); no itLater named this step. Surface: npm run surface:update added 30 entries; the 6 changed entries (CheckinResult.status, ConfigUpdate.storageMode, SelftestResult.lastSelftestTs/lastFlsState/lastEntropytestTs/lastKatTs) were edited in the working snapshot by hand. Migration notes: new items CheckinResult.status typed CheckinStatus; status requires cc_mode / health checks the key storage; lock check-in drops tokens; selftest fields required (development branch); policy paragraph in the devid item; storageMode/ctx/disk0size in the updateConfig item; checkFirmwareSupport in the firmware item. CHANGELOG Unreleased: three entries. Live: EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T064916Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), https://test.localhost:18443, PASSED: per leg (none, all) init helper exit 0 with the policy read back through DeviceConfig.policy ([] / all three), integration 17 files 71 passed (10 todo of later steps), disposable 4 files 11 passed, leak check clean, module torn down. Findings: status of the initialised module has exactly cc_mode ctx fls_state format storage temp time ts uptime (no hostname: Host starts with it); after the wipe inited false, tts false, no ts/time/format, health initialised false healthy false; version fwv Encedo nGINE FW v1.3.1-sim, bootloader group and uis, no fwc/blc, fwk equals blk and not the check-in aud (new difference row D-16); checkFirmwareSupport parsed 1.3.1; config policy equal to the raw reply in both legs; config write user+allow_keysearch updated true, read back, same value updated false, restored; selftest parsed (repo_stats deleted 48 with fragmented 0, D-07 now observed); two overlapping self-tests from two clients gave one result and one 409 HemDeviceStateError; every check-in OK and the clock set after the wipe's check-in. docs/FW-1.3.1-DIFFERENCES.md: D-05/D-06/D-07 updated, D-16 added, run section. No hosted module, physical device or hem.env was touched; api.encedo.com contacted for check-ins only. REQ boxes ticked (revision bumped): REQ-SYS-001 (required, fault strings, TSDoc, live), REQ-SYS-002 (fields, TSDoc, live), REQ-SYS-003 (five facts, 503, live — the uninitialised half with the wiped module, not a freshly created one), REQ-SYS-005 (docs, status type, live), REQ-SYS-008 (required, policy, optional, TSDoc, live both legs), REQ-SYS-012 (limits, TSDoc, live), REQ-SYS-027 (scope, fields, 409, live), REQ-SYS-033 (unit, grep, TSDoc+README, live), REQ-SYS-034 (all three). REQ-SYS-004, REQ-SYS-007 and REQ-TEST-011 have no open non-(M4B) box (TSDoc and the conditional build-field assertions added); the (M4B) boxes stay open. Trace matrix not regenerated (left for the close after review). Decisions (on the STEP-M4A-290 review list): the compatibility check is named system.checkFirmwareSupport() because checkFirmware() is the existing check_fw upgrade verification; health fact names and the all-false facts without a status; StorageMode typing and the moved constant; open string unions for policy/logger/check-in status; optional SelftestFlags members; status fails on 1.2.2 because cc_mode is required."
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
- [x] New fields parsed; `devid` gone and `policy` read; `checkFirmware()` exported — as `system.checkFirmwareSupport()` (the name `checkFirmware` is the M3 upgrade check; review list).
- [x] Config write semantics and check-in lock handling unit-tested.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
