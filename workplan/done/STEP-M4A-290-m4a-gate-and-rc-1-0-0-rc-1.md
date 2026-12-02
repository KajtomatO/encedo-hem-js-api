---
id: STEP-M4A-290
title: "M4A gate and release candidate 1.0.0-rc.1"
milestone: M4A
implements: ["REQ-API-015", "REQ-API-016", "REQ-API-017", "REQ-BUILD-006", "REQ-BUILD-007", "REQ-BUILD-008", "REQ-TEST-001", "REQ-TEST-007", "REQ-TEST-014"]
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones", "ARCHITECTURE.md#101-m4-decomposition-record", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M4A-010", "STEP-M4A-020", "STEP-M4A-030", "STEP-M4A-040", "STEP-M4A-050", "STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-080", "STEP-M4A-090", "STEP-M4A-100", "STEP-M4A-110", "STEP-M4A-120", "STEP-M4A-130", "STEP-M4A-140", "STEP-M4A-150", "STEP-M4A-160", "STEP-M4A-170", "STEP-M4A-180", "STEP-M4A-190", "STEP-M4A-200", "STEP-M4A-210", "STEP-M4A-220", "STEP-M4A-230", "STEP-M4A-240", "STEP-M4A-250", "STEP-M4A-260", "STEP-M4A-270", "STEP-M4A-280"]
evidence:
  commits: ["87b6cdc", "71a4296", "061df80", "d904a09", "6b55edd", "791813a", "1b32499", "c82c3ce", "444227a", "0b8d730"]
  tests: ["verifies: REQ-AUTH-013 (tests/unit/scope-sets.test.ts 'overlapping sets', made order-independent)", "verifies: REQ-API-015 (tests/unit/surface.node.test.ts: FROZEN_SNAPSHOT tests/surface/public-api-1.0.0.txt, new test 'keeps the frozen 1.0.0 snapshot as committed at 1.0.0-rc.1' with its SHA-256; tests/unit/surface.test.ts)", "verifies: REQ-API-016 (tests/unit/migration-notes.node.test.ts against the 1.0.0-rc.1 build)", "verifies: REQ-API-017 (tests/unit/coverage-doc.node.test.ts, no pending row)", "verifies: REQ-BUILD-006, REQ-BUILD-007 (tests/unit/pack-install.node.test.ts packs 1.0.0-rc.1; tests/unit/release.node.test.ts)", "verifies: REQ-BUILD-008 (tests/unit/live-workflow.node.test.ts)", "verifies: REQ-TEST-001 (npm run check: 183 files, 7290 passed, 2 skipped, Node 24 and headless Chromium)", "live: REQ-TEST-007, REQ-TEST-014 (scripts/live-local.sh --policy both, run 20261130T025205Z on 061df80; final run 20261130T032432Z on 791813a)"]
  notes: "Gate 2026-11-30 on 061df80 (package.json 1.0.0-rc.1). (1) Flake before the gate: tests/unit/scope-sets.test.ts 'overlapping sets' asserted the order of two concurrent logins ([keymgmt:list] then the set). Root cause: a timing assumption of the test, not a race in src/auth/session.ts — the two acquisitions are independent by design (REQ-AUTH-013: the set is not covered by the keymgmt:list acquisition in flight), both wait for the one PBKDF2 derivation, then each signs its proof with Web Crypto (X25519 + HMAC, completed off the main thread), so which POST /api/auth/token reaches the fake first is not defined. Reproduced in one process: 1 of 40 iterations reversed without load, 5 of 100 under six CPU-bound processes on 4 cores; Chromium 0 of 30. Fix 71a4296: the two logins in any order, exactly two challenges, and both keymgmt:list calls carry the keymgmt:list token (the second joined the first acquisition). Proof: the 100-iteration in-process loop under load passed the new assertions (5 reversed orders among them); the file 50x in a loop in Node under six CPU burners: 50/50 green; 10x in Chromium under the same load: 10/10 green; then the full npm run check green. (2) npm run check (build + typecheck + Node v24.21.0 + headless Chromium) on the freeze tree: 183 files, 7290 passed, 2 skipped. (3) Surface: on the rc build npm run surface:update left tests/surface/public-api.txt byte-identical (1004 entries), both surface checks green; 061df80 commits tests/surface/public-api-1.0.0.txt (copy, SHA-256 8f8f6879437d027c8eed80e2c914a1573327956ac8a52bfce4e1cce1fdff91ce, pinned by a new test) and sets FROZEN_SNAPSHOT and the version in the same commit. Negative runs against the real frozen file (all restored): AES_BLOCK_BYTES 16->17 in src with the working snapshot hand-edited -> fails 'frozen at 1.0.0, changed: AES_BLOCK_BYTES'; the export removed from src/index.ts and the working snapshot -> fails 'frozen at 1.0.0, removed: AES_BLOCK_BYTES'; the frozen file edited -> fails the SHA-256 test; a new export ZZ_FREEZE_PROBE + surface:update -> 5/5 pass. History check for REQ-API-015 box 2: the surface test built and run at each of the 52 M4A commits that changed its inputs (153b0ec..061df80, own worktree): 48 green, 4 red (b5e06f5 STEP-M4A-180, bfa6d33 STEP-M4A-190, d7edcf8 and 87bf378 STEP-M4A-210: new exports, snapshot updated in the next commit of the step; d7edcf8 also failed to build); every step's last commit green — box left open with the finding (review list). Migration notes re-checked against the rc build: notes-vs-surface, changed-outcome, upgrade-path and link tests pass; no surface change at the gate, so no new item. (4) Live gate run 20261130T025205Z: EHEM_PLAYGROUND_SOURCE=<local hem-playground clone> npm run live:local -- --policy both on 061df80; hem-playground f475f49f0d85c915977a7e0544720f994b75ea17 (2026-11-26; manager 171dde8, manager/sdk 612d14c), https://test.localhost:18443, Compose project hem-js, fwv 'Encedo nGINE FW v1.3.1-sim', hwv 'PPA rev 2.2'; images caddy:2.10-alpine 4c6e91c6ed0e, redis:7.4-alpine 7f7d30b7fdd0, hem-js-playground:latest c4fbe9655ed8 (leg none) / e8a87e51f935 (leg all, rebuilt). Leg none: init exit 0, policy read back [] (requested []), second init refused (exit 1), integration 26 files / 170 passed, disposable 12 files / 42 passed, 2 skipped (D-25, D-27), leak check clean (5 logs, both passphrases), down with no container or volume left, 377 s. Leg all: policy read back [raw_ecdh_enabled, pubkey_in_search, pubkey_in_list] as requested, the same counts, leak check clean, down clean, 379 s. Run PASSED; no test todo (itLater has no caller left). The commits d904a09 and 6b55edd change only records (REQs, ARCHITECTURE.md, this step), no code, test or package content; 791813a (review fix, see (9)) changes the package.json note. No *.playground.ence.do, my.ence.do or physical device was contacted; api.encedo.com only through the harness; no hem.env read. (5) Other gate checks: docs/COVERAGE.md has no pending row (coverage test green); .github/workflows/live.yml present (REQ-BUILD-008 test green); tag scan over the 150 REQs of the M4A steps: every one has a verifies: tag; two had no implements: tag — REQ-API-016 (now on the README link) and REQ-TEST-009 (now on the disposable URL guard, tests/support/target-guard.ts). (6) Release: CHANGELOG entry '1.0.0 — release candidate 1.0.0-rc.1 (2026-11-30)' (one 1.0.0 entry, no separate rc entry — review list), preamble names the M4A-gate exception; README status names 1.0.0-rc.1 and the frozen surface; tag message drafted in tmp/tag-v1.0.0-rc.1.txt (first line '1.0.0-rc.1 - firmware 1.3.1, first release candidate of 1.0.0 (M4A)', Changed / New, as the C SDK's tag messages); for the user: git tag -a v1.0.0-rc.1 -F tmp/tag-v1.0.0-rc.1.txt on the merge commit in main. Earlier tags v0.1.0, v0.2.1-rc.1, v0.2.1 are lightweight (short commit messages), so this is the first annotated one. No tag created, nothing pushed, nothing merged. (7) REQ boxes: REQ-API-015 rev 3 (boxes 3 and 4 ticked, box 2 open with the history finding); REQ-API-016 rev 4 (box 4 partial: the M4A part done, the final build at STEP-M4B-020); REQ-BUILD-006 rev 9 (the 1.0.0 changelog box ticked; the rc box partial: set and drafted, staging and install wait for the user); REQ-TEST-007 rev 3 (final gate run recorded under box 4; box 2 still waits for the loopback-wording decision); REQ-TEST-014 rev 5 (box 3 ticked). REQ-BUILD-007 rc box, REQ-BUILD-008 tag-run and release-wait boxes, REQ-TEST-012 box 5 wait for the user's tag push. (8) Open items for the user (conservative option taken): see 'Condensed review list' in this step, sections B (needs your choice) to E (M4B boxes); new at this gate: REQ-API-015 box 2 wording, the CHANGELOG rc heading, REQ-API-019 box 2 owner. (9) Review fix 791813a: the package.json '//' note, which carries the implements: REQ-BUILD-006 tag and ships in the tarball, still said 'version 0.2.1 cut at the M2B gate'; it now says 1.0.0-rc.1, the first release candidate of 1.0.0, cut at the M4A gate (STEP-M4A-290), 1.0.0 after the M4B gate (D17). npm run check on 791813a: 183 files, 7290 passed, 2 skipped. Because package.json ships, the gate was re-run on 791813a, the final RC commit: run 20261130T032432Z, EHEM_PLAYGROUND_SOURCE=<local hem-playground clone> npm run live:local -- --policy both; hem-playground f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), https://test.localhost:18443, project hem-js, fwv 'Encedo nGINE FW v1.3.1-sim'; images caddy:2.10-alpine 4c6e91c6ed0e, redis:7.4-alpine 7f7d30b7fdd0, hem-js-playground:latest 9432e2e8f11d (leg none) / a164e70d5441 (leg all). Leg none: init exit 0, policy read back [] (requested []), second init refused, integration 26 files / 170 passed, disposable 12 files / 42 passed, 2 skipped, leak check clean, down clean, 377 s. Leg all: policy read back [raw_ecdh_enabled, pubkey_in_search, pubkey_in_list] as requested, the same counts, leak check clean, down clean, 380 s. Run PASSED, no test todo. Again no *.playground.ence.do, my.ence.do or physical device contacted; no hem.env read. The re-run is recorded in ARCHITECTURE.md §10 (M4A), REQ-TEST-007 rev 4 and REQ-TEST-014 rev 6. The user's tag goes on the merge of this tree into main."
reopened: []
cancelled: null
---

**Goal:** The M4A gate has passed — unit suite green in Node 24 and Chromium, the live suites green on fresh local virtual HEMs for both policy legs, coverage complete, the surface frozen — and `1.0.0-rc.1` is prepared: version, CHANGELOG, migration notes, a tag message drafted for the user, and the review list of everything decided under the standing approval of 2026-11-29.

**Notes:**
- Gate (ARCHITECTURE.md §8, §10 M4A): `npm run check` (REQ-TEST-001);
  `scripts/live-local.sh --policy both` on fresh modules — each leg's
  policy read back in the log (REQ-TEST-007, REQ-TEST-014), integration
  and disposable suites green, leak check clean, the pin named; no live
  test left `todo`; every M4A REQ has `implements:` and `verifies:` tags;
  coverage test with no pending row (REQ-API-017); `live.yml` present
  (REQ-BUILD-008).
- Surface (REQ-API-015): the working snapshot equals the `1.0.0-rc.1`
  build and is frozen from here; the migration notes are re-checked
  against this build (REQ-API-016). Close the two REQ-API-015 boxes left
  partial at STEP-M4A-010: "stays green on every M4A commit", and the
  freeze negative test, run against the real frozen file with
  `FROZEN_SNAPSHOT` set (edit or remove a frozen entry, see the surface
  test fail, restore).
- Release (REQ-BUILD-006/007, D17): `package.json` `1.0.0-rc.1`; CHANGELOG
  section `1.0.0-rc.1` (the `Unreleased` items, a link to the migration
  notes); the annotated tag message — the release page text — drafted
  into `tmp/tag-v1.0.0-rc.1.txt` and given to the user as
  `git tag -a v1.0.0-rc.1 -F <file>`. The user tags and pushes (rc.1 was
  pushed through `main`; from 2026-11-30 a candidate is tagged and pushed
  on `development` only, user decision); the release workflow stages the package under
  `rc` and `live.yml` runs on the tag (the first CI live evidence); the
  user approves; Claude verifies the install from the registry. Never
  push, never touch a tag.
- First tag run of `live.yml` (v1.0.0-rc.1, run 46443152183, 2026-11-30):
  on both legs every suite passed (integration 26 files / 170 tests,
  disposable 12 files / 42 passed and 2 skipped, policy read back as
  requested, re-init refused, leak check clean); only the always() "Job
  summary" step failed: vitest colours its output on the runner, the count
  grep matched nothing and `-eo pipefail` ended the step. The local replay
  did not show it (its logs are not coloured). Fixed in `live.yml` with a
  regression test that runs the step on coloured logs; the reinit line it
  greps is now "not a fresh module". The rc.1 package is unaffected
  (live.yml is not in it). A green run of the fixed workflow:
  `gh workflow run live.yml --ref development` after the user pushes.
- Review list for the user (in the step evidence and in chat): every REQ
  created, revised (`needs-reverify`) or superseded under "user decision
  2026-11-29 (standing approval)", with its status — flagging REQ-OPS-016…
  024, which read `draft` at the decomposition; the M4 decomposition
  (ARCHITECTURE.md §10.1) and the §6.2 impact analysis; the decisions
  taken by Claude under the standing approval (keep `node:https`; bind
  every non-DIAG operation; DIAG routes out; `X-Request-ID` in; EPA
  handled where [OAS] defines the reply, no slot helpers) and the choices
  recorded inside the steps (503 class, EPA upload 400 mapping, `cc_mode`
  form, the any-token login scope, derive scope and echo guard, decaps
  `alg`, the record-returning create/derive API, the logger-proof check
  without Ed25519, the plain unlock path).
- Gate recorded in ARCHITECTURE.md §10 M4A and reported. Size M.

**Review list** (choices appended by the steps for the user):
- STEP-M4A-020: every device 503 is `HemRemoteLockError` (code
  `REMOTE_LOCK`, extends `HemDeviceStateError`) at the status level,
  including the `defrag/*` "work buffers not available" 503 ([OAS] 357);
  the defrag calls of STEP-M4A-240 decide how they report theirs.
- STEP-M4A-020: a 404 of a PPA-only operation stays `HemUnsupportedError`
  (the device's `HemNotFoundError` as `cause`) also where, on a PPA, it most
  likely means "not found" — an unknown log file id, nothing staged for
  `check_fw` — as REQ-API-011 states; the alternative is to raise
  `HemNotFoundError` there and accept a misleading class on an EPA.
- STEP-M4A-050: `cc_mode` is never sent at provisioning and not offered
  (REQ-AUTH-022 rev 3), although the step's goal named it; the device keeps
  CC mode. The alternative is an optional `ccMode` 0..15.
- STEP-M4A-050: `scripts/m3b-cycle.mjs` (the attended M3B cycle, M3B
  cancelled) calls provision, wipe and reboot; the REQ-TEST-004 location
  check allows it for now beside `tests/attended/`, `tests/disposable/` and
  `scripts/playground-init.mjs`. Keep it, fold it into the init helper, or
  remove it; REQ-TEST-004 box 6 stays open until then. Its logging was
  fixed for an absent `genuine` and the `csr` bytes; it has not been run on
  1.3.1.
- STEP-M4A-050: `ProvisionResult.tokenIssued` (new) reports a reply without
  token; the provisioning `ip` is also checked for octets 0..255.
- STEP-M4A-060: the local virtual HEM is `https://test.localhost:18443`,
  Caddy published on `127.0.0.1:18443` **and** `[::1]:18443` (on the dev
  host `test.localhost` resolves to `::1` only and Node does not fall back
  to IPv4), Compose project `hem-js`, app image `hem-js-playground:latest`
  (never re-tags the C SDK's image); the port check admits exactly those two
  addresses. REQ-TEST-007 box 2 is **not ticked**: its text, its statement
  ("published on `127.0.0.1` only", "reached as `https://test.localhost`")
  and REQ-BUILD-008's matching text (the job's port check, the `/etc/hosts`
  line to `127.0.0.1`) say otherwise. Decide whether the wording becomes
  "loopback only (127.0.0.1 and ::1), on a dedicated port
  (`EHEM_PLAYGROUND_PORT`, default 18443)" (then box 2 can be ticked on the
  existing evidence) or the harness goes back to `127.0.0.1` only.
- STEP-M4A-060: the raw-ECDH live tests already assert the policy branch
  (Z with `raw_ecdh_enabled`, 403 without) so both legs are green; the
  device policy is read from the raw configuration reply until
  `DeviceConfig.policy` (STEP-M4A-080).
- STEP-M4A-060: live tests of behaviour later steps implement are `todo`
  (`itLater`, body kept): 150 (ECB, GCM ×2, agreed-key cipher), 110 (update
  ×2), 100 (duplicate import, second delete), 140 (P-256 DER), 120 (SECP
  derive target) — the list must be empty at this gate.
- STEP-M4A-060: the trace scanner did not scan `scripts/`, although
  REQUIREMENTS-MANAGEMENT.md §4.2 and ARCHITECTURE.md §9 say so. Fixed
  after the step: `scripts` is scanned since the matrix regenerated after
  STEP-M4A-060, and REQ-TEST-015 and REQ-BUILD-008 now show their code
  tags. Nothing to decide; listed so the user sees the late fix.
- STEP-M4A-060: the global setup runs in each device project
  (`integration`, `attended`, `disposable`) instead of once at the root,
  because Vitest gives a root-level global setup an empty project name and
  the disposable guard needs it; `DeviceSequencer` orders all device files
  by path, `device-policy.test.ts` last in integration, the disposable
  files in name order with shutdown last.
- STEP-M4A-060: after the API shutdown the simulator's proxy answers the
  next status with 502 (`HemDeviceError`) instead of no answer; the
  disposable shutdown test accepts the 502 (or no reply) only when `fwv`
  ends in `-sim` (difference-log row D-04); otherwise it expects
  `HemUnreachableError` (no reply).
- STEP-M4A-060: the init helper does not ask for `gen_csr`, so its `csr`
  finding is "none"; the DER `csr` was shown only by STEP-M4A-050's hand
  smoke test. The alternative is to provision with `gen_csr` in the helper
  (and the CI job) and check the DER bytes on every leg.
- STEP-M4A-060: one local live run contacts `api.encedo.com` about six
  times per leg (init check-in, re-init after the wipe, reboot recovery,
  the check-in tests, the login-session sync).
- STEP-M4A-070: no separate `auth.prefetch`: `auth.login(scopes)` with a
  set is the prefetch, as REQ-AUTH-027 rev 3 says ("a separate prefetch call
  would duplicate it"), although the step's notes named `prefetch(scopes)`.
  The alternative is an alias `auth.prefetch(scopes)` with the same result.
- STEP-M4A-070: `SessionInfo.scope` and `PendingApproval.scope` became
  `Scope` (`string | readonly string[]`, the scope as asked for), a typed
  break listed in the migration notes; the new `SessionInfo.scopes` is the
  serving token's whole set (more than asked when a larger cached set
  covers the request). The alternative is to keep `scope: string` (space-
  joined for a set) and add only `scopes`.
- STEP-M4A-070: the operation-docs check (REQ-API-007) accepts as scope
  wording `none`, `any valid token`, or backticked values joined by
  ` and ` (a set) / `, ` with ` for `<variant>`` (path variants), each
  followed by an optional parenthetical note — existing notes such as
  "(any scope is accepted)" and "(makes no request)" are kept. A stricter
  reading of "no other free text" would drop the parenthetical notes.
- STEP-M4A-070: an any-token operation with nothing cached probes the
  initialisation state first when it is also a fresh-device operation
  (bare on an uninitialised device, REQ-SYS-017), otherwise logs in for
  `keymgmt:list`; a cached token skips the probe.
- STEP-M4A-070: a scope value in an error message is quoted verbatim (up
  to 64 characters; longer ones by length) — scopes are not secrets, and
  REQ-AUTH-028 asks to name the offending value; the codec validators of
  REQ-API-005 never echo values.
- STEP-M4A-080: the firmware compatibility check (REQ-SYS-033) is
  `system.checkFirmwareSupport()`, not `system.checkFirmware()` as the step
  named it: `checkFirmware()` is already the upgrade verification of
  `check_fw` (REQ-SYS-021, M3). Its result is `FirmwareSupport` (the version
  result plus `firmware: {major, minor, patch}`), with `MIN_FIRMWARE_VERSION`
  `'1.3.0'` exported. The alternative is to rename the upgrade check (a
  development-branch break) and give the compatibility check that name.
- STEP-M4A-080: health (REQ-SYS-003) names its new facts `keyStorageUsable`
  (`defrag` absent — any `defrag` value counts as locked), `keyChainBroken`,
  `loggerOk` and `remoteLocked`; without a status every fact is `false`
  (also `keyChainBroken`). `SystemStatus` carries `keyStorageLocked` only for
  `defrag: "service"` and `keyChainBroken` only for `keystore: "broken"`, and
  passes the raw strings through. (At review the init helper was extended
  to call `health()` on the freshly created module and to read the status
  after its check-in, so the live boxes of REQ-SYS-003 and REQ-SYS-005 now
  rest on a fresh module, run `20261129T071600Z`; nothing to decide.)
- STEP-M4A-080: `ConfigUpdate.storageMode` is typed `StorageMode` (the
  constant moved from `auth-api.ts` to `system.ts`, same exports);
  `DeviceConfig.policy` and `SystemStatus.logger` / `CheckinResult.status`
  use `<known names> | (string & {})` so unknown values pass through;
  `SelftestFlags` members are optional (the reference lists no required
  members). `system.status()` requires `cc_mode` as the reference does, so
  it fails with `HemProtocolError` on a 1.2.2 device (migration notes).
- STEP-M4A-080: `updateConfig` checks `ctx` as 0..2 147 483 647, not
  0..4294967295 as REQ-SYS-012's statement says: the reference says the
  device's JSON parser clamps a written value beyond the int32 range
  (OAS 10589-10594; the same int32 clamp for the check-in `iat`,
  OAS 1955-1957), so 2 147 483 648 and above would be stored as
  2 147 483 647 with `updated: true`. The read side (`DeviceConfig.ctx`)
  stays uint32. REQ-SYS-012's statement needs the amended range (Claude
  does not change a REQ statement); the alternative is the REQ's range and
  a value that is silently stored wrong.
- STEP-M4A-090: the proof form follows the `sub` of the session's
  `system:config` token (the call logs in for it before the configuration
  read): `U` → the 64-byte key (new, then the key the client logged in
  with), `M` → the 32-byte recovery form; a token naming no role raises
  `HemProtocolError` and an external-authenticator token
  `HemUnsupportedError`, both before the read. A user-role token on a client
  that holds no passphrase-derived key (e.g. only the provisioning token)
  raises `HemUnsupportedError` before the read.
- STEP-M4A-090: a master-role session keeps its credential **and its cached
  tokens** after the change (REQ-SYS-013 names only the credential); the
  alternative is to empty the cache for both roles.
- STEP-M4A-090: after a 401 on the write the call runs the whole attempt
  once more — a new login, a new configuration read (new nonce and `spk`)
  and a new proof — and a second 401 is raised. This keeps REQ-AUTH-008
  (one repeat after a 401) and REQ-SYS-013 (no request re-sent with the same
  nonce) together: the 401 comes before the handler (OAS 2237-2240), so the
  first nonce was not spent. The refused request itself is never re-sent
  (the session's `withToken` has a `repeat` flag, the operation a
  `singleUse` flag). Changed in review from the first implementation, which
  raised the first 401 with no repeat — that departed from the REQ-AUTH-008
  statement. The alternative (no repeat) would need a REQ-AUTH-008
  amendment.
- STEP-M4A-090: a 200 `{"updated":false}` (the new key equals the current
  one, nothing changed) resolves like `updated:true`; the library does not
  check the nonce length (the device refuses a nonce that is not 32 bytes
  with 400). `hmacSha256` now zeroes its copy of the key (login proofs
  included); nothing to decide.
- STEP-M4A-100: three new public constants, frozen with 1.0.0:
  `HPKE_KEY_TYPES` (the eight types create accepts `HPKE` for; derive uses
  the same list, its derivable subset), `IMPORT_KEY_MODES` / `ImportKeyMode`
  (the three import literals; `ImportKeyParams.mode` is retyped to it) and
  `IMPORT_PUBKEY_BYTES` (the exact public-key length per importable type,
  checked before sending — the C SDK only caps at 2592 bytes). The list and
  search offset caps (999 999 999, 65 535) stay internal. The alternative
  is fewer exports (only the type aliases) or no local length check.
- STEP-M4A-100: `KeyDetails.type` stays optional (only `updated` is
  required, REQ-KEY-002) although firmware 1.3.1 always sends it; the C SDK
  requires it. `keys.get` and `keys.delete` re-message a 406 as a storage
  error, `keys.import` a 400 as a refused public key and a 409 as "already
  stored, storage full, or busy / not initialised" (class and status
  unchanged). An empty `mode: ''` is refused locally although the device
  ignores it (OAS 11494-11496).
- STEP-M4A-100: `keys.derive` already takes the six create modes (the
  shared `KeyMode`) with the `HPKE` type check, and refuses an `EXTAID`
  description; `DERIVABLE_KEY_TYPES` is still without `SHA1` (STEP-M4A-120
  owns the derive redesign). `keys.update` refuses an `EXTAID` description
  already (REQ-KEY-014); its field-by-field semantics stay STEP-M4A-110.
- STEP-M4A-100: the simulator leaves `invalid` out of the search envelope
  (difference row D-18); the library reads `invalid` as optional (0), as
  REQ-KEY-004 says, so this is a simulator finding only.
- STEP-M4A-100 (review): two later steps gained a REQ so that boxes this step
  could not settle are not orphaned — STEP-M4A-200 now lists REQ-KEY-005
  (the live parse of a pairing record's type string; the fresh module has
  none) and STEP-M4A-150 lists REQ-API-005 (boxes 1-2, which need the
  2064-byte decrypt / unwrap ciphertext). Both REQs stay `needs-reverify`
  until those steps are done.
- STEP-M4A-110: `keys.update` is field by field; a call with neither
  `label` nor `descr` raises `HemValidationError` with `parameter`
  `'params'` (the whole object, as `system.updateConfig` names
  `'settings'`); a `null` label or description is refused as invalid,
  never sent; only the 409 is re-messaged (a 503 keeps its remote-lock
  message). The virtual HEM keeps an updated key's list position where
  the reference moves it to the end (D-19, open for M4B); the library
  documents "do not rely on the list order" and asserts no order.
- STEP-M4A-120: `keys.derive` keeps the scope `keymgmt:gen` (one token
  shared with create; the device also takes `keymgmt:derive`) and the echo
  guard (a reply with the parent's key id raises `HemProtocolError`) as a
  defence, as REQ-KEY-009 records. `peer: null` and `peer: {}` are refused
  rather than read as "no peer" (leave `peer` out); the 67-byte cap on a
  raw peer applies to derive only — `crypto.ecdh` and the agreed-key
  modes keep their own peer check until STEP-M4A-160 / -150. The salt
  (128) and peer (67) caps stay internal (no new exports). Only the 406
  and 409 are re-messaged (a 400 and a 503 keep theirs). No public helper
  computes a derived key locally: the formula is in the TSDoc, and the
  test helper `tests/support/derive-ref.ts` reproduces it; the
  record-returning form and `return_pubkey` stay STEP-M4A-130.
- STEP-M4A-130: the record-returning forms are named
  `keys.createWithRecord` / `keys.deriveWithRecord`, take
  `CreateKeyWithRecordParams` / `DeriveKeyWithRecordParams` (the base
  params plus `returnPubkey`) and return `CreatedKey { kid, record? }`;
  they reuse the create / derive operation descriptions, so their errors
  name `keys.create` / `keys.derive`. `keys.listAll` takes the public-key
  option through `ListAllKeysOptions` (`CallOptions` plus `withPubkey`)
  instead of a new first argument, so every 0.2.1 call keeps compiling
  (the widened signature is in the migration notes). The search body
  follows the OAS example order (`descr`, `type`, `mode`, `offset`,
  `limit`, `return_pubkey`). A non-boolean `withPubkey` / `returnPubkey`
  is refused with `HemValidationError` (the device would ignore it). A
  create / derive reply with record fields but no `updated` raises
  `HemProtocolError` whose message names the stored key id (the key
  exists). The anonymous prefix search stays unbound (REQ-KEY-003). The
  REQ-TEST-014 code-review box is ticked on the current raw-ECDH and
  public-key live tests; raw-ECDH tests added by STEP-M4A-160 must keep
  the rule.
- STEP-M4A-140: the key-independent ExDSA rules are checked before
  sending (REQ-OPS-006's proposals): `Ed25519ctx` without a context, an
  `ECDSA` digest outside 20..64 bytes (32 / 48 / 64 with `det`), and
  `det: true` with an EdDSA algorithm; `det: false` is accepted with every
  algorithm and sent as nothing (only `true` goes on the wire), and a
  non-boolean `det` is refused. `VerifyParams.det` is typed `undefined`
  (the `HmacParams.ctx` pattern) and a given `det` is refused on verify.
  New export `MAX_EXDSA_SIGNATURE_BYTES` (148); the ECDSA signature
  length per curve stays the device's check. The 70-byte raw-peer cap
  (`MAX_PEER_PUBKEY_BYTES`, internal, OAS 11650-11660) applies to every
  agreed-key operation (HMAC hash / verify, encrypt, decrypt, wrap,
  unwrap) — the shared `pubkey` schema — not only HMAC; `crypto.ecdh`
  keeps its own check for STEP-M4A-160. `crypto.hmac` keeps 406
  `HemOperationFailedError` for a missing key (OAS 5348-5351), no re-map.
- STEP-M4A-150: the 0.2.1 agreed-key `ctx` is removed from the types and,
  when it still reaches the library at run time (plain JavaScript, a
  widened type), refused with `HemValidationError` (parameter `ctx`)
  instead of being dropped — the device ignores unknown fields
  (OAS 85-86), so dropping it would derive another key silently. The
  `HmacParams` / `HmacVerifyParams` placeholders are `hkdfCtx?: undefined`
  and `hkdfSalt?: undefined`. The `encedo-` prefix is checked on `hkdfCtx`
  only (OAS 385-387 reserves the context, not the salt).
- STEP-M4A-150: `EncryptResult.iv` and `DecryptParams.iv` are typed
  required (every 1.3.1 mode has an IV, OAS 12062-12115); the alternative
  was to keep them optional and refuse a missing IV at run time only.
  `CIPHER_ALGORITHMS` follows the contract's order (`CryptoCipherAlg`,
  OAS 11694-11709), not the 0.2.1 grouping by key size; `CipherMode` is
  `'CBC' | 'GCM' | 'CHACHA20-POLY1305'`. A `tag` in a CBC encrypt reply is
  dropped (decrypt refuses a CBC tag). New exports `MAX_AAD_BYTES` (256)
  and `MAX_HKDF_SALT_BYTES` (128); the 2064-byte ciphertext cap and the
  per-mode IV / tag sizes stay internal (`MAX_MESSAGE_BYTES` is not
  exported either); `AES_BLOCK_BYTES` keeps its value, its TSDoc no longer
  calls it the GCM IV size. Decrypt and unwrap are marked `sensitive`
  (REQ-API-009: errors never carry the reply body); REQ-API-009 box 4
  stays open for the other secret-returning operations of later steps.
- STEP-M4A-150: the four `itLater` live tests of this step are real tests
  again: the ECB one became the ChaCha20-Poly1305 round trip (plus a
  local refusal of `AES256-ECB`), the agreed-key one is split into the
  GCM, ChaCha20-Poly1305 and wrap tests that REQ-OPS-015 names.
- STEP-M4A-160: the HKDF call is a separate `crypto.ecdhHkdf(params):
  Promise<Uint8Array[]>` (not an option of `crypto.ecdh`), as REQ-OPS-016
  and the C SDK have it; it always sends `hkdf_args` (one derivation = one
  item) and never the single `hkdf_salt` / `hkdf_ctx` / `hkdf_len`
  fields. The derivation members are named `salt`, `info` and `length`
  (`HkdfDerivation`, RFC 5869 names, as the C SDK's item) rather than the
  agreed-key mode's `hkdfSalt` / `hkdfCtx`, because the info is used as it
  is (no label) — a naming choice for the user before the surface freeze.
- STEP-M4A-160: new exports `ECDH_HKDF_ALGORITHMS`, `EcdhHkdfAlgorithm`,
  `MAX_ECDH_HKDF_DERIVATIONS` (8), `MIN_HKDF_OUTPUT_BYTES` (16),
  `MAX_HKDF_OUTPUT_BYTES` (128); the salt and info caps reuse
  `MAX_HKDF_SALT_BYTES` / `MAX_HKDF_CONTEXT_BYTES` (128). `crypto.ecdh`
  refuses an `HKDF-*` `alg` with a message pointing to `crypto.ecdhHkdf`
  (its type was already `HashAlgorithm`); the `encedo-` prefix is checked
  on the info only (a salt may start with it, OAS 385-387).
- STEP-M4A-160: the 403 of a raw `crypto.ecdh` (no `alg`) keeps
  `HemForbiddenError` (status 403), its message extended with both remedies
  (policy `raw_ecdh_enabled`, key mode `ECDH_RAW`) and the other reading (a
  token without the scope); no new error class. A 403 with `alg`, and every
  403 of `crypto.ecdhHkdf`, is left as the plain forbidden error.
- STEP-M4A-160: the `ecdhHkdf` reply is read tolerantly as other device
  output (either base64 alphabet), but must be an array of exactly one
  output per derivation, each of the requested or default length, with no
  `ecdh` beside it; else `HemProtocolError` naming only the position. The
  raw / digest reply of `crypto.ecdh` is not length-checked (the raw length
  depends on the curve of `kid`, which the call does not know). Both specs
  are `sensitive`.
- STEP-M4A-170: `crypto.random(length?, options?)` takes the length as a
  plain number (not a params object, as `keys.get(kid)`); only an omitted
  length uses the bare route `GET /api/crypto/random`, an explicit 32 goes
  to `/random/32`. New exports `DEFAULT_RANDOM_BYTES` (32) and
  `MAX_RANDOM_BYTES` (8192). One call is one request (REQ-OPS-017's
  proposal): no splitting above 8192.
- STEP-M4A-170: `crypto.kdf` takes `KdfParams { kid, alg, length, salt?,
  info? }` (`length` sent as `len`, the name `HkdfDerivation` uses) and has
  its own `MIN_KDF_OUTPUT_BYTES` / `MAX_KDF_OUTPUT_BYTES` (16 / 128) rather
  than reusing the `ecdhHkdf` constants; the 128-byte salt / info caps stay
  internal. The `encedo-` prefix is checked on `info` only.
- STEP-M4A-170: the OTP parameters are a discriminated union
  `OtpParams = TotpParams | HotpParams` (`period` / `time` typed
  `undefined` on HOTP, `counter` on TOTP, refused at run time too);
  `OtpVerifyParams = OtpParams & { code, window? }`; results
  `OtpCode { code, step }` and `OtpVerification { verified, step? }`. New
  exports `OTP_MODES`, `MIN_OTP_PERIOD_SECONDS` (15),
  `MAX_OTP_PERIOD_SECONDS` (300), `MAX_OTP_WINDOW` (10); the defaults
  (6 digits, period 30, window 1) are documented, not exported, and only
  given fields are sent. `code` or `window` given to `otpGenerate` is
  refused (the device would verify instead).
- STEP-M4A-170: OTP reply checks (REQ-OPS-019 / -020 proposals): the step
  of a computed code must equal the counter or floor(time / period); a
  verify match must lie inside the window the request names (the device
  default 1 when `window` is omitted); a TOTP on the device clock is
  checked only for a non-negative integer step (the library does not know
  the device's T). `{"verified": false}` with a stray `step` is read as
  `{ verified: false }` (the step dropped, no error). The unset-clock hint
  is added to a 409 only when the OTP route itself answered it and the
  request was TOTP without `time`.
- STEP-M4A-170: the four specs are `sensitive`, `crypto.otpVerify` too
  (its request carries the code); `invokeVerify` now redacts the error of a
  malformed verify reply for a sensitive spec, which affects only
  `otpVerify` (the other verify specs are not sensitive). REQ-API-009
  box 4 stays open for ML-KEM, X-Wing and HPKE (STEP-M4A-180 / -190).
- STEP-M4A-180: `crypto.mlkemDecaps` returns `MlkemDecapsulation
  { alg, sharedSecret }` (breaking, REQ-OPS-012's proposal), and
  `crypto.xwingEncaps` / `crypto.xwingDecaps` reuse `MlkemEncapsulation` /
  `MlkemDecapsulation` (`alg` `X-Wing`) instead of X-Wing types of their own
  (as [C-SDK] reuses its ML-KEM result types); `alg` stays typed `string`.
  The X-Wing parameters are `XwingEncapsParams { kid, extKid }` and
  `XwingDecapsParams { kid, extKid, ct }` (`extKid` as in `KeyPeer`, sent as
  `ext_kid`); equal ids refused naming `extKid`. New exports
  `XWING_CIPHERTEXT_BYTES` (1120), `XWING_PUBLIC_KEY_BYTES` (1216),
  `MLDSA_MODES`, `MldsaMode`; no helper that assembles `pk_M || pk_X`.
- STEP-M4A-180: reply checks (REQ-OPS-011 / -012 / -013 / -021 / -022
  proposals): encaps `alg` one of the three sets and the ciphertext its
  size; decaps `alg` must be the set of the ciphertext size sent (the
  1.2.2 scope string fails closed); ML-DSA sign `alg` one of the three and
  the signature its size; every secret exactly 32 bytes; errors name the
  field, never the value. The four KEM specs are `sensitive`.
- STEP-M4A-180: ML-DSA (REQ-OPS-013 proposals): `mode` sent only when
  given (an explicit `ML-DSA` is sent); an unknown or wrongly cased mode,
  a `msg` not of the mode's exact length and a `ctx` with `ML-DSA-mu` are
  refused before sending (the C SDK passes unknown names through). The
  verify body-size refusal is now checked in `mldsaVerify` itself so its
  message can name the `HashML-DSA-*` and `ML-DSA-mu` modes. The timeout
  advice is documented (at least 65 s, as [C-SDK]); the default timeout
  is not raised for ML-DSA calls.
- STEP-M4A-180: REQ-AUTH-005 box 3 annotated for X-Wing but left open
  until HPKE with `ext_kid` (STEP-M4A-190); REQ-API-009 box 4 now open only
  for HPKE open; REQ-API-019 boxes 1 and 3 only for HPKE info / aad.
- STEP-M4A-190: HPKE binding shape (REQ-OPS-023 / -024 proposals):
  `crypto.hpkeSeal(HpkeSealParams)` with a union of the two recipient
  forms (`kid` [+ `extKid`] or `pubkey` + `kem`) returning
  `{ suite, enc, ciphertext }`, and `crypto.hpkeOpen` returning
  `{ suite, plaintext }`; the suite names are typed by the exported lists
  (`HPKE_KEMS`, `HPKE_KDFS`, `HPKE_AEADS`), the table is
  `HPKE_KEM_PARAMETERS` (IANA id, `encBytes`, `publicKeyBytes`, compressed
  NIST size, default KDF / AEAD) with `HPKE_KDF_IDS` / `HPKE_AEAD_IDS` and
  the `MAX_HPKE_*` / `HPKE_TAG_BYTES` limits; no IANA-id fields in the
  result (the `suite` string carries them).
- STEP-M4A-190: one route, three descriptions: the seal is bound as three
  operation descriptions (kid, kid + ext_kid, pubkey) told apart by a new
  internal `OperationSpec.variant`, so the conformance and scope tables
  check each recipient form's token; the TSDoc scope grammar now accepts
  "any valid token for `pubkey`" as one alternative of a list.
- STEP-M4A-190: reply checks beyond the REQ text (fail closed): the
  `suite` string must hold the ids of the reported `kem` / `kdf` / `aead`,
  the reported names must be in the lists, and they must equal what the
  request named or implied (`X-Wing` with `extKid`, not `X-Wing` for one
  key, the given `kem`, `kdf`, `aead`); the KEM defaults are not checked.
- STEP-M4A-190: local rules: both forms refused naming `pubkey`, neither
  naming `kid`; `extKid` equal to `kid` compared case-insensitively; open
  checks `enc` only for 1..1568 bytes (the KEM, and so `Nenc`, is known to
  the device only after the lookup); no `encedo-` prefix rule for the HPKE
  `info` (used as it is, OAS 7370-7372). The seal specs are `sensitive`
  (the request carries the plaintext) although the reply is not secret.
  The 403 of a stored-key seal and of an open, the 403 of a `pubkey` seal
  (role `M`) and the open 406 carry the binding's reading in the message.
- STEP-M4A-190: ARCHITECTURE.md §5.2 corrected: the two-value token is for
  X-Wing and HPKE with an X-Wing pair (`ext_kid`), not "HPKE with an
  external key" (a `pubkey` seal takes any valid token); [OAS] 7376-7377,
  7507-7508 added. New difference D-20 (ED25519 key pair seal: virtual HEM
  403, reference 400). REQ-AUTH-005 box 3, REQ-API-009 box 4 and
  REQ-API-019 boxes 1 and 3 closed; REQ-AUTH-030 box 5 still waits for the
  attestation steps.
- STEP-M4A-190 (review): REQ-API-019 read as covering fixed-size optional
  binaries too: the wrap / unwrap `iv` (8 bytes) now has an empty-value
  test and the "omit for none; an empty value is refused" TSDoc; the
  decrypt `tag` (required for GCM and ChaCha20-Poly1305) has an empty-value
  test and says only "an empty value is refused". The not-yet-bound
  attestation `pop_args` fields ([OAS] 10783-10817) were added to
  STEP-M4A-230 under REQ-API-019 so boxes 1 and 3 stay true. Alternative
  for the user: narrow REQ-API-019 to variable-length fields.
- STEP-M4A-200: a 403 of `ext/token` (device clock not set) is not answered
  with a check-in and a repeated redeem, as the C SDK does; the error says to
  run a check-in and begin a new approval (an unset clock after a valid
  `ext/request` means a new boot, whose nonces are dead). Conservative
  choice: no automatic recovery. Alternative for the user: one check-in and
  one repeated redeem, as for `ext/request`.
- STEP-M4A-200: the `ctx` and `note` of `mobileApproval` are now checked when
  the client is constructed (`new HemClient` raises `HemValidationError`),
  not at the first approval; listed in the migration notes.
- STEP-M4A-210: `storage.unlock(slot, 'ro')` keeps requesting
  `storage:disk<N>`, not the 1.3.1 literal `storage:disk<N>:ro` (both are
  valid, [OAS] 287, 7968); the suffixed paths stay the default and the plain
  `GET /api/storage/unlock` is reached with `{ plainPath: true }` (REQ-SYS-031
  as approved). Alternatives: request `:ro`, or make the plain path the
  default as the C SDK does.
- STEP-M4A-210: the logger-key challenge is its own call,
  `logger.keyChallenge(challenge)`, as the step named it, not an option of
  `logger.key` as the coverage row of STEP-M4A-010 anticipated;
  `verifyLoggerKeyProof` is a stand-alone export (the second exported
  function beside `createNodeFetch`).
- STEP-M4A-210: `logger.list` reads `offset` and `listed` as required, as
  [OAS] 12809-12811 does (a reply without them is `HemProtocolError`), and
  does not compare `listed` with the number of ids; a download cut short of
  its `Content-Length` raises `HemProtocolError`, as REQ-SYS-011 says. The
  real transports lose the connection while reading such a body, so
  `logger.download` maps the transport's `HemUnreachableError` with a 2xx
  status to `HemProtocolError` (the `HemUnreachableError` is its `cause`);
  the length comparison stays for a fetch that hands over a short body, and
  runs only when `Content-Length` is present and no content coding is
  announced. For this, the Node.js transport now keeps the status of a 2xx
  whose body is cut off, as `fetch` does. Alternative: let
  `HemUnreachableError` through and document it (review finding of
  STEP-M4A-210).
- STEP-M4A-220: `system.recoverTls` reads `system.version()` first to refuse
  an EPA (REQ-SYS-032 says so), which conflicts with the wording of
  REQ-SYS-033 criterion 2 ("no other public call sends `GET
  /api/system/version`"); `tests/unit/firmware-support.node.test.ts` now
  admits exactly that second caller. Proposal: reword REQ-SYS-033 to "no
  other call runs the firmware check; only calls that need the hardware
  build read the version". The user decides the wording. Until then
  REQ-SYS-033 criterion 2 is unticked with a note (review finding); the
  REQ-SYS-033 test checks that no other call runs the check, and a separate
  REQ-SYS-032 test pins recoverTls as the only other version reader.
  Alternative: detect the EPA in recoverTls by the status `storage` member,
  as bootstrapEpa does, and revise REQ-SYS-032 instead.
- STEP-M4A-220: `system.bootstrapEpa` (name and result `{ att?: { csr,
  match? } }` chosen by Claude) reads the public status first and refuses a
  device that reports `storage` (a PPA, OAS 10049-10062) before sending,
  because on a PPA the same request would replace its startup TLS file
  (OAS 2178-2189). REQ-SYS-042 does not ask for the guard; the status is
  used rather than the version so as not to widen the REQ-SYS-033 conflict.
  Alternative: no guard, documentation only.
- STEP-M4A-220: the attestation leg of `system.recoverTls` uses the
  `system:config` token of the write that follows (one login, one phone
  approval in mobile mode), not the any-token rule; the public
  `system.attestation` follows REQ-AUTH-030 (`keymgmt:list` fallback).
- STEP-M4A-220: the factory form is `system.wipe({ mode: 'factory' })`,
  `WipeOptions extends CallOptions` with `mode` from `WIPE_MODES`
  (`classic`, `factory`); `mode: null` or any other value is refused.
  Alternative: a positional argument.
- STEP-M4A-220: the attestation `genuine` is checked against the OAS reply
  pattern (three non-empty segments of base64 characters, OAS 10697-10698),
  stricter than REQ-SYS-018's "three non-empty dot-separated segments"; the
  CSR's `genuine` is passed through unchecked, as REQ-SYS-015 says.
- STEP-M4A-220: new exports `MAX_PROVISIONING_GENUINE_LENGTH` (150),
  `MAX_ATTESTATION_CERTIFICATE_BYTES` (628), `WIPE_MODES`, `WipeMode`,
  `WipeOptions` and the `EpaBootstrap*` types; `system.importTls` also
  refuses an `emp` over 128 bytes (OAS 10432-10438), which REQ-SYS-014 does
  not name.
- STEP-M4A-220: REQ-API-004 criterion 5 is left unticked (review finding):
  the CSR, attestation and bootstrap bytes are done, but the `genuine`
  tokens and the TLS bundle `key` string `<IV>.<ciphertext>` (forwarded as
  the Encedo tooling issues it) stay text and are not among the stated
  exceptions. The user decides whether they count as opaque tokens (then
  tick it) or the REQ wording is revised.
- STEP-M4A-220: the step's live plan names "status over `http:`" after the
  wipes; the harness publishes HTTPS only (D-15), so the plain-HTTP status
  is not shown — the `https` member is recorded as the module sends it over
  the proxy. Publishing a loopback plain-HTTP port is a harness decision for
  the user (REQ-TEST-007). REQ-SYS-035's live criterion stays unticked until
  then (review finding); the factory wipe and the not-initialised state are
  shown.
- STEP-M4A-220: `system.importTls` reads the public status first and, on a
  device that is not initialised, refuses a certificate alone
  (`HemDeviceStateError`; the PPA bootstrap deletes `/tmp/tls.json` and
  `/tmp/tls.crt` and has no certificate-only mode, OAS 2178-2189) and the
  bundle on an EPA build (`HemUnsupportedError`, no `storage` in the status;
  the EPA would use up its once-per-power-up `tls` without a `pkey`,
  OAS 2191-2203), both before sending (review finding). The EPA refusal goes
  beyond the finding, which named the certificate-only form. Cost: one
  status read per call. Alternative: documentation only.
- STEP-M4A-230: the nonce form is an option of the existing call,
  `system.attestation({ nonce })` (`AttestationOptions extends CallOptions`,
  as the step notes and docs/COVERAGE.md said), not a call of its own as
  `logger.keyChallenge` is; the parameter type of `SystemApi.attestation`
  widens from `CallOptions` (listed in docs/MIGRATION-1.0.md, source
  compatible). Alternative: `system.attestationChallenge(nonce)`.
- STEP-M4A-230: `system.attestationToken` keeps the `kid` as given — the body
  and the token scope carry the caller's hex case, as REQ-SYS-037 says ("as
  given"; the device compares the case, OAS 286, 2711-2713) — whereas every
  crypto call and `keys.get` lower-case the kid (REQ-AUTH-005). An upper-case
  kid therefore needs its own login. Alternative: lower-case it like the
  other calls (still "as sent").
- STEP-M4A-230: the decoded token is typed: claim names follow the library
  convention (`cc_mode` → `ccMode`, `fw_cid` → `fwCid`, `bl_cid` → `blCid`;
  `privatekey`, `akid`, `actx` as sent), the binary claims are bytes
  (REQ-API-004), every claim the reference marks as required is checked
  (`HemProtocolError` naming it) and unknown claims are dropped; `token`
  keeps the JWS verbatim for anyone who needs the raw claims. The header
  `jwk` stays a JWK (base64url `x` / `y`, the form `importKey('jwk')` takes)
  — added to the open REQ-API-004 criterion 5. The step notes' optional
  Web Crypto verify helpers are not added: REQ-SYS-037 says verification
  helpers are not part of 1.0.0.
- STEP-M4A-230: the `pop` sizes checked before sending are those valid for
  some key (`verifierEphPub` 1..70 bytes, `ciphertext` 768 / 1088 / 1568,
  `enc` the eight KEM sizes); whether a size fits the key's curve or level is
  left to the device's 400, since the call does not know the key type.
  `includeMetadata` given without `kid` is refused even when `false`
  (REQ-SYS-037: "accepted only with `kid`"). New exports:
  `MIN_ATTESTATION_NONCE_BYTES`, `MAX_ATTESTATION_NONCE_BYTES`,
  `MAX_ATTESTATION_AUD_LENGTH`, `MAX_ATTESTATION_EPH_PUB_BYTES`,
  `ATTESTATION_KEM_CIPHERTEXT_BYTES`, `ATTESTATION_HPKE_ENC_BYTES` and the
  `Attestation*` types.
- STEP-M4A-230 (finalisation): a unit timing flake, not fixed (outside the
  step): `tests/unit/scope-sets.test.ts` "overlapping sets" failed once in a
  full `npm run check` under load (the two concurrent acquisitions'
  logins recorded in the other order), green in 5 of 5 isolated runs and in
  the next full run. Whether to make the test order-independent is open.
- STEP-M4A-240: the 409 that carries the reclaim report raises a new error
  class, `HemDefragRefusedError` (extends `HemDeviceStateError`, code
  `DEVICE_STATE`, the parsed report on `report`, the device JSON kept on
  `body`), rather than a plain `HemDeviceStateError` with a helper reading
  `error.body`; a 409 whose JSON is not a whole report stays a plain
  `HemDeviceStateError`. The alternative is no new class and a typed helper.
- STEP-M4A-240: the defrag 503 stays `HemRemoteLockError` (as decided at
  STEP-M4A-020) with a message naming both readings (no RAM now — retry
  later — or a remote soft brick); no separate retryable class.
- STEP-M4A-240: `system.defragStart` outcome rules beyond the REQ text: a
  cut-off 200 (status known, body lost) resolves `started: false` and keeps
  the tokens; a cut-off 202 `started: true, acknowledged: true`; a drop
  without any status `started: true, acknowledged: false` with the tokens
  dropped; a 202 with a malformed report raises `HemProtocolError` after the
  tokens are dropped (the device restarts anyway; the alternative is to
  resolve `started: true` without a report); another 2xx raises
  `HemProtocolError` with the tokens dropped. The operation description
  carries `restarts: true` although its 200 does not restart.
- STEP-M4A-240: REQ-TEST-004 box 6 (the location check) still not ticked:
  `defragStart` is now in the check's list, the only remaining blocker is
  the `scripts/m3b-cycle.mjs` decision above (STEP-M4A-050).
- STEP-M4A-240 (finalisation, review fix): a dropped connection counts as
  "sent, device restarting" only when the error belongs to the restarting
  request itself (its `operation`); a drop of the login (challenge or
  proof) or of a check-in before it is raised as `HemUnreachableError` and
  the tokens stay. Applied to `defragStart` and to the shared
  `invokeRestart` (reboot, shutdown, wipe, install, USB mode and the other
  restarting calls), which had the same gap: before, a login that dropped
  in a browser (no sent flag) resolved `{ acknowledged: false }`. None of
  these calls was in 0.2.1; listed in `docs/MIGRATION-1.0.md` under the
  calls changed before 1.0.0.
- STEP-M4A-250: the upload calls without their own `timeoutMs` use the
  client's `timeoutMs` plus `uploadDeadlineMs(bytes)` = 15 s + 1 s per
  started 32 000 bytes (OAS 3513-3514 says "1 s per 32 KB"; 32 000 rather
  than 32 768 and rounding up keep the value at or above the device's
  deadline: 114 s for the largest firmware image, 540 s for 16 MiB). The
  helper is exported (surface addition). A caller's `timeoutMs` replaces
  the derived limit as given, even when shorter than the deadline.
- STEP-M4A-250: the upgrade calls keep asking for `system:upgrade`, reboot
  for `system:config` and shutdown for `system:shutdown`; the scopes the
  device also accepts (`system:config` for the upgrade family, OAS
  3100-3102, 3487-3491; `system:upgrade`/`system:shutdown` for reboot) are
  only named in the TSDoc `Token scope:` notes, as for `keys.derive`. A
  cached token of an accepted alternative scope is not reused.
- STEP-M4A-250: a 406 from `install_fw` or `usbmode`, which firmware 1.3.1
  no longer documents, still reaches the caller through the generic status
  mapping as `HemOperationFailedError` (an error, tokens kept), not as
  `HemProtocolError`; the TSDoc no longer lists it.
- STEP-M4A-250: no attended upgrade test for the physical unit was written
  (`EHEM_TEST_FIRMWARE_IMAGE`, `EHEM_TEST_DASHBOARD_ARCHIVE`,
  `EHEM_ALLOW_DISRUPTIVE=1` of the step notes): it needs a signed image from
  the user and belongs to STEP-M4B-010. The disposable reboot test stays at
  `tests/disposable/30-reboot.test.ts` (before the upgrade files), so the
  run order is reboot, …, upgrade, USB mode, shutdown rather than the
  step notes' upgrade, USB mode, reboot, shutdown; shutdown is still last.
- STEP-M4A-250 (finalisation, review fix): `system.checkDashboard`
  discards a 200 or 406 that comes on its first request, before any 201 or
  202, once, as the leftover of an earlier check that timed out or was
  aborted (the device reports a result once, on the next call, and an
  upload does not change that state, OAS 3312-3316, 3609-3610); the next
  request then starts a check of the archive staged now. A task still
  running (202) from such a check cannot be told apart from a new one: the
  TSDoc and migration notes say to let it finish before uploading again.
  `checkFirmware` keeps a first-request result (its 406 is sticky until the
  next upload, OAS 3184). Alternative: only document the leftover.
- STEP-M4A-250 (finalisation, review fix): REQ-TEST-004 box 6 (the location
  check) is still not ticked, for the same reason as above: the check also
  allows `scripts/m3b-cycle.mjs` (provision, wipe, reboot), which waits on
  the user's decision (STEP-M4A-050). The new `60-upgrade` and `70-usbmode`
  files are under `tests/disposable/`; a partial note is in the REQ.
- STEP-M4A-260: `CallOptions.requestId` goes on the call's own device
  requests and the repeat after a 401, not on the fresh-device status probe
  (`inited` check) nor on any login; `auth.login` validates it (and sends
  none), refusing a bad value synchronously like its scope check. The
  alternative is to send it on the probe too.
- STEP-M4A-260 (finalisation, review fix): the rule for the approval calls
  is that a request ID goes on every device request of that one call and
  not on a login, because concurrent calls share a login (REQ-AUTH-013). So
  `ext/request` (requestApproval, beginApproval) and `ext/token`
  (redeemApproval, pollApproval) carry it although `ext/token` yields a
  token, while `auth.login` sends none. The alternative is to strip it from
  both approval requests too (or to send it on `auth.login`). An invalid ID
  is now refused before any relay call in beginApproval, pollApproval and
  the pairing engine, and `system.health` raises it instead of folding it
  into the report.
- STEP-M4A-260: REQ-NET-003 box 5 (live `system.status()` over `http://`
  on the virtual HEM) stays open: the harness publishes no plain-HTTP port
  (D-15). Publish a loopback HTTP port (scripts/playground.compose.yaml,
  the port check) or settle the box at M4B.
- STEP-M4A-260: REQ-NET-011 box 4 (live CORS on a disposable module from
  headless Chromium, allow-list narrowed and restored) has no M4A step; the
  step put the browser cases at M4B. Add it to a step or relabel it (M4B).
  The README marks the browser outcome of a 412 (`HemUnreachableError`) as
  an inference from OAS 180-183.
- STEP-M4A-260: the virtual HEM's proxy negotiates TLSv1.3 with
  `TLS_AES_128_GCM_SHA256`, which the device does not offer (D-13); the
  live test asserts only TLS 1.2 or later. REQ-NET-012 box 4 (TLS 1.3 facts
  in the README) is done and tested; STEP-M4A-270 owns that REQ.
- STEP-M4A-270: the milestone column of `docs/COVERAGE.md` names the
  milestone of each *call* (as its TSDoc states it), not the milestone in
  which the operation was bound: rows whose operation came with an option
  of an older call (the key list with public keys, the plain unlock, the
  logger page size, the attestation nonce) now say M1 / M2 / M3 with "the
  option since M4" in the note, and rows with calls of different
  milestones say `M1; `keys.createWithRecord` M4`. The alternative is a
  per-operation milestone, which REQ-API-017 box 5 ("the milestone of its
  call") does not describe.
- STEP-M4A-270: coverage corrections found while removing the pending
  rows: `keys.listAll` is named on `GET /api/keymgmt/list/{offset}/{limit}`
  (it pages through it) and `system.checkin` on both check-in rows.
- STEP-M4A-270: `KNOWN-ISSUES.md` holds the five firmware 1.3.1 behaviours
  as `OPEN` entries in the file's format although they are documented
  behaviours, not defects; the alternative is a separate "Behaviours"
  section outside the entry format.
- STEP-M4A-270: the live boxes of REQ-API-002 (the five error cases),
  REQ-AUTH-005 (every live test accepted with the library's scope, X-Wing
  and HPKE `ext_kid` on one two-value token) and REQ-OPS-004 (true / false
  for HMAC, ExDSA and ML-DSA verify) were ticked on this step's both-leg
  live run, though no M4A step named them; REQ-AUTH-005 box 1 also rests
  on a new check that ARCHITECTURE.md §6 lists every bound operation's
  declared scope (`tests/unit/architecture-scopes.node.test.ts`).
- STEP-M4A-270: REQ-NET-011 box 4 is still open (see the STEP-M4A-260
  item above); STEP-M4A-270 did not add that live browser test (its notes
  allow no code beyond docs and doc tests). The trace run at the
  STEP-M4A-270 finalisation set REQ-NET-011 to `verified` by the §3.2 rule
  (code tag, `verifies:` test, every listing step done), as the
  STEP-M4A-260 run did for REQ-NET-003 with its box 5 open. Decide whether
  an open non-(M4B) box should hold a REQ at `needs-reverify`; for
  REQ-NET-011 add the browser test to a step or relabel the box (M4B).
- STEP-M4A-280: the CI live job publishes Caddy on `127.0.0.1:443` only
  (`EHEM_PLAYGROUND_LOOPBACK=127.0.0.1` → `scripts/playground.compose.ipv4.yaml`,
  the port check run with `--only 127.0.0.1`) and reaches it as
  `https://test.localhost` through an `/etc/hosts` line — REQ-BUILD-008 as
  written — while the local harness keeps `127.0.0.1` + `[::1]` on 18443
  (the STEP-M4A-060 item above is still open). The job's hosts step requires
  Node's resolver to answer `test.localhost` with `127.0.0.1` and nothing
  else, so a `::1` beside it fails that step rather than reach.test later
  (review fix; the replay's stand-in applies from that step on). If the
  wording becomes "loopback 127.0.0.1 and ::1, dedicated port", the IPv4 mode
  can go. Observed on the dev host while replaying: `getaddrinfo` now answers
  `test.localhost` with `::1` then `127.0.0.1` and Node connects to
  `127.0.0.1` after a refused `::1` (the README's STEP-M4A-060 deviation
  paragraph says Node does not fall back; that held for an answer of `::1`
  only), but `tests/integration/reach.test.ts` "by IP address" uses the first
  address and fails there; the replay therefore stands in for the job's
  hosts line in Node (`scripts/replay-hosts.mjs`), and the job's check now
  refuses that answer.
- STEP-M4A-280: `NODE_EXTRA_CA_CERTS` is not set in the job, although the
  step notes named it beside `EHEM_TEST_CACERT`: with it set,
  `reach.test.ts` skips its check that the default trust refuses the module,
  and REQ-BUILD-008 asks for Caddy's root as the only extra anchor.
- STEP-M4A-280: the job runs on `ubuntu-24.04` (REQ-BUILD-008 notes), with
  the action majors the other workflows use (`checkout@v4`,
  `setup-node@v4`, `upload-artifact@v4`), `timeout-minutes: 45`,
  `concurrency: live-<ref>` without cancelling a running job, port 443 on
  the runner (none of the dev host's constraints apply there), a data key
  (`PG_DATA_KEY`) now in every generated `.env`, local runs included.
- STEP-M4A-280: `release.yml` does not wait for `live.yml` on a tag; the two
  run independently (REQ-BUILD-008 box 5 is the user's decision).
- STEP-M4A-280: the evidence of the job is a replay of the committed
  `live.yml` by `scripts/live-replay.mjs` (a small runner: `run:` steps with
  `bash -eo pipefail`, `if:`, `env:`, outputs, masks; stand-ins for the four
  actions) with a YAML-subset reader in `scripts/workflow-yaml.mjs` shared
  with the unit test (no YAML dependency; cross-checked against PyYAML on the
  three workflows, and `actionlint` 1.7.7 clean on `live.yml`). The
  GitHub-hosted run is first evidenced at the `v1.0.0-rc.1` push.
- STEP-M4A-280: the trace run at its finalisation set REQ-TEST-004 and
  REQ-TEST-012 to `verified` by the §3.2 rule while each keeps an open
  non-(M4B) box (REQ-TEST-004 box 6, the m3b-cycle decision; REQ-TEST-012
  box 5, the CI run at this step), and REQ-OPS-010 to `verified` with only
  its (M4B) box open. Same question as the STEP-M4A-270 item above.
- STEP-M4A-290: the scope-sets "overlapping sets" flake (STEP-M4A-230 item
  above) was a timing assumption of the test, not a race in
  `src/auth/session.ts`: two acquisitions run side by side and the order in
  which their proofs reach the device depends on when each Web Crypto
  signature completes (off the main thread); 1 in 40 runs reversed it in one
  process without load, 5 in 100 under load. The test now asserts the two
  logins in any order, two challenges, and that the second `keymgmt:list`
  call joined the first acquisition (its bearer). Nothing to decide.
- STEP-M4A-290: REQ-API-015 box 2 ("green on every M4A commit") is not
  ticked: 4 of the 52 commits that changed the surface inputs were red
  (b5e06f5, bfa6d33, d7edcf8, 87bf378: exports whose snapshot update came in
  the next commit of the same step); the last commit of every step is green.
  Reword to "green at the end of every M4A step" (then tick) or keep open.
- STEP-M4A-290: the CHANGELOG keeps one entry for 1.0.0, headed
  "1.0.0 — release candidate 1.0.0-rc.1 (2026-11-30)", rather than a
  separate `1.0.0-rc.1` section as these notes say, because REQ-BUILD-006
  and the CHANGELOG preamble say release candidates have no entry of their
  own. Alternative: a separate `## 1.0.0-rc.1` section (then REQ-BUILD-006's
  wording changes).
- STEP-M4A-290: the frozen snapshot is also pinned by SHA-256 in
  `tests/unit/surface.node.test.ts` (a further candidate that changes a
  frozen entry must update the file, the hash and the migration notes).
- STEP-M4A-290: gate tag check — two M4A REQs had no `implements:` tag:
  REQ-API-016 (now on the README link to the migration notes; the tag in
  `docs/MIGRATION-1.0.md` is outside the scanned locations) and REQ-TEST-009
  (now on the disposable URL guard in `tests/support/target-guard.ts`, which
  keeps the disposable suite off any non-loopback host such as the unit).
  Every M4A REQ has a `verifies:` tag.
- STEP-M4A-290: REQ-API-019 box 2 (key update: an empty description is sent
  as the removal) appears met by `keys.update` (`src/api/keymgmt.ts`) and
  `tests/unit/keys-update-import-derive.test.ts`, but no M4A step lists the
  box; not ticked here (REQ-API-019 is not in this step). Tick it or assign it.

**Condensed review list (M4A gate, 2026-11-30)** — the list above grouped by theme, one line per item with its step; also in the git-ignored `tmp/m4a-review-list.md` for the user.

#### A. REQs and documents approved under the standing approval

- 128 REQs cite "user decision 2026-11-29 (standing approval)": 118 `verified`, 8 `approved`, 1 `needs-reverify`, 1 `superseded` [decomposition, M4A-010…280]
- `approved` (open boxes, M4A gate or later): REQ-API-015, REQ-API-016, REQ-API-017, REQ-BUILD-008, REQ-TEST-007, REQ-TEST-009, REQ-TEST-014, REQ-TEST-015 [290 / M4B]
- `needs-reverify`: REQ-BUILD-006 (versions, the rc staging, the 1.0.0 tag) [290, M4B-020]
- `superseded`: REQ-TEST-005 by REQ-TEST-007 (virtual HEM) and REQ-TEST-009 (physical unit); REQ-API-008 by REQ-API-015 [decomposition]
- REQ-OPS-016…024 (ECDH HKDF, random, KDF, OTP generate/verify, X-Wing encaps/decaps, HPKE seal/open) read `draft` at the decomposition, were set `approved` by the lead; now `verified` rev 2, each with one (M4B) box [160, 170, 180, 190]
- M4 decomposition (ARCHITECTURE.md §10.1) and the impact analysis (`docs/M4-IMPACT-ANALYSIS.md`, §6.2) [decomposition]
- Architecture decisions taken by Claude (D19 and §4/§6): keep `node:https`; bind every non-DIAG operation; DIAG routes out of scope; `X-Request-ID` in; EPA handled where the OAS defines the reply, no slot helpers [decomposition]

#### B. Needs your choice — the conservative option was taken and a box left open

- Loopback wording: local harness publishes on 127.0.0.1 **and** [::1] port 18443; REQ-TEST-007 box 2 / REQ-BUILD-008 say "127.0.0.1 only" — reword (then tick) or go back to IPv4 only [060, 280]
- `scripts/m3b-cycle.mjs` (provision, wipe, reboot; M3B cancelled): keep, fold into the init helper, or remove — blocks REQ-TEST-004 box 6 [050, 240, 250]
- REQ-SYS-033 criterion 2 ("no other call reads the version") vs `system.recoverTls` reading it to refuse an EPA: reword REQ-SYS-033 or move the EPA check to the status [220]
- REQ-API-004 criterion 5: are the `genuine` tokens, the TLS-bundle `key` string and the attestation header `jwk` "opaque tokens" (tick) or does the REQ change [220, 230]
- Plain-HTTP door: the harness publishes HTTPS only (D-15); publish a loopback HTTP port or settle at M4B — REQ-NET-003 box 5, REQ-SYS-035 live box [220, 260]
- REQ-NET-011 box 4 (live CORS from headless Chromium on a disposable module) has no M4A step: add a step or relabel (M4B) [260, 270]
- REQ status rule: REQ-API-004, REQ-API-019, REQ-NET-003, REQ-NET-011, REQ-SYS-033, REQ-SYS-035, REQ-TEST-004, REQ-TEST-012 are `verified` by the §3.2 rule with one open non-(M4B) box each — should they read `needs-reverify` [270, 280]; REQ-TEST-009 joined them at the gate's trace run (2026-11-30: `approved` -> `verified` once the implements: tag on the disposable URL guard existed; its open box 'integration tests use only operations permitted unattended … review at the M4B gate' is not (M4B)-labelled), so the `approved` count in A is now 7 [290]
- REQ-API-015 box 2 ("surface test green on every M4A commit"): 4 of 52 surface-relevant commits were red (snapshot update one commit later in steps 180, 190, 210); every step's last commit is green — reword to "at the end of every step" (then tick) or keep open [290]
- REQ-API-019 box 2 (key update: an empty description is sent as the removal) looks met by `keys.update` and `tests/unit/keys-update-import-derive.test.ts`, but no M4A step lists it — tick or assign [290]
- REQ-SYS-012 statement says `ctx` 0..4 294 967 295; the library checks 0..2 147 483 647 (device clamps at int32, OAS 10589-10594) — amend the statement [080]
- Whether `release.yml` waits for `live.yml` on a tag (REQ-BUILD-008 box); today they run independently [280]
- `ext/token` 403 (clock not set): no automatic check-in + re-redeem, as the C SDK does; the error says what to do [200]
- 404 of a PPA-only operation stays `HemUnsupportedError` (404 as `cause`) also where it likely means "not found" [020]
- `cc_mode` never sent at provisioning, not offered (REQ-AUTH-022 rev 3); alternative an optional `ccMode` [050]
- `storage.unlock(slot, 'ro')` requests `storage:disk<N>`, not `storage:disk<N>:ro`; suffixed paths stay default, plain path by option [210]
- REQ-TEST-012 box 5 and REQ-BUILD-007 / REQ-BUILD-008 rc boxes wait for your `v1.0.0-rc.1` push (CI live run, staging, release page) [280, 290]

#### C. Claude's design choices (implemented; alternative recorded in the step)

- Every device 503 is `HemRemoteLockError` (also defrag "no RAM"), message names both readings [020, 240]
- `ProvisionResult.tokenIssued`; provisioning `ip` octets checked [050]
- No `auth.prefetch`: `auth.login(scopes)` with a set is the prefetch [070]
- `SessionInfo.scope` / `PendingApproval.scope` became `Scope`; new `SessionInfo.scopes` (typed break, in migration notes) [070]
- TSDoc scope grammar of the docs check, with parenthetical notes kept [070]
- Any-token call with nothing cached probes `inited` first when it is a fresh-device op, else logs in for `keymgmt:list` [070]
- Scope values quoted verbatim in errors (≤ 64 chars) [070]
- `system.checkFirmwareSupport()` (not `checkFirmware`), `FirmwareSupport`, `MIN_FIRMWARE_VERSION` [080]
- Health facts `keyStorageUsable`, `keyChainBroken`, `loggerOk`, `remoteLocked`; open string unions; optional `SelftestFlags`; `status()` requires `cc_mode` [080]
- Passphrase change: proof form from the token `sub`; master session keeps tokens; one whole repeat after a 401; `{"updated":false}` resolves [090]
- New exports `HPKE_KEY_TYPES`, `IMPORT_KEY_MODES`/`ImportKeyMode`, `IMPORT_PUBKEY_BYTES`; `KeyDetails.type` optional; 406/400/409 re-messaged [100]
- `keys.update` field by field, neither field → `HemValidationError('params')`, `null` refused [110]
- `keys.derive` keeps scope `keymgmt:gen` and the echo guard; `peer: null`/`{}` refused; no local derive helper [120]
- `keys.createWithRecord` / `keys.deriveWithRecord` → `CreatedKey`; `listAll(ListAllKeysOptions)` [130]
- ExDSA local rules (Ed25519ctx ctx, ECDSA digest size, `det`); `MAX_EXDSA_SIGNATURE_BYTES`; 70-byte peer cap on every agreed-key op [140]
- Removed agreed-key `ctx` refused at run time; `iv` required in types; `CIPHER_ALGORITHMS` in contract order; `MAX_AAD_BYTES`, `MAX_HKDF_SALT_BYTES` [150]
- `crypto.ecdhHkdf` separate call, `HkdfDerivation {salt, info, length}`; raw-ECDH 403 message names both remedies; reply checks [160]
- `crypto.random(length?)`; `crypto.kdf(KdfParams)`; OTP discriminated union and reply step checks; all four `sensitive` [170]
- `mlkemDecaps` returns `{alg, sharedSecret}` (break); X-Wing reuses ML-KEM result types; ML-DSA mode/msg/ctx checks [180]
- HPKE: `hpkeSeal` union of recipient forms, three operation descriptions by `variant`, suite/KEM reply checks fail closed [190]
- REQ-API-019 read as covering fixed-size optional binaries (wrap `iv`, decrypt `tag`) [190]
- `mobileApproval` `ctx`/`note` checked at construction [200]
- `logger.keyChallenge`, stand-alone `verifyLoggerKeyProof`; `logger.list` needs `offset`/`listed`; cut-off download → `HemProtocolError` [210]
- `system.bootstrapEpa` with a PPA guard; `importTls` refusals before sending; `wipe({mode:'factory'})`; recoverTls attestation on the `system:config` token; strict `genuine` pattern; new size exports [220]
- `system.attestation({nonce})` option; `attestationToken` keeps the kid case; typed decoded token, no verify helpers; `pop` sizes for some key [230]
- `HemDefragRefusedError` for the reclaim-report 409; `defragStart` outcome rules; restarting calls: a dropped login is `HemUnreachableError` [240]
- Upload deadline helper `uploadDeadlineMs` (exported); upgrade scopes unchanged; leftover `checkDashboard` result discarded once [250]
- `CallOptions.requestId` on the call's own requests and approval requests, never on a login or the `inited` probe [260]
- Coverage milestone column = milestone of the call; `KNOWN-ISSUES.md` holds the five 1.3.1 behaviours as `OPEN` entries [270]
- CI live job: IPv4-only mode on 443, no `NODE_EXTRA_CA_CERTS`, ubuntu-24.04, replay runner as local evidence [280]
- Gate: the `1.0.0` CHANGELOG entry is headed "release candidate 1.0.0-rc.1" instead of a separate rc entry (REQ-BUILD-006: candidates have no entry of their own) [290]
- Gate: the frozen snapshot `tests/surface/public-api-1.0.0.txt` is also pinned by SHA-256 in the surface test [290]
- Gate: `implements: REQ-TEST-009` added on the disposable URL guard; `implements: REQ-API-016` on the README link [290]
- Gate: the "overlapping sets" flake was a test assumption (login order of two concurrent acquisitions depends on Web Crypto completion), not a session race; test made order-independent [290]

#### D. Simulator differences (docs/FW-1.3.1-DIFFERENCES.md) to settle at M4B

- D-01 TLS on the HTTPS port (Caddy, not the device's TLS 1.3 / keystore cert) [060]
- D-02 device RTC vs uptime clock rules [060]
- D-03 login-challenge check order on an uninitialised module [060]
- D-04 after shutdown the proxy answers 502, not silence [060]
- D-05 check-in cloud actions and `newcrt` not exercised [080]
- D-06 no release CIDs `fwc`/`blc` in `version` [080]
- D-07 selftest `repo_stats` values [080]
- D-10 HMAC verify with an asymmetric kid: 404 vs `verified:false` [030]
- D-11 busy window after `auth/init` (OAS-internal conflict) [060]
- D-13 HTTP layer / TLS 1.3 suite differences [260]
- D-14 HSTS / DoS-protection defaults [080]
- D-15 factory wipe and plain HTTP (no HTTP port published) [220]
- D-16 `version.fwk` vs check-in `aud` [080]
- D-17 user-key change with a bad proof: reply body [090]
- D-18 search envelope without `invalid` [100]
- D-19 updated key keeps its list position [110]
- D-20 HPKE seal to an ED25519 pair: 403 vs 400 [190]
- D-21 `ext/mac` low-order `epk`: 400 vs 500 [200]
- D-22 `ext/validate` low-order `epk` check order [200]
- D-23 audit-log line terminator [210]
- D-24 `gen_csr` reply [220]
- D-25 TLS import on an initialised module (test skipped) [220]
- D-26 provisioning certificate on an uninitialised module [220]
- D-27 TLS recovery through the provisioning cloud (test skipped) [220]
- D-28 HTTPS bootstrap once per power-up [220]
- D-30 defrag report and start [240]
- D-31 upgrade family (image signature, install, usbmode) [250]
- Simulator only, nothing to settle on the device: D-08 `storage_mode`, D-09 rate / key count, D-12 attestation chain, D-29 attestation `assurance` / signer

#### E. REQs `verified` whose (M4B) boxes are still open (the physical 1.3.1 run, STEP-M4B-010)

- REQ-API-002, -005, -011, -013 [M4B-010]
- REQ-AUTH-006, -009, -014, -015, -021, -022, -024, -029, -031 [M4B-010]
- REQ-KEY-001…010, -012 [M4B-010]
- REQ-NET-009, -011, -012 [M4B-010]
- REQ-OPS-002, -003, -005…024 [M4B-010]
- REQ-SYS-001, -002, -003, -005, -008…011, -013…016, -018, -019, -022, -025…027, -030…033, -035…042 [M4B-010]
- REQ-TEST-010, -011, -016 [M4B-010]
- Also `approved` with (M4B) boxes: REQ-TEST-009 (the unit), REQ-TEST-014 box 4, REQ-API-015 box 6 and REQ-BUILD-006 (1.0.0 release gate, STEP-M4B-020), REQ-BUILD-008 pin box (M4B-020)

**Definition of done**
- [x] Gate evidence: `npm run check` counts, both-leg live log, coverage and tag checks.
- [x] Surface frozen at the RC build; migration notes re-checked.
- [x] Version, CHANGELOG `1.0.0-rc.1`, tag message draft handed to the user; staged package approved and verified from the registry; the tag's `live.yml` run green (or its failure turned into a fix step). — 2026-12-02: the user tagged and pushed `v1.0.0-rc.1` (2026-11-30) and approved the staged package; installed from the registry (1.0.0-rc.1, attestation verified, `dist/` byte-identical to the tagged build); release page integrity equals the registry's. The tag's `live.yml` run 46443152183 failed only in its job-summary step; the fix (0b8d730, with a regression test) was made in this step rather than a separate one, and the fixed workflow ran green on both legs (dispatched on `development`, run 46974958222). A green tag-push run is left to the next tag (STEP-M4B-020).
- [x] Review list of the standing approvals delivered to the user.
- [x] Trace matrix regenerated; gate recorded in §10. — 2026-11-30: gate recorded in ARCHITECTURE.md §10 (M4A) as passed pending the user's tag; trace matrix regenerated after the review fix and the gate re-run (stamp 'STEP-M4A-290 gate passed (2026-11-30)'; 169 REQs, 0 orphans, 0 broken anchors; REQ-TEST-009 set `verified` by the script).
