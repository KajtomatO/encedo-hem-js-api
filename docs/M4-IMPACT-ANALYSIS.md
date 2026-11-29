# M4 impact analysis — firmware 1.3.1, release 1.0.0

Date: 2026-11-29. Procedure: REQUIREMENTS-MANAGEMENT.md §6.2, one section
per requirement area. Contract: `ref/api/hem-api-1.3.1.yaml` ([OAS];
citations are `OAS <line>` of that file; SHA-256 and provenance in
`ref/api/README.md`). Other sources are cited as whole repositories:
[C-SDK] = https://github.com/KajtomatO/encedo-hem-c-api; the virtual HEM
https://github.com/encedo/hem-playground is the test vehicle, not a source.

**Decisions (user decision 2026-11-29):**

1. Standing approval for the session: REQ drafts, revisions and
   supersessions, the M4 decomposition (ARCHITECTURE.md §10.1) and this
   impact analysis. New REQs → `approved`; meaning changes → revision bump
   and `needs-reverify`, "re-approved: user decision 2026-11-29 (standing
   approval)" in the Rationale; obsolete REQs → `superseded` with
   `superseded_by` (the successor carries `supersedes`); record-only edits
   → revision bump, status kept.
2. Firmware 1.3.x only; firmware 1.2.2 dropped (0.2.1 stays its last
   release). New SDK version 1.0.0, first candidate `1.0.0-rc.1`; breaking
   changes allowed in this one release, with migration notes, then the
   public surface re-freezes.
3. M3B cancelled (an upgrade to 1.3.1 makes the 1.2.2 key storage
   unreadable, OAS 452-463). Open `(M3B)` boxes — and the open `(M2B)` box
   of REQ-KEY-009 — are re-labelled `(M4B)` ("carried from M3B — user
   decision 2026-11-29"), rewritten as virtual-HEM criteria, or closed
   ("resolved by decision 2026-11-29: <reason>").
4. Milestone M4: M4A = implementation, unit tests and unattended live runs
   on a local disposable virtual HEM, ending with `1.0.0-rc.1`; M4B =
   physical validation of the candidate on a 1.3.1 device with the user,
   then 1.0.0. Physical-unit criteria carry `(M4B)`.
5. Virtual-HEM policy: a fresh self-hosted module per run (locally and per
   CI job, policy matrix `0x0` / `0x7`); disruptive tests run automatically
   only against a disposable loopback module the run created, behind
   `EHEM_TEST_DISPOSABLE=1` and a parsed-loopback-host guard; hosted
   `*.playground.ence.do` modules are never a test target; contact with
   `api.encedo.com` allowed; the CI live job runs on `workflow_dispatch`
   and `v*` tags only.
6. Before the M4B gate the local and CI live runs are pinned to a
   hem-playground commit or tag; until then the reference commit is
   `f475f49` (reports `Encedo nGINE FW v1.3.1-sim`).
7. Decisions taken by Claude under the standing approval: keep the
   `node:https` device transport; bind every non-DIAG 1.3.1 operation (77);
   DIAG routes out of scope; optional caller-supplied `X-Request-ID` in;
   EPA behaviour handled where [OAS] defines the reply, no EPA slot helpers.

**Status note:** REQ-OPS-016 … 024 were written as `draft` by the drafting
agents; the lead set them to `approved` on 2026-11-29 under the user's
standing approval for this session ("For this session: I approve all.").


## Area API — impact analysis (§6.2) for firmware 1.3.1 / release 1.0.0

Changed items: REQ-API-002, 004, 005, 007, 009, 010, 011, 012, 013 (meaning
changes → `needs-reverify`, re-approved: user decision 2026-11-29 (standing
approval)); REQ-API-008 and REQ-API-014 superseded (by REQ-API-015 and
REQ-API-017); REQ-API-003 and REQ-API-006 record-only (citations, rationale;
stay `verified`); REQ-API-001 unchanged. New, `approved`: REQ-API-015 … 020.
Citations are `OAS <line>` of `ref/api/hem-api-1.3.1.yaml` (SHA-256
`6c2b6b27…072e`).

| REQ | Change | Why (OAS lines) | Action | Step |
|---|---|---|---|---|
| REQ-API-001 client construction | none | no contract content (URL scheme, no global state) | no action | — |
| REQ-API-002 typed errors | meaning: statement adds a 404 not-found class and a 503 remote-lock class; 406 narrowed, 409 widened; criteria 1 and 3 rewritten and un-checked; new criteria for the subclassing, class TSDoc, live virtual-HEM cases and (M4B); the (M1B) box kept as a 1.2.2 record | status table OAS 334-358; clean-up 434-435; busy 157-166; 503 357; live cases 818, 4622-4630, 5114-5118, 6541-6546 | rework `src/errors.ts` (`errorFromStatus`, `HemErrorCode`, exports), class TSDoc sweep; re-verify the 8 `verifies:` tests | STEP-M4A-020, STEP-M4A-100, STEP-M4A-270, STEP-M4B-010 |
| REQ-API-003 empty error bodies | record-only: rationale (`charset=utf-8`, the listed error bodies), source → OAS | OAS 326-327 | no rework; existing tests re-run | STEP-M4A-020 |
| REQ-API-004 binary as bytes | meaning: new criterion for base64url nonce path segments; criterion "no base64 text" un-checked and widened to the CSR fields (base64 DER, not PEM — breaking for `csr: string`) | OAS 362-378; CSRs 9697, 10696, 10723 | codec base64url for path segments; `csr` → `Uint8Array` in provisioning / CSR / attestation results; migration item | STEP-M4A-040, STEP-M4A-050, STEP-M4A-210, STEP-M4A-220, STEP-M4A-230 |
| REQ-API-005 input limits | meaning: label 1..64, description ≤ 128 B, decrypt/unwrap 2064 B, JSON ≤ 128 structural tokens and depth 8; criteria 1-2 un-checked/rewritten; live + (M4B) criteria; (M1B) box kept as 1.2.2 record | OAS 104-106, 377-378, 11397-11415, 5391, 5819, 6091, 6239, 6384, 6524 | rework `src/codec/validate.ts` constants and pre-checks; re-verify 51 `verifies:` tests | STEP-M4A-040, STEP-M4A-100, STEP-M4B-010 |
| REQ-API-006 tolerant parsing | record-only: "the reference" is now the OAS; rationale on the virtual-HEM difference log | OAS 85-86 | none | STEP-M4A-010 |
| REQ-API-007 operation docs | meaning: new criteria for the any-valid-token wording, multi-value scopes, M4 milestone | OAS 244-257, 263-268 | extend the operation-docs check; TSDoc `Token scope:` lines | STEP-M4A-070, STEP-M4A-270 |
| REQ-API-008 additive semver | superseded by REQ-API-015 (`superseded_by` set); open box closed "resolved by decision 2026-11-29" | removals forced by OAS 436, 437, 11708-11709; user decision 2026-11-29 | surface test re-pointed by the successor; **REQ-BUILD-006 `depends_on` REQ-API-008 → BUILD owner should re-point to REQ-API-015** | STEP-M4A-010 |
| REQ-API-009 no secret logging | meaning: statement adds "secret operation outputs"; new criteria for malformed replies of secret-returning operations and the passphrase-change proof | OAS 5572, 6144, 6435, 6575, 6739, 6872-7005, 7006-7332, 7488 | `sensitive` on every secret-returning spec (pre-existing gap for ML-KEM in `src/api/crypto.ts`) | STEP-M4A-090, STEP-M4A-150, STEP-M4A-160, STEP-M4A-170, STEP-M4A-180, STEP-M4A-190 |
| REQ-API-010 target version | meaning: constant `1.3.1`; README firmware-1.3.x-only + upgrade wipe note; no `hem-api-1.2.2.yaml` contract citations in `src/` | OAS 11, 14, 452-463; user decision 2026-11-29 | `src/index.ts` constant; README; source comments | STEP-M4A-010, STEP-M4A-270 |
| REQ-API-011 hardware-build errors | meaning: "MSC only" → "PPA only" list from the OAS build markers; attestation and usbmode leave it; EPA upload 400 → `HemUnsupportedError` naming both causes; check_fw 404 two causes; live (PPA) + (M4B) criteria; (M2B) box kept as 1.2.2 record | OAS 26-35, 78, 107, 346, 2624, 2784, 2919, 2979, 3091, 3151, 3206, 3228, 3278, 3366, 3485, 7812-7963, 8110-8293 | drop `mscOnly` on attestation; add upload-400 translation; **REQ-SYS-018 (attestation) depends on REQ-API-011 — SYS owner to drop the mass-storage criterion** | STEP-M4A-020, STEP-M4A-210, STEP-M4A-220, STEP-M4A-250, STEP-M4A-270, STEP-M4B-010 |
| REQ-API-012 dedicated destructive calls | meaning: list grows by the key-storage reclaim start; factory wipe only by an explicit wipe argument; "five" criterion un-checked | OAS 2235, 2318-2325, 10545-10558, 4016-4040 | `destructive-calls` test: six methods, factory-mode argument, separate defrag check/start | STEP-M4A-050, STEP-M4A-220, STEP-M4A-240, STEP-M4A-250 |
| REQ-API-013 restart drop is success | meaning: factory wipe and reclaim start (202 restarts, 200 does not) added; token-cache criterion un-checked and rewritten; new disposable virtual-HEM criterion; the open (M3B) box re-labelled (M4B) "carried from M3B — user decision 2026-11-29" (connection handling not observable behind the virtual HEM's proxy) | OAS 298-308, 341, 2318-2321, 3113-3124, 3239-3250, 3876-3877, 3912-3931, 4026, 4069, 4075 | restart helper that parses a body and restarts only on 202 | STEP-M4A-220, STEP-M4A-240, STEP-M4A-250, STEP-M4B-010 |
| REQ-API-014 coverage 1.2.2 | superseded by REQ-API-017 | 94 operations in OAS 626-8948 | coverage test and `docs/COVERAGE.md` rebuilt by the successor | STEP-M4A-270 |
| REQ-API-015 (new) re-freeze at 1.0.0 | new, supersedes REQ-API-008: 0.2.1 snapshot kept, working snapshot until the RC gate, freeze at 1.0.0-rc.1, additive after | user decision 2026-11-29; OAS 346, 436, 437, 11708-11709 | surface test and snapshot files | STEP-M4A-010, STEP-M4A-290, STEP-M4B-020 |
| REQ-API-016 (new) migration notes | new: every removal / incompatible change / changed outcome 0.2.1 → 1.0.0, checked by a test against the 0.2.1 snapshot | OAS 108, 339, 346, 434-438, 452-463, 478-480, 11397-11415, 11662-11679, 11708-11709 | `docs/` migration document; every changing step adds its items | STEP-M4A-010, STEP-M4A-270, STEP-M4A-290, STEP-M4B-020 |
| REQ-API-017 (new) coverage OAS 1.3.1 | new, supersedes REQ-API-014: 94 operations, 73 bound, 21 DIAG-only out of scope; no "not called" row (plain `storage/unlock` bound); SHA-256 check | OAS 34, 626-8948 | coverage test reads the vendored OAS | STEP-M4A-270, STEP-M4A-290 |
| REQ-API-018 (new) strict base64 sent | new: base64 strings forwarded to the device canonical (re-encode or refuse); strict decoder for caller input | OAS 362-376, 416-417 | strict decoder in `src/codec/base64.ts`; binding instance REQ-AUTH-014 (`epk`) | STEP-M4A-040, STEP-M4A-200 |
| REQ-API-019 (new) empty optional binaries | new: an empty `Uint8Array` for an optional binary is refused; key-update description is the exception | OAS 11662-11679, 12404, 12612, 12617, 12730, 11499-11503, 11573-11574, 478-480 | generic check in the codec; each binding applies it | STEP-M4A-040, STEP-M4A-150, STEP-M4A-170, STEP-M4A-180, STEP-M4A-190 |
| REQ-API-020 (new) UTF-8 byte limits | new: byte limits on text measured in UTF-8 | OAS 233, 1318-1326, 9502 | UTF-8 length helper; binding instances (REQ-AUTH-014 `ctx` / `note`, provisioning fields) | STEP-M4A-040, STEP-M4A-050, STEP-M4A-200 |

Affected through `depends_on` (owned by other areas, no edit here): REQ-API-002
is a dependency of AUTH-001, 008, 015, 021, 024, 028, NET-003, 004, 005, 006,
010, 011, OPS-004, SYS-005 — the 404 / 503 classes change what those bindings
raise; REQ-API-005 of AUTH-006, 014, 028, 031, KEY-001, 003, 006, 008, 009,
OPS-001…003, 005…010, 013, 014 — the new limits apply; REQ-API-011 of SYS-010,
011, 018, 019, 020, 021, 023, 024, 025, 030, 031 — SYS-018 (attestation) is
no longer PPA-only; REQ-API-012 / 013 of SYS-012, 016, 022, 026, 028, 029;
REQ-API-008 of BUILD-006 (re-point to REQ-API-015).

Done steps whose `implements` hit the changed set (none reopened; the rework
is carried by the new M4A steps above): STEP-M1A-010, 030, 040, 050, 100, 120,
130, 220, 230, 240, 250; STEP-M1B-060, 080, 130; STEP-M2A-070, 090;
STEP-M2B-060; STEP-M3A-010, 020, 120, 130. Tag counts in `src/` + docs /
`tests/` (implements / verifies): API-002 2/8, 004 2/12, 005 6/51, 007 1/4,
008 1/5, 009 2/8, 010 2/3, 011 3/14, 012 5/5, 013 3/15, 014 2/4.

Open (M3B)/(M2B) boxes of the area: REQ-API-013's (M3B) box → (M4B), carried
from M3B — user decision 2026-11-29. No (M2B) box is open in this area
(REQ-API-011's (M2B) box is checked and kept as a firmware 1.2.2 record).

## AUTH — impact analysis (REQUIREMENTS-MANAGEMENT.md §6.2), firmware 1.3.1

Trigger: the contract moves from `ref/api/hem-api-1.2.2.yaml` to
`ref/api/hem-api-1.3.1.yaml` (user decision 2026-11-29, decision 2). All
REQ edits below are applied under user decision 2026-11-29 (standing
approval): meaning changes → `needs-reverify` with a revision bump and the
note "re-approved: user decision 2026-11-29 (standing approval)" in the
rationale; record-only edits → revision bump, status kept; new REQs →
`approved`. "OAS n" = line of `ref/api/hem-api-1.3.1.yaml`.

### Changed and new requirements

| REQ | Change | Why (OAS lines) | Action | Step |
|---|---|---|---|---|
| REQ-AUTH-001 passphrase login | record-only (rev 5) — citations to the 1.3.1 flow; 409 also "busy", 401 also "remote lock" noted | flow unchanged (632-850); challenge fields 9384; login claims 9454-9456; busy 157-166, 716-717; remote lock 709-711 | none (stays verified); re-run by the baseline live run | STEP-M4A-060, STEP-M4B-010 |
| REQ-AUTH-002 eJWT format | record-only (rev 4) — vector unchanged; array `scope` claim is REQ-AUTH-029's; no `ctx`/`nbf` sent | request JWT form 216-219, 9443-9450; `aud` ignored 9456; header claim rule 827; `iat` = now 768 | none (stays verified); vector re-checked when the set claim lands | STEP-M4A-070 |
| REQ-AUTH-003 PBKDF2 | record-only (rev 5) — citations | key compared with `userkey`/`masterkey` 9458-9466; X25519 key check at init 9586-9595 | none | STEP-M4A-060 |
| REQ-AUTH-004 token cache | **meaning change** (rev 4): one entry per scope **set**, served by containment; 300 s fallback when no expiry was requested; a dropped scope drops every entry that contains it | token scope string or array of 1..8, exact match, first match grants 228, 244-251; `ext/token` claim type ≠ requested type 1446-1448; 5 min default 231, 1455-1458 | rework session cache (`src/auth/session.ts`), `forget` on key delete; 3 of 5 boxes un-checked and rewritten, 1 added | STEP-M4A-070 |
| REQ-AUTH-005 scope selection | **meaning change** (rev 7): a token whose scope **contains** the value; bindings may declare a two-value set; 1.3.1 operation table | exact match 244-251, 286; X-Wing / HPKE `ext_kid` need both values 7197-7198, 7275-7276, 7376-7377, 7507-7508; all non-DIAG ops bound (decision 7) | rework `OperationSpec.scope` (value / set / any), table test over the 1.3.1 list; 1 box rewritten, 2 added | STEP-M4A-070, STEP-M4A-180, STEP-M4A-190, STEP-M4A-270 |
| REQ-AUTH-006 token lifetime | **meaning change** (rev 5): configurable up to 43 200 s; above → `HemValidationError`; TSDoc states the cap and the `trusted_ts`-off caveat; 1.2.2 "no cap up to 7 days" kept as history | 12 h cap / 5 min default 231, 484-489, 9474-9485; clock caveat 741-768 | rework `validateLifetime` (`src/client.ts`, `src/auth/login.ts`); 2 boxes + 1 live + 1 (M4B) added | STEP-M4A-070, STEP-M4B-010 |
| REQ-AUTH-007 renewal | record-only (rev 5) — the margin applies per entry | expired token → 401 204-214 | none | STEP-M4A-070 |
| REQ-AUTH-008 re-auth on 401 | **meaning change** (rev 5): drop the rejected **entry** and re-acquire its whole set; remote lock as a cause | per-boot key, reboot or remote lock `L` 216-221; user key locked until power-up 709-711 | rework 401 path in the session; 1 box rewritten, 1 unit + 1 disposable live box added | STEP-M4A-070, STEP-M4A-250 |
| REQ-AUTH-009 clock recovery | **meaning change** (rev 5): an `exp` < 1631050000 (uptime clock) is no drift evidence; 403 = `trusted_ts` on + clock unset; with `trusted_ts` off a login sets the clock from `iat` | 643-646, 685-687; uptime `exp` 9387-9389; clock rules 741-768, 9486-9493; `trusted_ts` 9606-9609 | rework `showsDrift` (`src/auth/recovery.ts`); 1 unit box, 1 disposable live box, 2 (M4B) boxes added | STEP-M4A-070, STEP-M4A-250, STEP-M4B-010 |
| REQ-AUTH-010 roles | boxes rewritten (rev 6): the M1B→M3B master box becomes a disposable virtual-HEM criterion (the run knows the master passphrase) | role by key 707-711; `M` refused by keymgmt / crypto (e.g. 4172, 4577, 5358), accepted by config 2048-2049, 2232-2233 and random 257 | no code; live test with the init helper's master passphrase | STEP-M4A-060, STEP-M4A-070 |
| REQ-AUTH-011 credentials | record-only (rev 5) — `eid` is the constant EncedoID | 9402-9406 | none | STEP-M4A-070 |
| REQ-AUTH-012 no bearer on public ops | record-only (rev 4) — rationale confirmed by 1.3.1 | header validated whenever present 204-214; `security: []` 641, 713, 861, 930, 1309, 1414; any header 401 before init 877-881 | none | STEP-M4A-070 |
| REQ-AUTH-013 single flight | record-only (rev 4) — "same scope" = same set | login padding 734-739 | none (set case is REQ-AUTH-029's criterion) | STEP-M4A-070 |
| REQ-AUTH-014 ext/request | **meaning change** (rev 4): scope grammar + arrays; strict canonical `epk`; `ctx` 1..64 / `note` 1..128 UTF-8 **bytes**, refused (400) not dropped; `ctx` bound into the nonce | 362-372, 413-414, 1318-1326, 1374-1379, 9844-9873; sealing for first 8 apps 1337-1344 | rework `requestApproval` validation + TSDoc; 2 boxes rewritten, 3 added (doc, live, (M4B) ctx echo by the real app) | STEP-M4A-200, STEP-M4B-010 |
| REQ-AUTH-015 ext/token | **meaning change** (rev 6): 401 incl. `ctx` mismatch (nonce kept); 406 incl. scope rules; 409 busy; cached under the requested **set**; 300 s fallback | 1432-1438, 1503-1504; 1446-1454, 1515-1525; 1526-1528; lifetime 1455-1458 | rework error texts, set caching, fallback expiry (`src/api/auth-api.ts`, `src/client.ts`); 2 boxes rewritten, live (simulated authenticator) + (M4B) added | STEP-M4A-200, STEP-M4B-010 |
| REQ-AUTH-016…020 | unchanged (broker / relay side, not the device contract) | broker not in the OAS; set and `ctx` aspects live in REQ-AUTH-014, -015, -029 | none; not edited | — |
| REQ-AUTH-021 init challenge | **meaning change** (rev 3): already initialised = **409** (`HemDeviceStateError`); `genuine` optional (breaking type change, allowed in 1.0.0) | 863-864, 869-875, 909-911, 9408-9428 | rework `AUTH_INIT_CHALLENGE.required`, `InitChallenge.genuine?`, TSDoc; (M3B) box → disposable live box + (M4B) carried | STEP-M4A-050, STEP-M4A-060, STEP-M4B-010 |
| REQ-AUTH-022 provisioning | **meaning change** (rev 3): field limits 63/63/55/127 bytes, `storage_mode` enum, `ip` pattern, sectors; 409 already-initialised/busy/FLS; 406 retryable (still uninitialised); 500 may be initialised; 200 without `token` = success; `csr` as DER bytes (breaking); `cc_mode` never sent; post-init busy window documented, no wait | 157-166, 920-1056, 943-946, 966-969, 1035-1054, 9565-9704 | rework `provisionConfig`, `AUTH_INIT.required`, `ProvisionResult`, error rewrites, TSDoc; 3 boxes rewritten, 2 added; (M3B) box → disposable live box + (M4B) carried | STEP-M4A-050, STEP-M4A-060, STEP-M4B-010 |
| REQ-AUTH-023 ext/init | boxes rewritten (rev 3): (M3B) → live box on the local virtual HEM | exact scope, role `U` 1068-1070; low-order `epk` 400 1075, 1080-1082; strict base64 362-372 | docs only (400 / 409 causes) | STEP-M4A-200 |
| REQ-AUTH-024 ext/validate | **meaning change** (rev 3): 409 = already paired / storage full / busy; 406 = storing failed; no 8-app cap; 400 / 500 may come with the key stored | 1152-1156, 1164-1165, 1190-1229, 1337-1344 | rework the 406 rewrite (`src/api/auth-api.ts`), add 409 / 400 / 500 texts, TSDoc; 1 box rewritten, 2 added; (M3B) → disposable live box (simulated authenticator) + (M4B) carried | STEP-M4A-200, STEP-M4B-010 |
| REQ-AUTH-025 ext/mac | boxes rewritten (rev 3): (M3B) → live box on the local virtual HEM | 1233-1251; low-order `epk` 500 1292-1294 | docs only (500 cause) | STEP-M4A-200 |
| REQ-AUTH-026 pairing relay | boxes relabelled (rev 3): (M3B) → (M4B), carried from M3B | broker unchanged; device side in REQ-AUTH-023/024 | none | STEP-M4A-200, STEP-M4B-010 |
| REQ-AUTH-027 explicit login | **meaning change** (rev 3): `auth.login` takes one value **or a set** and is the library's prefetch | 228, 263-268 | rework `auth.login` signature, `SessionInfo.scope` for a set; 3 boxes added | STEP-M4A-070 |
| **REQ-AUTH-028** (new) scope grammar | client-side check of values and sets before any request; residual device 400 names the scope | 263-287, 409-410, 719-726, 734-739, 812-817, 9199-9226 | implement validator at every entry point | STEP-M4A-070, STEP-M4A-200 |
| **REQ-AUTH-029** (new) scope-set acquisition | one login / one approval per set; string for one value, JSON array for more | 228, 244-251, 263-268, 770-772, 1342, 1446-1448, X-Wing / HPKE lines | implement in eJWT, session, approval calls | STEP-M4A-070, STEP-M4A-200, STEP-M4B-010 |
| **REQ-AUTH-030** (new) any-valid-token operations | reuse the most recent unexpired token, else log in for `keymgmt:list` | 252-257, 616, 6886-6889; quirk 20 | implement "any token" in `OperationSpec` / session; used by random, HPKE seal to a pubkey, attestation GET / POST without `kid` | STEP-M4A-070, STEP-M4A-170, STEP-M4A-190, STEP-M4A-220, STEP-M4A-230 |
| **REQ-AUTH-031** (new) provisioning policy | `ProvisionConfig.policy` names, deduplicated, fixed order; unknown → `HemValidationError` | 380-384, 939, 1005-1007, 9658-9664 | implement option + exported policy-name type (shared with REQ-SYS-008); drives the 0x0 / 0x7 policy matrix | STEP-M4A-050, STEP-M4A-060, STEP-M4B-010 |

### Affected code and tests (from the `implements:` / `verifies:` tags)

- REQ-AUTH-004 / -008 / -027: `src/auth/session.ts`; tests/unit/session.test.ts,
  reauth.test.ts, auth-login.test.ts, mobile-login.test.ts, crypto.test.ts,
  crypto-sign-verify.test.ts; tests/integration/login-session.test.ts;
  tests/attended/power-cycle.test.ts (1.2.2 attended, superseded by the
  disposable reboot test).
- REQ-AUTH-005: `src/auth/session.ts` and the scope table test
  tests/unit/conformance.test.ts plus ~20 binding unit tests that assert the
  scope (they keep passing; the table grows with the new bindings).
- REQ-AUTH-006 / -009: `src/auth/login.ts`, `src/auth/recovery.ts`,
  `src/client.ts`; tests/unit/login.test.ts, clock-recovery.test.ts.
- REQ-AUTH-014 / -015: `src/api/auth.ts`, `src/api/auth-api.ts`,
  `src/auth/approval.ts`, `src/client.ts`; tests/unit/approval-calls.test.ts,
  tests/attended/mobile-approval.test.ts.
- REQ-AUTH-021 / -022 / -031: `src/api/auth.ts`, `src/api/auth-api.ts`,
  `src/auth/ejwt.ts`; tests/unit/provisioning.test.ts; scripts/m3b-cycle.mjs
  (seed of the virtual-HEM init helper).
- REQ-AUTH-024: `src/api/auth-api.ts`, `src/auth/pairing.ts`;
  tests/unit/pairing-calls.test.ts, pairing.test.ts.
- Public surface (REQ-API-015 re-freeze, migration notes REQ-API-016):
  `InitChallenge.genuine` optional, `ProvisionResult.csr` bytes,
  `ProvisionConfig.policy` + policy-name type, `auth.login` / approval calls
  taking sets, `SessionInfo.scope` for a set, lifetime refusal above 12 h.

Done steps that implemented these REQs (STEP-M1A-060, -120, -130, -140,
-150, -190, -200, -210; STEP-M1B-050, -090, -110, -130; STEP-M3A-040, -100,
-110) are not reopened: the rework is carried by the new M4A steps named in
the table (§6.2 step 5, "create new steps").

### Open device boxes (decision 3)

| REQ | Box before | Disposition |
|---|---|---|
| REQ-AUTH-010 | (M3B) master login, carried from M1B | rewritten: disposable virtual HEM (the run provisions the master passphrase) |
| REQ-AUTH-021 | (M3B) challenge from a factory-fresh device | rewritten: disposable virtual HEM; plus (M4B) physical challenge with non-empty `genuine`, carried from M3B |
| REQ-AUTH-022 | (M3B) init JWT layout + login afterwards | rewritten: disposable virtual HEM; plus (M4B) physical provisioning, carried from M3B |
| REQ-AUTH-023 | (M3B) pairing request returned | rewritten: local virtual HEM (stores nothing, no phone) |
| REQ-AUTH-024 | (M3B) real phone paired | rewritten: disposable virtual HEM with the simulated authenticator; plus (M4B) real phone, carried from M3B |
| REQ-AUTH-025 | (M3B) MAC verifies | rewritten: local virtual HEM |
| REQ-AUTH-026 | (M3B) real phone via default relay | relabelled (M4B), carried from M3B |

No AUTH box was closed as obsolete; AUTH has no (M2B) box.

### Choices made by Claude under the standing approval (for the STEP-M4A-290 review list)

1. Token lifetime above 43 200 s is refused (`HemValidationError`), not
   left to the device's silent cap (REQ-AUTH-006).
2. `cc_mode` is never sent at provisioning; CC mode is kept, as in [C-SDK]
   (REQ-AUTH-022).
3. Provisioning `user` follows the device limit of 63 UTF-8 bytes (was 1..32
   characters) (REQ-AUTH-022).
4. `ProvisionResult.csr` becomes DER bytes, aligned with REQ-API-004's CSR
   rule (REQ-AUTH-022).
5. The fallback login scope of the any-token operations is `keymgmt:list`
   (the C SDK uses `keymgmt:search`, which the Encedo app shows as unknown,
   quirk 20) (REQ-AUTH-030).
6. `auth.login` takes a set and is the prefetch; no separate prefetch call
   (REQ-AUTH-027).
7. An approved token is cached under the requested set without reading its
   `scope` claim, as [C-SDK]; whether the real app narrows a set is an
   (M4B) observation (REQ-AUTH-015, REQ-AUTH-029).
8. Not proposed (stay out of 1.0.0 unless the user asks): a login `ctx`
   claim option, exposing the login-context claims `org` / `upt` / `v` /
   `actx` in `SessionInfo`, a check-in retry on an `ext/token` 403, an
   opt-in wait for the post-init disk format, a status probe naming the
   cause of a 409.

### Cross-area notes for the lead

- ARCHITECTURE.md §5.1 / §5.2 still say "one token per exact scope string",
  "the largest lifetime the device accepts is not known" and "master login
  has not been verified"; they need the set cache, the 12 h cap and the
  virtual-HEM master test (anchors unchanged).
- REQ-SYS-013 (passphrase change with the current-key proof, STEP-M4A-090)
  needs the session to expose the current derived key internally; the code
  lives in `src/api/auth-api.ts` but the REQ is SYS's.
- REQ-SYS-008 reports `policy`; REQ-AUTH-031 asks for one shared exported
  policy-name type.
- REQ-KEY-007 key delete calls the session's `forget`, which now drops every
  entry containing the scope (REQ-AUTH-004).
- OPS X-Wing / HPKE (STEP-M4A-180 / -190) declare two-value sets
  (REQ-AUTH-005, -029); random, HPKE seal to a pubkey and attestation
  (STEP-M4A-170 / -190 / -220 / -230) declare "any token" (REQ-AUTH-030).
- TEST: the simulated authenticator (STEP-M4A-200) is needed by the live
  boxes of REQ-AUTH-015 and REQ-AUTH-024; the init helper (STEP-M4A-060)
  must keep the master passphrase for REQ-AUTH-010 / -022.

## Area KEY — impact analysis (§6.2) for firmware 1.3.1 / release 1.0.0

Changed items: REQ-KEY-001 … 009, all meaning changes → `needs-reverify`,
revision bumped, re-approved: user decision 2026-11-29 (standing approval).
No KEY requirement is superseded: every keymgmt endpoint still exists on
1.3.1, only its contract changed. New, `approved`: REQ-KEY-010 … 014.
Citations are `OAS <line>` of `ref/api/hem-api-1.3.1.yaml` (SHA-256
`6c2b6b27…072e`). Checked boxes that still hold stay checked; checked
device boxes of M1B / M2B stay as "firmware 1.2.2 record, kept as history";
every changed criterion is un-checked and rewritten.

| REQ | Change | Why (OAS lines) | Action | Step |
|---|---|---|---|---|
| REQ-KEY-001 key create | meaning: 24 types (`SHA1`), six modes (`ECDH_RAW`, `ECDH_RAW,ExDSA`, `HPKE`), `HPKE` only for 8 types (local refusal), caller's mode sent for any type (ED25519 / CURVE* / MLKEM now use it), SECP default `ECDH` kept (user decision 2026-10-27) and re-cited, 409 storage full; criteria "23 types" and "limits per API-005" un-checked; live + (M4B) criteria | 4742-4765, 4773-4785, 4841-4847, 4868-4869, 11417-11420, 11475-11507 | `key-type.ts` lists (`KEY_TYPES`, `KEY_MODES` six, HPKE type list), `create` validation, TSDoc per-type flags; re-verify 8 `verifies:` tags in 3 test files | STEP-M4A-100, STEP-M4A-270, STEP-M4B-010 |
| REQ-KEY-002 key get | meaning: statement now "the stored record" (label, created, flag-form type); 404 unknown (not-found class), 406 storage read error; public part per record kind (`PKEY,GENERIC_DER` → compressed point, `CERT,GENERIC_DER` → `der`); kid lower case in path and scope; quirk-7 M1B box kept as 1.2.2 history | 286, 4546-4566, 4627-4637, 11218-11308 | `KeyDetails` gains `label`, `created`; TSDoc rewrite; error mapping via REQ-API-002 | STEP-M4A-100, STEP-M4A-270, STEP-M4B-010 |
| REQ-KEY-003 key search | meaning: pattern 1..128 B, offset 0..65535, no-match = 200 empty page, **404 remap removed** (404 = route mismatch → not-found class), helper stop rule pinned; anonymous search deliberately unbound (Claude decision); M1B boxes kept as 1.2.2 history | 4411-4454, 4472-4475, 4509-4530, 11422-11452 | dedicated pattern validator (no `EXTAID` check), offset cap, drop the remap in `search()` | STEP-M4A-100, STEP-M4A-270, STEP-M4B-010 |
| REQ-KEY-004 key list | meaning: envelope `invalid` (optional, default 0), `listed` = page slots, **walk advances by `listed`** (today by entry count — wrong under CRC-failed records), offset ≤ 999999999, record order and system / pairing records documented, 500 for repository failures | 4122-4234, 4149-4152, 9008-9036, 11332-11365 | `readPage`, `listAll`, `validateOffset` max; slot rule unit-tested only (no CRC failures on the virtual HEM) | STEP-M4A-100, STEP-M4B-010 |
| REQ-KEY-005 key type parsing | meaning: flags `ECDH_RAW`, `HPKE` and type `SHA1` recognised; empty-name strings (`PKEY,`); get uses the flag form; checked "every name of the reference" box un-checked and rewritten; `DER_PKEY` tolerated | 11229-11243, 11264-11280, 11417-11420 | `KEY_FLAGS` eight, `KEY_TYPES` 24; migration item | STEP-M4A-100 |
| REQ-KEY-006 key update | meaning (statement rewritten): field by field — absent kept, empty description sent as `descr: ""` (removal), neither → local `HemValidationError`; 404 unknown; 409 read-only `GENERIC_DER` / pairing-record `descr`; the 0.2.1 "omit to clear" is a **silent no-op on 1.3.1**; list position after update → (M4B) + difference log (the virtual HEM keeps the position) | 478-483, 4883-4915, 4959-4998, 11509-11538 | `UpdateKeyParams.label?` / `descr?`, body builder, error messages; migration item (changed outcome) | STEP-M4A-110, STEP-M4A-270, STEP-M4B-010 |
| REQ-KEY-007 key delete | meaning: unknown → 404 not-found class (was 406), 406 storage; doc that any record type is deleted (TLS, attestation, pairing) and space reclaimed only by defrag; 1.2.2 HTTP-409 gone (418; library still refuses `http:`) | 289-296, 4650-4722 | TSDoc + error mapping only; token forget unchanged | STEP-M4A-100, STEP-M4A-270, STEP-M4B-010 |
| REQ-KEY-008 key import | meaning: duplicate 409 (`HemDeviceStateError`), wrong length / point check 400, **exact per-type key length checked locally** (Claude decision; C caps at 2592), import modes stay three (new `HPKE` / `ECDH_RAW` refused), caller's mode sent for any type (ED25519 + `ECDH`), empty descr refused (API-019); old "no size limit" box un-checked and rewritten; M2B boxes kept as 1.2.2 history | 5009-5040, 5088-5118, 11540-11574 | per-op mode list (`IMPORT_KEY_MODES`), length table, rewrite the 406 wrapper in `import()`; migration items (narrowed mode type, 406 → 409) | STEP-M4A-100, STEP-M4A-270, STEP-M4B-010 |
| REQ-KEY-009 key derive | meaning (statement and title rewritten): HKDF-SHA512 with info `encedo-derive:v1:<type>`, reproducible; peer optional (HMAC SHA2 parent); `hkdf_salt` 1..128; 18 targets (`SHA1`); six modes, `HPKE` for 5 targets; peer ≤ 67 B; 409 duplicate; 406 for unknown parent (not 404); scope `keymgmt:gen` kept and echo guard kept (Claude decisions); byte-exact live criterion | 5132-5183, 5225-5277, 11576-11640 | `DeriveKeyParams.peer?`, `hkdfSalt`, optional-peer variant of `peerFields` (must not loosen ECDH), lists; Web Crypto HKDF-SHA512 test helper | STEP-M4A-120, STEP-M4A-270, STEP-M4B-010 |
| REQ-KEY-009 open (M2B) box (SECP derive without mode) | rewritten as a virtual-HEM criterion of the redesign plus an (M4B) criterion, carried from M2B — user decision 2026-11-29 | 5158, 5164-5165 | live test replaces the 1.2.2 refusal record in `keys-secp-mode.test.ts` | STEP-M4A-120, STEP-M4B-010 |
| REQ-KEY-010 (new) list with public keys | new: `/list/{o}/{l}/pubkey`, `pubkey` per entry, helper walks across the 3-PQC page cut, policy `pubkey_in_list` (both policy legs live) | 380-384, 403-404, 4331-4409, 11296-11308 | new spec in `KEYMGMT_OPERATIONS`, `KeyEntry.pubkey`, list / listAll option | STEP-M4A-130, STEP-M4B-010 |
| REQ-KEY-011 (new) search filters | new: `type` (24 names) and `mode` (six) filters, validated locally (Claude decision) | 4427-4433, 4509-4517, 11453-11466 | `SearchKeysParams.type` / `mode` | STEP-M4A-130 |
| REQ-KEY-012 (new) search public keys | new: `return_pubkey`, policy `pubkey_in_search` (both policy legs live) | 4456-4460, 11467-11473 | `SearchKeysParams` option, `KeyEntry.pubkey` | STEP-M4A-130, STEP-M4B-010 |
| REQ-KEY-013 (new) create / derive record | new: separate record-returning forms (create / derive keep returning the kid — Claude decision, additive), `return_pubkey`, kid-only reply = success without record | 4823-4838, 5225-5239, 11388-11395, 11504-11507, 11637-11640 | two new calls + result type; surface snapshot additions | STEP-M4A-130 |
| REQ-KEY-014 (new) reserved `EXTAID` prefix | new: refused locally in create / import / derive / update; not for search patterns | 478-483, 4767-4768, 4915, 5038-5040, 5170-5172, 11406-11415 | `validateKeyDescription` in `src/codec/validate.ts` | STEP-M4A-100, STEP-M4A-110, STEP-M4A-120 |

Affected through `depends_on` / shared code (owned by other areas, no edit
here):
- REQ-TEST-006 (test key hygiene) depends on REQ-KEY-001 and REQ-KEY-007:
  on 1.3.1 deleted space is reused only after `defrag/start`
  (OAS 4667-4668), so the `deleted` counter of the virtual HEM grows with
  every run — the TEST owner may want a defrag on the disposable module.
- REQ-OPS-010 / REQ-OPS-015 share `peerFields` (`src/api/peer.ts`) with
  derive: the derive no-peer variant must not loosen the ECDH rule (OPS
  owner).
- REQ-AUTH-031 (device policy at provisioning) is the precondition of the
  policy-on legs of REQ-KEY-010 / 012; REQ-SYS-008 (config read) exposes
  `policy` to callers — SYS owner.
- REQ-AUTH-005 (scope selection): derive keeps `keymgmt:gen` (OAS 282,
  5174-5176) — no change for the AUTH owner.
- REQ-API-016 (migration notes) receives these KEY items: update's empty
  description and optional label; `KEY_MODES` / `KEY_TYPES` /
  `KEY_FLAGS` / `DERIVABLE_KEY_TYPES` grow; `ImportKeyParams.mode`
  narrowed to three literals; `DeriveKeyParams.peer` optional; 406 → 404
  (get, delete, update) and 406 → 409 (import, derive duplicates); search
  404 no longer an empty page; exact import key lengths; derive output not
  reproduced for 1.2.2-derived keys.
- REQ-API-017 (coverage): 11 keymgmt operations incl. the `/pubkey` list;
  the anonymous prefix search recorded as deliberately unused.
- ARCHITECTURE.md §6 quirks 1, 4, 5, 6, 7, 8, 12, 21 lose their 1.2.2 basis
  and quirk 11 still applies (ARCHITECTURE owner); the KEY REQs no longer
  depend on quirk text.
- Difference log (`docs/FW-1.3.1-DIFFERENCES.md`, STEP-M4A-060) should
  record for this area: the virtual HEM omits `invalid` in the search reply
  (OAS 11338 requires it; parsed as 0), keeps an updated record in place
  (OAS 4898-4899 says end of list), and answers some derive / create
  malformed inputs differently from the OAS (both peers, non-string
  `descr`, empty `mode`) — inputs the library never sends.

Done steps whose `implements` hit the changed set (none reopened; the
rework is carried by the M4A steps above): STEP-M1A-160, STEP-M1A-170,
STEP-M1B-010, STEP-M1B-060, STEP-M2A-010, STEP-M2B-010, STEP-M2B-040,
STEP-M2B-075, STEP-M3A-100, STEP-M3A-110. Tagged code: `src/api/keymgmt.ts`
(KEY-001…009), `src/api/key-type.ts` (005), `src/api/peer.ts` (008, 009),
`src/auth/session.ts` (007); `verifies:` tags: KEY-001 8, 002 4, 003 8,
004 6, 005 6, 006 6, 007 5, 008 9, 009 10.

Open (M3B) / (M2B) boxes of the area: no (M3B) box exists in KEY. The one
open (M2B) box (REQ-KEY-009, SECP derive without mode) is rewritten as a
virtual-HEM criterion plus an (M4B) criterion, carried from M2B — user
decision 2026-11-29.

Decisions taken by Claude under the standing approval (user decision
2026-11-29), recorded in the REQ rationales: type / mode allowlists kept
and updated (incl. the `HPKE` type rules), exact import key lengths, derive
peer cap 67 B, derive scope `keymgmt:gen`, echo guard kept, anonymous
search unbound, record-returning create / derive as separate additive
calls, search filters validated locally, `KeyDetails` requires only
`updated`.

## NET and BUILD (transport; build, CI, release)

Contract: `ref/api/hem-api-1.3.1.yaml` ([OAS], line numbers of that file). All
edits applied under user decision 2026-11-29 (standing approval). Statuses:
meaning-change → `needs-reverify` (re-approval noted in the Rationale);
record-only and box-only edits keep their status; new REQs `approved`.

| REQ | change | why (OAS lines) | action | step |
|---|---|---|---|---|
| REQ-NET-001 injectable fetch | record-only (rev 8): rationale — quirk 18 gone, Node fallback stays the Node transport by decision | header names case-insensitive, keep-alive honoured (OAS 51, 298-319, 425-428) | no rework; status stays `verified` | STEP-M4A-260 (comment/doc refresh) |
| REQ-NET-002 device address | record-only (rev 5): citations to OAS; virtual HEM addressed as `https://test.localhost` | PPA `192.168.7.1` / `my.ence.do`, EPA `192.168.<100+slot>.1` (OAS 42) | none; `verified` | STEP-M4A-060 (harness uses a host name) |
| REQ-NET-003 HTTPS-only set | **meaning-change** (rev 5): the set gains key attestation (`POST /api/system/config/attestation` with `kid`) — decided per call, no longer a static per-operation flag; covers every 1.3.1 keymgmt/crypto binding; new live criterion over the plain-HTTP door | 418 on every `/api/keymgmt/*`, `/api/crypto/*`, and attestation POST with `kid` (OAS 289-296, 354); 1.2.2's 409 on delete/HMAC gone | rework `OperationSpec.tlsOnly` (src/api/core.ts, src/transport/transport.ts) to a per-invocation decision; extend the enumerating unit test (tests/unit/transport.test.ts, conformance.test.ts and the binding tests tagged with it); `needs-reverify`. Done steps tagged: STEP-M1A-070 (transport request) — not reopened, new step covers it | STEP-M4A-230, STEP-M4A-260 |
| REQ-NET-004 call timeout | record-only (rev 5): citation of the login padding; device-side timeouts close without a status (→ REQ-NET-006) | padding ≥ 500 ms / 1500 ms after failures (OAS 734-739); device timeouts (OAS 52-53) | none; `verified`; (M1B) timings are 1.2.2 history | — |
| REQ-NET-005 cancellation | unchanged | client-side only | none | — |
| REQ-NET-006 transport failure classes | boxes only (rev 6): 1.3.1 no-response cases recorded in the rationale; the expired-certificate case carried to M3B is resolved by decision 2026-11-29 and becomes a unit-test criterion (local HTTPS server with an expired certificate, issuer trusted via `createNodeFetch({ ca })`) | handshake failure dropped without reply (OAS 48); no-response cases (OAS 52); no listener until self-test done (OAS 47) | add one unit test (tests/unit/node-transport.node.test.ts); statement and checked boxes unchanged; `verified` | STEP-M4A-260 |
| REQ-NET-007 serialisation | record-only (rev 6): rationale — 1.3.1 worker/backlog facts and no pipelining replace "device closes every connection" | 2/3 workers, backlog 2/6 (OAS 45-46); no pipelining (OAS 54); busy 409 (OAS 157-166) | none; `verified`; (M1B) probe is 1.2.2 history | — |
| REQ-NET-008 pacing | unchanged | client-side; the harness keeps its 150 ms default | none | — |
| REQ-NET-009 header allow-list | **meaning-change** (rev 6): `X-Request-ID` joins the allowed set; framing headers (`Host`, `Content-Length`, `Connection`) named as outside the rule; criteria cover every 1.3.1 binding; new (M4B) browser preflight box | preflight allows `Content-Type, Authorization, X-Request-ID` (+ `Content-Disposition` on PPA) (OAS 195-199); Cache-Control/Pragma/Expires dropped (OAS 418-420); uploads PPA only (OAS 30-31, 107) | rework the header code in src/transport/transport.ts with REQ-NET-014; re-run the header-recording unit test over all bindings; `needs-reverify`. Done step tagged: STEP-M1A-070, STEP-M1B-120 (attended browser, 1.2.2 history kept) | STEP-M4A-260, STEP-M4B-010 |
| REQ-NET-010 no redirects | unchanged | the only device redirect is a 200 HTML page for `/` on a static path (OAS 90); `/api/` never redirects | none | — |
| REQ-NET-011 browser / allow-list docs | **meaning-change** (rev 6): README must document the 1.3.1 match rules (host[:port], scheme ignored, `*.domain` one label, port only in the entry, `null` refused, ≤ 127 chars), that a browser cannot read a 412 (no ACAO) and sees a transport failure, Private Network Access on PPA, no credentials, the 2 s idle close; the (M3B) disallowed-origin box becomes a virtual-HEM browser criterion (disposable module, allow-list narrowed by config write) plus an (M4B) box "carried from M3B — user decision 2026-11-29" | CORS (OAS 168-202), 412 without ACAO (OAS 180-183), Origin > 256 → 400 (OAS 103, 184-187), PNA (OAS 199-202), DoS close (OAS 52), config `origin` (OAS 9601, 10378, 10571) | README rewrite + tests/unit/readme.node.test.ts; new browser live test against the disposable module (records in docs/FW-1.3.1-DIFFERENCES.md whether the sim models CORS); `HemOriginRejectedError` TSDoc; `needs-reverify`. Done steps tagged: STEP-M1A-220, STEP-M1B-120 | STEP-M4A-270, STEP-M4A-260, STEP-M4B-010 |
| REQ-NET-012 TLS trust docs | **meaning-change** (rev 8): README must state TLS 1.3 only with the two suites and the no-reply handshake failure, and the post-upgrade "no HTTPS until wiped and re-initialised" + HSTS note; new virtual-HEM criterion (the `ca` method with Caddy's root on every live run); new (M4B) certificate record after re-init | TLS 1.3 only, suites (OAS 46), handshake drop (OAS 48), HSTS (OAS 330), TLS material unreadable after upgrade (OAS 452-463), `newcrt` replaces the certificate (OAS 540-543) | README + readme test; harness uses `createNodeFetch({ ca })`; `needs-reverify`. Done step tagged: STEP-M1A-220, STEP-M1B-030 | STEP-M4A-270, STEP-M4A-060, STEP-M4B-010 |
| REQ-NET-013 Node transport | record-only (rev 5): title and rationale — quirks 18/19 gone; `node:https`, one connection per request kept by a Claude decision under the standing approval (same code as `createNodeFetch`, `requestSent` for REQ-API-013, 3 HTTPS workers and the 2 s idle close make reuse costly) | OAS 45-46, 51, 52, 298-302, 425-428; [C-SDK] keeps one connection per request | rewrite the quirk-19 comment in src/transport/node-https.ts; statement and criteria unchanged; `verified` | STEP-M4A-260 |
| REQ-NET-014 X-Request-ID (new) | **new**, `approved`: optional `CallOptions.requestId`, 1..64 `[A-Za-z0-9._-]`, sent on the call's own request and its re-login retry, not on token acquisition or relays; invalid → `HemValidationError` before sending; echo not returned | OAS 111, 135, 194, 197, 331 | implement + unit tests + one virtual-HEM live check; surface grows (additive) | STEP-M4A-260 |
| REQ-BUILD-001 ESM + types | unchanged | — | none | — |
| REQ-BUILD-002 no runtime deps | unchanged | — | none | — |
| REQ-BUILD-003 platform APIs only | record-only (rev 7): rationale — the `node:` exception kept with REQ-NET-013; harness scripts are outside `src/` | OAS 51 | none; `verified` | STEP-M4A-260 |
| REQ-BUILD-004 Node 24 | unchanged | — | none | — |
| REQ-BUILD-005 CI (unit) | record-only (rev 4): rationale points to REQ-BUILD-008; ci.yml stays unit-only | decision 5 | none; `verified` | STEP-M4A-280 (must leave ci.yml and its check untouched) |
| REQ-BUILD-006 milestone release | **meaning-change** (rev 8): statement now "the B gate of each milestone is followed by a release … after a release candidate"; version line 0.1.0 (M1B), 0.2.1 (M2B), 1.0.0 after M4B; M3 ends without a release; `1.0.0-rc.1` may be cut at the M4A gate; 1.0.0 only after physical validation and with a pinned hem-playground; 1.0.0 changelog states fw 1.3.x only and links the migration notes (REQ-API-016). The open "1.0.0 at M3B" box rewritten (was not M3B-labelled but named M3B) | decision 2 and 4; key storage unreadable after the upgrade (OAS 452-463) | `needs-reverify`; STEP-M3B-130 / STEP-M3B-140 (todo, implement BUILD-006) to be cancelled and replaced by the M4 steps | STEP-M4A-290, STEP-M4B-010, STEP-M4B-020 |
| REQ-BUILD-007 release from CI | record-only (rev 9): the open (M2B) published-release box now names `v1.0.0-rc.1` at the M4A gate — "carried from M2B — user decision 2026-11-29" (not a device check) | — (workflow independent of firmware) | none; `verified` | STEP-M4A-290 |
| REQ-BUILD-008 CI live job (new) | **new**, `approved`: separate `.github/workflows/live.yml` on `workflow_dispatch` + `v*` tags; Linux; policy legs none / all three; fresh hem-playground at a pinned 40-hex commit (f475f49… until changed) on loopback only; in-job init through the guarded helper (check-in first); integration then disposable suite; no secrets; passphrase leak check before upload; hosted `*.playground.ence.do` never a target; pin reviewed before the M4B gate; open box: does release.yml wait for it (user) | device policy (OAS 380-384); `auth/init` needs a set clock (OAS 863-905) | new workflow + offline workflow test + local replay; first CI evidence is the `v1.0.0-rc.1` push (dispatch needs the file on `main`) | STEP-M4A-280, STEP-M4A-060, STEP-M4A-290, STEP-M4B-020 |

**Boxes handled per decision 3:** REQ-NET-006 expired certificate (carried to
M3B) → resolved by decision 2026-11-29, rewritten as a unit-test criterion;
REQ-NET-011 disallowed origin (M3B) → virtual-HEM criterion + (M4B) "carried
from M3B — user decision 2026-11-29"; REQ-BUILD-007 (M2B) next-rc box →
plain criterion at STEP-M4A-290, "carried from M2B — user decision
2026-11-29"; REQ-BUILD-006 "1.0.0 checked at M3B" → 1.0.0 at STEP-M4B-020.

**Open questions left as unchecked criteria:** whether the virtual HEM models
CORS (REQ-NET-011); whether a browser's blocked 412 surfaces as
`HemUnreachableError` (REQ-NET-011); whether the virtual HEM echoes
`X-Request-ID` (REQ-NET-014); whether `release.yml` waits for the live job
(REQ-BUILD-008, user decision); the hem-playground pin for the release
(REQ-BUILD-008 / REQ-BUILD-006).

**Noticed, not changed:** REQ-BUILD-001's checked archive criterion lists
"build output, README, LICENSE and package.json", while REQ-BUILD-006's
lists `CHANGELOG.md` too (npm adds it) — a pre-existing wording mismatch,
left for the lead.

## Area OPS — impact analysis (§6.2) for firmware 1.3.1 / release 1.0.0

Changed items: REQ-OPS-002 … 015 (meaning changes → `needs-reverify`,
revision bumped, "re-approved: user decision 2026-11-29 (standing approval)"
in each Rationale, as the workflow's decision 1 states); REQ-OPS-001
record-only (citations, rationale; stays `verified`). No OPS REQ is
superseded: every 1.2.2 endpoint of the area still exists on 1.3.1. New:
REQ-OPS-016 … 024, approved under the standing approval (see the status
note in the header). Citations are `OAS <line>` of `ref/api/hem-api-1.3.1.yaml`
(SHA-256 `6c2b6b27…072e`).

| REQ | Change | Why (OAS lines) | Action | Step |
|---|---|---|---|---|
| REQ-OPS-001 HMAC hash | record-only: sources → OAS; rationale notes that this route keeps 406 for a missing key, refuses `SHA1` / AES keys, `alg` still ignored (quirk 10); (M1B) box marked as a 1.2.2 record | 289-296, 5306-5309, 5348-5351, 11733-11743 | none; the live test re-runs on the virtual HEM and the device | STEP-M4A-140, STEP-M4B-010 |
| REQ-OPS-002 wrap | meaning: stored-key KEK size must equal `alg` (400); alignment / `iv` now 400, 8 B → 406; 404 not-found class; validation box un-checked (the "device answers 406" note is wrong); new 404, TSDoc, live, (M4B) criteria | 497-499, 6306-6309, 6398-6407, 11718-11722, 12163-12198 | TSDoc, status mapping tests; keep local checks | STEP-M4A-150, STEP-M4A-020, STEP-M4B-010 |
| REQ-OPS-003 unwrap | meaning: input 1..2064 B, local refusal of < 24 B (Claude's proposal), 404 not-found class; two boxes un-checked and rewritten; live + (M4B) | 497-499, 6538-6547, 12212-12230 | add 2064 / 24-byte checks in `unwrap`; tests | STEP-M4A-150, STEP-M4A-020, STEP-M4B-010 |
| REQ-OPS-004 verify semantics | meaning: statement rewritten — result only from the boolean `verified` of a 200; anything else raises (fail closed); all three 1.2.2 boxes rewritten, un-checked; covers OTP verify too | 339, 5443-5447, 5870-5874, 7722-7730, 11796-11806, 12013-12021, 12771-12777 | rewrite `src/api/verify.ts` (remove 406 → false, `isMldsaInvalid`); specs drop `emptyResponse`, require `verified`; **0.2.1 fails open on 1.3.1** | STEP-M4A-030, STEP-M4A-270 |
| REQ-OPS-005 HMAC verify | meaning: result via OPS-004; mode-0 404 for unknown / AES / `SHA1` key; asymmetric key `false` per OAS vs 404 on the virtual HEM (difference log, both accepted until M4B); box split | 5443-5447, 5491-5494, 5542-5550, 11781-11806 | spec + tests; difference-log row | STEP-M4A-030, STEP-M4A-060, STEP-M4A-140, STEP-M4B-010 |
| REQ-OPS-006 ExDSA sign | meaning: raw `r ‖ s` (not DER), prehashed `ECDSA` alg, `det`, `Ed25519ctx` needs a context, context 1..255; local digest-length / `det`-with-EdDSA refusals (Claude's proposals); DER (M2B) box kept as a 1.2.2 record | 436, 439, 5816-5838, 11888-11953 | `SIGNATURE_ALGORITHMS` + `ECDSA`, `SignParams.det`, `signBody`, TSDoc; integration test drops `derToRaw`; migration items | STEP-M4A-140, STEP-M4A-270, STEP-M4B-010 |
| REQ-OPS-007 ExDSA verify | meaning: result via OPS-004; raw `r ‖ s` input, DER → device 400; `sign` ≤ 148 B; imported public keys; box split | 436, 5870-5874, 5943-5967, 11955-12021 | spec, `sign` cap, TSDoc, tests | STEP-M4A-030, STEP-M4A-140, STEP-M4B-010 |
| REQ-OPS-008 encrypt | meaning: statement — ECB out, ChaCha20-Poly1305 in; GCM IV 12 B; AAD 1..256 for AEAD; exact key size (400); reply IV / tag checks (Claude's proposal); title changed | 440, 497-499, 5993-6012, 6088-6121, 11694-11709, 12023-12082 | `CIPHER_ALGORITHMS`, `cipherMode` table, `addAad`, reply checks, constants; migration item (ECB) | STEP-M4A-150, STEP-M4A-270, STEP-M4B-010 |
| REQ-OPS-009 decrypt | meaning: statement as encrypt; IV CBC 16 / GCM 12 or 16 / ChaCha 12; tag required for AEAD; CBC multiple of 16; CBC unauthenticated; 404; validation box un-checked; title changed | 440, 6151-6156, 6236-6270, 12084-12149 | `decrypt` (0.2.1 refuses the 12-byte GCM IV that 1.3.1 returns — broken today), tests | STEP-M4A-150, STEP-M4B-010 |
| REQ-OPS-010 ECDH | meaning: full-length raw Z, gated by policy `raw_ecdh_enabled` or an `ECDH_RAW` key (403 → `HemForbiddenError` with hint); `HKDF-*` refused here (moved to OPS-016); pubkey ≤ 70 B; 404 for every `ext_kid` failure; truncation doc box rewritten; both (M2B) boxes kept as 1.2.2 records; live criteria per policy leg 0x0 / 0x7 | 345, 380-384, 472-477, 6582-6599, 6685-6715, 11650-11660, 12295-12356 | `ecdh` TSDoc, 403 hint, alg allow-list, `validatePubkey` cap; live test needs `ECDH_RAW` keys (KEY area) and the policy matrix | STEP-M4A-160, STEP-M4A-280, STEP-M4B-010 |
| REQ-OPS-011 ML-KEM encaps | meaning: the 406 box (1.2.2 "missing or wrong key") rewritten to 400 / 404 / 406; imported public and `HPKE`-mode keys accepted; reply length checks (Claude's proposal) | 439, 7021-7025, 7069-7080, 12439-12468 | TSDoc, reply checks, `sensitive` (REQ-API-009) | STEP-M4A-180, STEP-M4B-010 |
| REQ-OPS-012 ML-KEM decaps | meaning: statement — the result now carries `alg` (quirk 2 fixed); returns `{ alg, sharedSecret }` (breaking, Claude's proposal); `alg` fail-closed against the ct length; ct length mismatch now 400; two boxes rewritten | 7103-7111, 7155-7158, 12446-12491 | `mlkemDecaps` return type; spec requires `alg`; migration item | STEP-M4A-180, STEP-M4A-270, STEP-M4B-010 |
| REQ-OPS-013 ML-DSA sign | meaning: statement — `mode` (pure, HashML-DSA-SHA*, ML-DSA-mu); context 1..255 (empty now refused); 404 incl. seed-load lock; 409 lock; timeout advice; local mode checks (Claude's proposals) | 502, 7596-7625, 7673-7694, 12703-12745 | `MLDSA_MODES`, `MldsaSignParams.mode`, `addPqcContext` empty check, TSDoc | STEP-M4A-180, STEP-M4B-010 |
| REQ-OPS-014 ML-DSA verify | meaning: statement rewritten — result via OPS-004; the "any non-success = invalid" rule withdrawn; 409 lock is an error; imported public keys verify; both (M2B) boxes kept as 1.2.2 records; §11 risk 2 trace kept | 339, 502, 7715-7734, 7773-7793, 12747-12777 | remove `isMldsaInvalid`; spec requires `verified`; tests 795/100/… now raise | STEP-M4A-030, STEP-M4A-180, STEP-M4B-010 |
| REQ-OPS-015 agreed-key modes | meaning: HKDF-SHA512 with per-operation labels; `hkdf_ctx` + `hkdf_salt` 1..128 B; `encedo-` reserved; public `ctx` renamed `hkdfCtx` + new `hkdfSalt`, `MAX_HKDF_CONTEXT_BYTES` 64 → 128 (Claude's proposal; **0.2.1 `ctx` is silently ignored by 1.3.1**); 1.2.2 / 1.3.0 material not decryptable | 85-86, 385-387, 497-501, 5306-5317, 6000-6012, 6305-6316, 11642-11679 | `addAgreedKey`, `AgreedKeyParams`, constants; live test derives the key locally with Web Crypto; migration items | STEP-M4A-150, STEP-M4A-270, STEP-M4B-010 |
| REQ-OPS-016 (new) ECDH + HKDF | new: `ecdh` with `HKDF-SHA2-*` and `hkdf_args` (1..8), always the batch form (Claude's proposal) | 385-387, 6590-6599, 12250-12362 | new call, constants, reply checks | STEP-M4A-160, STEP-M4B-010 |
| REQ-OPS-017 (new) random | new: `GET /api/crypto/random[/{n}]`, 1..8192 B per call, no chunking (Claude's proposal); any-token / no-token rules | 250-257, 6872-7005, 9038-9048, 12419-12428 | new call; needs REQ-AUTH-030 and REQ-SYS-017 mechanisms | STEP-M4A-170, STEP-M4B-010 |
| REQ-OPS-018 (new) KDF | new: `POST /api/crypto/kdf`, HKDF / SP800-108 | 385-387, 441, 6739-6870, 12364-12417 | new call | STEP-M4A-170, STEP-M4B-010 |
| REQ-OPS-019 (new) OTP compute | new: HOTP / TOTP code with step; reply step check (Claude's proposal) | 441, 5572-5733, 11808-11886 | new call; needs `SHA1` key type (KEY area) | STEP-M4A-170, STEP-M4B-010 |
| REQ-OPS-020 (new) OTP verify | new: code check in a window, `{ verified, step? }`, OPS-004 semantics | 5578-5583, 11856-11886 | new call | STEP-M4A-170, STEP-M4A-030, STEP-M4B-010 |
| REQ-OPS-021 (new) X-Wing encaps | new: two-value scope set, 1120-B ct, constants | 264-268, 7171-7254, 12493-12515 | new call; needs REQ-AUTH-029 | STEP-M4A-180, STEP-M4B-010 |
| REQ-OPS-022 (new) X-Wing decaps | new: `{ alg, sharedSecret }` | 7256-7331, 12517-12539 | new call | STEP-M4A-180, STEP-M4B-010 |
| REQ-OPS-023 (new) HPKE seal | new: Base mode, kid / kid + ext_kid / pubkey + kem recipients, suite lists, reply checks; sim 403 vs OAS 400 for a non-HPKE key pair (difference log) | 252-257, 7333-7486, 12541-12653 | new call; needs `HPKE` key mode (KEY area), REQ-AUTH-029 / 030; test-only RFC 9180 reference | STEP-M4A-190, STEP-M4A-060, STEP-M4B-010 |
| REQ-OPS-024 (new) HPKE open | new: `HPKE`-mode keys, 406 causes, refuses `pubkey` / `kem` | 7488-7588, 12655-12701 | new call | STEP-M4A-190, STEP-M4B-010 |

Affected through `depends_on` (no edit here): REQ-OPS-004 is a dependency of
OPS-005, 007, 014 and the new 020 — all revised together. REQ-OPS-015
depends on OPS-001/002/003/005/008/009 (all in this set). Cross-area items
for other owners:
- **KEY:** key create / derive must offer the modes `ECDH_RAW`,
  `ECDH_RAW,ExDSA` and `HPKE` and the type `SHA1` (OAS 470-477, 441) — live
  criteria of OPS-010, 016, 019, 023, 024 rely on them; `validatePubkey`
  (shared `src/api/peer.ts`) gets the 70-byte cap (OAS 11650-11660).
- **SYS:** REQ-SYS-017's list of fresh-device operations must add
  `GET /api/crypto/random` (OAS 6886-6889) for REQ-OPS-017.
- **AUTH:** REQ-AUTH-029 (scope sets) and REQ-AUTH-030 (any token) are
  prerequisites of OPS-017, 021, 022, 023, 024.
- **API:** REQ-API-009's secret-output list matches OPS-010/011/012/016-019,
  021/022/024; REQ-API-016's migration list must carry: verify fail-closed,
  raw ECDSA, ECB removal, `ctx` → `hkdfCtx` / `hkdfSalt` and
  `MAX_HKDF_CONTEXT_BYTES` 128, `mlkemDecaps` return type, GCM IV 12 B.
- **ARCHITECTURE.md §6:** quirks 2, 3 and 9 are fixed on 1.3.1, quirk 1
  obsolete, quirk 10 still holds; the operation table gains the nine new
  calls; §11 risk 2 can be closed for 1.3.1.

Done steps whose `implements` hit the changed set (none reopened; the rework
is carried by the M4A steps above): STEP-M1A-180, STEP-M1B-070,
STEP-M2A-020, 030, 040, 050; STEP-M2B-020, 030, 040, 050. Tag counts
(`implements` in `src/`+`docs/` / `verifies` in `tests/`): OPS-001 1/6,
002 1/5, 003 1/4, 004 1/8, 005 1/5, 006 1/9, 007 1/6, 008 1/10, 009 1/6,
010 2/8, 011 1/3, 012 1/6, 013 1/5, 014 2/9, 015 2/8. Tests whose
assertions become wrong on 1.3.1 (from the analysis): 406 → `false` verify
cases, 795/100 ML-DSA cases, ECB and 16-byte GCM IV cipher cases, `ctx` of
the agreed-key modes, DER-to-raw conversion in the signature live test.

Open (M3B) / (M2B) boxes of the area: none. Every (M1B)/(M2B) box of OPS
was checked; each is kept and marked "firmware 1.2.2 record, kept as
history", and the 1.3.1 re-check is a new unchecked live (virtual HEM)
criterion plus an (M4B) criterion.

Claude's proposals (for the STEP-M4A-290 review list): unwrap < 24 B
refused locally (OPS-003); ExDSA local digest / `det` / `Ed25519ctx` checks
(OPS-006); cipher reply IV / tag checks (OPS-008); ECDH 403 hint and the
HKDF split into its own call (OPS-010, 016); ML-KEM reply checks and the
decaps result `{ alg, sharedSecret }` (OPS-011, 012); ML-DSA local mode
checks and reply length check (OPS-013); `ctx` → `hkdfCtx` + `hkdfSalt`
(OPS-015); random one request per call, 1..8192 (OPS-017); OTP step checks
and `{ verified, step? }` (OPS-019, 020); X-Wing result shapes and
constants (OPS-021, 022); HPKE local rules, name allow-lists and reply
checks (OPS-023, 024). HMAC verify keeps its 64-byte MAC cap (device 68).

Note on status: the new REQs OPS-016 … 024 were drafted as `draft`; the
lead set them to `approved` on 2026-11-29 under the user's standing
approval. The OPS design choices above stay on the STEP-M4A-290 review list
for the user.

## Area SYS — impact analysis (§6.2) for firmware 1.3.1 / release 1.0.0

Changed items: 27 SYS REQs with a meaning change → `needs-reverify`, revision
bumped, "re-approved: user decision 2026-11-29 (standing approval)" in each
Rationale (SYS-001, 002, 003, 005, 008, 009, 010, 011, 012, 013, 014, 015,
016, 017, 018, 019, 020, 021, 022, 023, 024, 025, 026, 027, 030, 031, 032); record-only, status kept `verified` (SYS-004, 007, 028, 029);
unchanged (SYS-006, not edited). None superseded: every 1.2.2 SYS subject
still exists on 1.3.1 (the wipe's factory form is a new REQ beside SYS-016,
not a split). New, `approved`: REQ-SYS-033 … 042. Citations are `OAS <line>`
of `ref/api/hem-api-1.3.1.yaml` (SHA-256 `6c2b6b27…072e`).

| REQ | Change | Why (OAS lines) | Action | Step |
|---|---|---|---|---|
| REQ-SYS-001 status | meaning: statement adds key-storage / logger problems; `cc_mode` required (criterion un-checked, rewritten); fault strings `logger`, `defrag`, `keystore` with explicit flags; `storage` `0:-`; 503 soft brick documented; live + (M4B) criteria; (M1B) box kept as 1.2.2 record | 1544-1621, 1554-1557, 10008-10135 (10011 required, 10049-10062, 10094-10135), 357 | parse 4 new fields, required list, TSDoc | STEP-M4A-080, STEP-M4B-010 |
| REQ-SYS-002 version | meaning: `fwc` / `blc` added (criterion un-checked); `fwk` meaning (X25519 application key = check-in `aud`); no-token consequence for `sd_csd` / `sd_cid` documented; live + (M4B) | 1622-1698, 1632-1637, 1644-1647, 10149-10162, 10174-10177 | parse 2 fields, TSDoc | STEP-M4A-080, STEP-M4B-010 |
| REQ-SYS-003 health | meaning: fifth fact "key storage usable" (`defrag:"service"` → unhealthy); `keystore:"broken"` / logger problems as facts only; a 503 → reachable, remote-locked, not healthy, no throw (Claude choice, review list) | 10113-10135, 357, 1554-1557 | `health()` mapping, 503 path | STEP-M4A-080, STEP-M4B-010 |
| REQ-SYS-004 check-in step 1 | record-only (rev 5): citations, 409 busy, soft-brick exception, claims list; (M1B) box labelled 1.2.2 record | 1800-1871, 1810-1812, 1814-1840, 1860-1861 | TSDoc 409 only | STEP-M4A-080 |
| REQ-SYS-005 check-in step 2 | meaning: action texts rewritten (`L` lock until power-up + all tokens invalid, `W` no reply, `B` 503, `U` none), `newcrt` renews again (quirk 16 gone), `iat` window, 409; `status` literal union; docs criterion un-checked; live (via api.encedo.com) + (M4B) | 1872-2037, 1904-1933, 1935-1960, 10290-10320, 540-543 | TSDoc, `CheckinResult.status` type | STEP-M4A-080, STEP-M4B-010 |
| REQ-SYS-006 default relay | unchanged (cloud contract, not edited) | — | none | — |
| REQ-SYS-007 one-call check-in | record-only (rev 6): `iat` window note; (M1B) box labelled 1.2.2 record | 1951-1960 | none | STEP-M4A-080 |
| REQ-SYS-008 config read | meaning (breaking): `devid` removed, `policy` required and exposed with the policy-name type shared with REQ-AUTH-031; 1.3.1 required list; `instanceid` only initialised; 15-min single-use `nonce`; two criteria un-checked; (M2B) box kept as 1.2.2 record; live in both policy legs + (M4B) | 437, 2038-2063, 10322-10420 (10325, 10333-10339, 10373-10377) | `SYSTEM_CONFIG.required`, `DeviceConfig` (remove `devid`, add `policy`), migration item | STEP-M4A-080, STEP-M4A-010 (migration notes), STEP-M4B-010 |
| REQ-SYS-009 logger key | meaning: `nonce_signed` over label `encedo-logger-key:v1:` ‖ nonce; replayable device nonce; 409; both builds; new TSDoc criterion; live/(M4B) verify via SYS-041; (M2B) box kept | 512-513, 7988-8045, 12779-12807 | TSDoc; verification in SYS-041 | STEP-M4A-210, STEP-M4B-010 |
| REQ-SYS-010 log list | meaning: statement covers `list/{offset}/{limit}`; reply `offset`, `listed`, `oldest`, `newest`, `current`; `total` = downloadable files only (inverted doc criterion); ids either case → lower case; offset/limit ≤ 999 999 999, limit 0 refused; two checked criteria un-checked; (M2B) box kept | 8087-8227, 8189-8216, 9064-9076, 12809-12844 | new spec + `limit`, `readList`, `LogFileList` fields | STEP-M4A-210, STEP-M4B-010 |
| REQ-SYS-011 log download | meaning: current file 409 (was 406) → `HemDeviceStateError`; format v2 doc; short body vs `Content-Length` → `HemProtocolError` (new); (M2B) box kept | 442, 8229-8336, 8235-8261, 8299-8303, 8325-8333 | error mapping, truncation check in the raw path, TSDoc | STEP-M4A-210, STEP-M4A-020, STEP-M4B-010 |
| REQ-SYS-012 config write | meaning: client-side limits (`user`/`email` 1..63 printable, `origin` 1..127, `storage_mode` enum, `storage_disk0size` ≥ 1, `ctx`, DoS mode), `policy` never sent, 1.3.1 save rule (200/400/406/409 `{"updated":false}`), no FLS check, ext-auth 403; M3B box → virtual-HEM criterion (change `user`, read back, restore) | 2155-2556, 2163-2168, 2230-2268, 2495-2536, 10538-10690 | `SETTING_FIELDS` validators, TSDoc | STEP-M4A-080, STEP-M4A-040 |
| REQ-SYS-013 passphrase change | meaning: title + statement — user role proves the current key (64-byte HMAC key new ‖ current), master role 32-byte recovery form; 400 (was 406) / 403; nonce single use; master session keeps its credential; fixed vectors for both forms; M3B box → disposable virtual-HEM criterion; new (M4B) attended criterion | 490-496, 2247-2255, 10605-10639, 2232-2233 | `changePassphrase` proof, session exposes current derived key (AUTH cross-note), role switch, error mapping | STEP-M4A-090, STEP-M4B-010 |
| REQ-SYS-014 TLS import | meaning: bundle mode PPA only, certificate-only needs stored key, whole-request rejection, `/tmp` rewrite (survives classic wipe), PPA bootstrap once per power-up (409), check-in renewal works again; `key` pattern checked client-side (new); M3B box → (M4B) "carried from M3B" (virtual HEM refuses initialised TLS import) | 46, 540-543, 2170-2189, 2280-2306, 10422-10459, 1935-1949 | `tlsBody` regex, TSDoc | STEP-M4A-220, STEP-M4B-010 |
| REQ-SYS-015 CSR | meaning (breaking): `csr` is base64 DER PKCS#10 v1 → returned as DER bytes (REQ-API-004); `genuine` passed through; missing-CSR cause named; M3B box → virtual-HEM criterion (conditional, difference log) + (M4B) | 444, 2308-2316, 10660-10665, 10693-10705 | `CsrResult`, migration item | STEP-M4A-220, STEP-M4B-010 |
| REQ-SYS-016 wipe (classic) | meaning: 400 refusal (was 406) → `HemBadRequestError`; works in FLS and over `http:`; PPA keeps TLS boot files and web UI; M3B box → disposable virtual-HEM criterion; new (M4B) wipe-after-upgrade criterion (and HTTPS after re-init recorded — open device question) | 46, 452-463, 540-543, 2163-2168, 2318-2328, 10547-10558 | error mapping, TSDoc; disposable test | STEP-M4A-220, STEP-M4A-060 (disposable project), STEP-M4B-010 |
| REQ-SYS-017 fresh-device set | meaning: 1.3.1 list (+ attestation nonce GET, attestation POST without `kid`, random bytes); explicit exclusions (config read, shutdown, defrag, logger, storage); unit check of the marked set; M3B box → virtual-HEM criterion (fresh / wiped disposable module) | 258-261, 1723, 2048-2049, 2170-2173, 2599-2600, 2708-2710, 2897, 3100-3103, 3489-3491, 3872-3874, 3923-3925, 3970-3973, 6886-6889 | `freshDevice` marks on new specs; test | STEP-M4A-060, STEP-M4A-170, STEP-M4A-220, STEP-M4A-230 |
| REQ-SYS-018 attestation GET | meaning (breaking): all builds (not PPA-only; `depends_on` REQ-API-011 removed, mass-storage criterion dropped per API owner's note), `csr` / `key` / `crt` bytes, `genuine` required and shape-checked (raw `r‖s`), any-token (REQ-AUTH-030), EPA 409, tags `atecc_1..5`; criterion 1 un-checked; M3B box → virtual-HEM criterion + (M4B) signature verified against `crt` | 398-400, 436, 2561-2689, 10707-10743 | drop `mscOnly`, `AttestationMaterial`, any-token scope, TSDoc | STEP-M4A-220, STEP-M4A-020, STEP-M4B-010 |
| REQ-SYS-019 provisioning write | meaning: 409 (initialised / busy / FLS; was 403) → `HemDeviceStateError`, 406 / 400 split; `genuine` ≤ 150 and `crt` ≤ 628 B checked client-side; criterion un-checked; virtual-HEM criterion; M3B box → (M4B) "carried from M3B" (conditional on a factory PPA) | 2905-2907, 2968-3080, 11133-11156 | validation, TSDoc | STEP-M4A-220, STEP-M4B-010 |
| REQ-SYS-020 firmware upload | meaning: limit < 3 MiB (3 145 727 B; exported constant changes — surface + migration item), empty body refused, device now answers 400/413, 409 + state reset, EPA 400, body deadline → size-derived default time limit (Claude choice, review list); criterion un-checked; M3B box → disposable virtual-HEM criterion | 107-108, 258-261, 431-433, 3471-3586 | `MAX_FIRMWARE_BYTES`, zero check, timeout, TSDoc | STEP-M4A-250, STEP-M4A-020 (EPA 400), STEP-M4A-010 (surface) |
| REQ-SYS-021 firmware check | meaning: 409 = disk format only, 500 = task not created (retry by calling again), no-downgrade / HEX rules, sticky 406 documented (new criterion); M3B box → disposable virtual-HEM criterion | 3139-3217, 3155-3191, 3205-3214 | TSDoc, error mapping test | STEP-M4A-250 |
| REQ-SYS-022 firmware install | meaning: every refusal 409 (406 gone) → criterion un-checked; disposable virtual-HEM flow (status `fw_upgrade`); new (M4B) attended upload/check/install with a user-provided image (re-install of the same version allowed) | 3218-3264, 3158-3162, 10109-10112 | error mapping, TSDoc | STEP-M4A-250, STEP-M4B-010 |
| REQ-SYS-023 dashboard upload | meaning: empty archive refused, 16 MiB inclusive, 409, 500 during a running check, deadline (size-derived time limit), EPA 400; M3B box → disposable virtual-HEM criterion | 107-109, 3587-3668 | zero check, timeout, TSDoc | STEP-M4A-250 |
| REQ-SYS-024 dashboard check | meaning: 409 = disk format (criterion un-checked), 500, pinned publishers, 201 without upload ends failed, result reported once; M3B box → disposable virtual-HEM criterion (conditional, difference log) | 3265-3349 | TSDoc, error mapping | STEP-M4A-250 |
| REQ-SYS-025 dashboard activation | meaning: 409 also "check running", 500 rename failed (new criterion); M3B box → disposable virtual-HEM criterion; (M4B) conditional on an Encedo-signed archive | 3350-3402, 3370-3377 | TSDoc, 500 test | STEP-M4A-250, STEP-M4B-010 |
| REQ-SYS-026 USB mode | meaning: no 406 (criterion un-checked), both builds, 409 two causes; disposable virtual-HEM criterion; M3B box → (M4B) "carried from M3B" | 3082-3138 | error mapping, drop PPA-only note | STEP-M4A-250, STEP-M4B-010 |
| REQ-SYS-027 self-test | meaning: exact `system:config` (criterion "any valid token" was false → rewritten, un-checked), 1.3.1 required list (9 fields) + `kat_busy`, `selftests`, `se_state`, 409 run-in-progress; M3B box → virtual-HEM criterion + duration as (M4B) "carried from M3B" | 1699-1799, 10191-10246 | `SelftestResult`, TSDoc | STEP-M4A-080, STEP-M4B-010 |
| REQ-SYS-028 shutdown | record-only (rev 3): power-cycle wording, exact scopes, 409 causes; M3B box → (M4B) "carried from M3B" | 3908-3945 | TSDoc 409 | STEP-M4A-250, STEP-M4B-010 |
| REQ-SYS-029 reboot | record-only (rev 3): 409 first, three exact scopes, bootloader counter (DEV-517), tokens invalid; M3B box → (M4B) "carried from M3B" | 216-221, 3858-3907 | TSDoc | STEP-M4A-250, STEP-M4B-010 |
| REQ-SYS-030 storage lock | meaning: 403 (was 406) / 409 mapping (criterion un-checked), lock allowed in FLS, automatic lock; virtual-HEM criterion; M3B box → (M4B) "carried from M3B" | 248-251, 266-268, 287, 7802-7865 | TSDoc, tests 406 → 403 | STEP-M4A-210, STEP-M4B-010 |
| REQ-SYS-031 storage unlock | meaning: plain `GET /api/storage/unlock` reachable through an option of the same call (REQ-API-017), 403 / 409, unlock not lasting, 1.2.2 handler defect gone; M3B box → virtual-HEM criterion (three paths) + new (M4B) host-view criterion | 248-251, 7866-7982 | new spec + option, TSDoc | STEP-M4A-210, STEP-M4B-010 |
| REQ-SYS-032 TLS recovery | meaning: when recovery is needed on 1.3.1 (after upgrade from 1.2.2, factory wipe), raw `r‖s` `genuine`, EPA refused before the relay (Claude choice, review list), PPA bootstrap once per power-up; M3B box → (M4B) "carried from M3B", rewritten for the 1.3.1 token (cloud acceptance unknown) | 46, 436, 452-463, 2170-2189, 2280-2292, 2318-2325, 2614-2619, 10140-10144 | version read + EPA refusal, TSDoc | STEP-M4A-220, STEP-M4B-010 |
| REQ-SYS-033 (new) firmware compatibility check | explicit call: parse `fwv`, `HemUnsupportedError` below 1.3.0, newer accepted, no automatic probe | 11, 14, 1632-1634, 10145-10147, 452-463 | new call + README | STEP-M4A-080, STEP-M4B-010 |
| REQ-SYS-034 (new) lock check-in drops tokens | `status` `L` → empty the token cache (unconditional; Claude choice, review list) | 216-221, 1914-1922, 10295-10303 | `postCheckin` / `checkin` | STEP-M4A-080 |
| REQ-SYS-035 (new) factory wipe | explicit `"factory"` form of the one wipe call; unknown form refused | 46, 2318-2328, 10547-10558 | wipe option, disposable test | STEP-M4A-220, STEP-M4B-010 |
| REQ-SYS-036 (new) attestation with nonce | `GET …/attestation/{nonce}`, 32..64 B base64url, four-segment echo check | 398-400, 2891-2966, 8993-9006 | new spec / call | STEP-M4A-230, STEP-M4B-010 |
| REQ-SYS-037 (new) signed attestation token | `POST …/attestation`: params + PoP args validated, `kid` → `keymgmt:use:<kid>` + HTTPS, JWS returned verbatim + decoded, nothing verified | 292-294, 398-400, 2690-2890, 10745-11131 | new call (scope per `kid`), types | STEP-M4A-230, STEP-M4A-070 (any-token rule), STEP-M4B-010 |
| REQ-SYS-038 (new) reclaim report | `GET defrag/check`, typed 11-field report, 503 retry | 397, 3946-4015, 11169-11216 | new call | STEP-M4A-240, STEP-M4B-010 |
| REQ-SYS-039 (new) reclaim start | `GET defrag/start`: 202 started + token drop, 200 not started, 409 with report on the error, drop per REQ-API-013; dedicated destructive call; disposable live test | 216-221, 341, 4016-4120 | new restart-with-body handling in the core | STEP-M4A-240, STEP-M4B-010 |
| REQ-SYS-040 (new) logger key challenge | `GET logger/key/{nonce}`, 32..64 B base64url, echo check | 401-402, 8047-8085, 9050-9062 | new spec / call | STEP-M4A-210, STEP-M4B-010 |
| REQ-SYS-041 (new) logger key proof check | local Ed25519 check over label ‖ nonce, exported label, `HemUnsupportedError` without Web Crypto Ed25519 | 512-513, 7999-8003, 12779-12807 | new function in `src/crypto` | STEP-M4A-210, STEP-M4B-010 |
| REQ-SYS-042 (new) EPA bootstrap (should) | dedicated call for the EPA not-initialised `tls` / `att` bootstrap, returns CSR + `match`; secrets never logged; unit-only (no EPA available) — Claude choice, review list | 26-35, 2170-2227, 2495-2523, 10461-10536 | new call | STEP-M4A-220, STEP-M4B-010 |

**Affected through `depends_on` (other areas, no edit here):** REQ-AUTH-009
and REQ-AUTH-020 depend on REQ-SYS-007 (record-only, no consequence);
REQ-OPS-017 (random) depends on REQ-SYS-017, whose list now includes random
bytes — consistent. REQ-AUTH-030 is referenced by SYS-017 / 018 / 036 / 037
(attestation declares "any token").

**SYS REQs now depend on other areas' new REQs:** REQ-AUTH-030 (SYS-017,
018, 036, 037), REQ-AUTH-031 (SYS-008 policy-name type), REQ-AUTH-028
(SYS-030, 031), REQ-API-018 (SYS-014, 037), REQ-API-002 (SYS-003, 038),
REQ-BUILD-003 (SYS-041), REQ-NET-004 (SYS-020, 023), REQ-AUTH-010
(SYS-013).

**Done steps whose `implements` hit the changed set** (none reopened; the
rework is carried by the M4A steps above): STEP-M1A-100, 110, 150, 240;
STEP-M1B-030, 040, 090, 120; STEP-M2A-060, 070; STEP-M2B-060; STEP-M3A-010,
020, 030, 050, 060, 070, 080, 090; STEP-M3B-010. Tag counts (implements in
`src`/`docs` / verifies in `tests`): SYS-001 1/2, 002 1/2, 003 1/3, 005 1/2,
008 1/2, 009 1/2, 010 1/2, 011 1/2, 012 1/1, 013 3/1, 014–016 1/1 each, 017
1/7, 018–027 1/1 each, 030 1/1, 031 1/1, 032 2/1.

**Open M3B / M2B boxes of the area (decision 3) — all handled:**
- Re-labelled (M4B) "carried from M3B — user decision 2026-11-29": SYS-014
  (TLS certificate served), SYS-019 (factory provisioning), SYS-026 (USB
  mode), SYS-027 (self-test duration), SYS-028 (shutdown), SYS-029 (reboot
  time), SYS-030 (USB host view), SYS-032 (cloud recovery, rewritten for the
  1.3.1 token).
- Rewritten as virtual-HEM criteria: SYS-012, 013, 015, 016, 017, 018, 020,
  021, 022, 023, 024, 025, 031 (several also gained a separate (M4B)
  criterion where only the physical unit can show the device effect).
- Closed by decision: none in this area (no SYS subject vanished on 1.3.1).
- No open (M2B) box in this area (the checked (M2B) boxes of SYS-008…011
  are kept as firmware 1.2.2 records).

**For the lead — open M3B steps naming SYS REQs** (to be cancelled per
decision 3; their device content now lives in the (M4B) / virtual
criteria above): STEP-M3B-015 (SYS-016, 017), 020 (SYS-032), 030
(SYS-012), 040 (SYS-013), 060 (SYS-029), 070 (SYS-030), 080 (SYS-014), 090
(SYS-020 — becomes the disposable upgrade tests of STEP-M4A-250), 100
(SYS-026, 028). The umbrella STEP-M2A-000 / M3A-000 files list SYS REQs too.

**Decisions taken by Claude under the standing approval (STEP-M4A-290 review
list):** health treats `defrag:"service"` and a 503 as unhealthy, not
`keystore:"broken"` (SYS-003); `L` check-in empties the token cache
unconditionally (SYS-034); upload default time limits derived from the
body size (SYS-020, 023); TLS recovery refuses EPA before the relay
(SYS-032); the EPA bootstrap is bound as a `should` call (SYS-042); the
plain storage unlock is an option of the existing unlock call, suffixed
paths stay default (SYS-031); the passphrase change supports the master
recovery form and keeps the master credential (SYS-013); `check_fw` 500 is
an error, not retried inside the poll (SYS-021).

**Not proposed (stay out of 1.0.0 unless the user asks):** verification
helpers for the attestation JWS, its PoP and the nonce-bound `genuine`
(the [C-SDK] also returns them unverified); an offline verifier for v2
log files; a typed status probe naming the cause of a 409; DIAG upgrade
sub-routes (out of scope per REQ-API-017).

**Cross-area notes:** REQ-API-004's `csr` → bytes decision is applied in
SYS-015 and SYS-018 (and SYS-042); REQ-API-016 migration items from this
area: `DeviceConfig.devid` removed, `csr` bytes (CSR, attestation),
`MAX_FIRMWARE_BYTES` 3 145 727, error classes of wipe (400), install_fw
(409), usbmode (no 406), storage (403), log download (409), provisioning
(409), passphrase change (400), selftest scope wording.
ARCHITECTURE.md §6 quirks 13 (silent upload drops), 15 (log file 406) and
16 (check-in certificate never installed) are obsolete per OAS 431-433,
8235-8237 and 540-543.

## Area TEST — impact analysis (§6.2), firmware 1.3.1 / M4

Approved under user decision 2026-11-29 (standing approval). Sources: `OAS <line>` = `ref/api/hem-api-1.3.1.yaml`; [C-SDK] = https://github.com/KajtomatO/encedo-hem-c-api; hem-playground = https://github.com/encedo/hem-playground (test vehicle, not a source).

### Existing REQs

| REQ | change | why (OAS lines / decision) | action | step |
|---|---|---|---|---|
| REQ-TEST-001 unit tests without a device | record only (rev 8 → 9, stays `verified`) | The rationale "unit tests are the whole verification of an A part" stops being true: M4A adds unattended live runs on a local virtual HEM (decision 4). Statement and criteria unchanged; the local module is reached as `test.localhost`, which the Node unit-test guard (`tests/support/setup.node.ts`, loopback names only) does not let through. "Every binding has a unit test" applies to the 1.3.1 bindings too (REQ-API-017). | Rationale amended. No rework; re-checked at the gate. | STEP-M4A-290 |
| REQ-TEST-002 Node and browser | unchanged | New harness unit tests (guard, gate, hosted refusal) are node-only (`*.node.test.ts`, they need `node:dns`), as existing node-only tests are. | none | — |
| REQ-TEST-003 device tests opt-in | record only (rev 3 → 4, stays `verified`) | Statement holds. Rationale: CI now has a live workflow (REQ-BUILD-008, `workflow_dispatch` + `v*` tags) that sets the URL for its own steps only (decisions 4, 5); pushes/PRs stay unit-only. Last criterion (D10 policy REQ approved before the first integration test) is history: REQ-TEST-005 superseded, successors approved first. | Rationale amended. Code tags (`device-env.ts`, `integration-env.ts`, `vitest.integration.config.ts`, `harness.node.test.ts`) stay. | STEP-M4A-060, STEP-M4A-280 |
| REQ-TEST-004 disruptive never automatic | **meaning change** (rev 4 → 5, `verified` → `needs-reverify`, title changed, filename kept) | Decision 5: disruptive tests may run unattended against a disposable loopback module the run created, behind `EHEM_TEST_DISPOSABLE=1` + parsed-loopback guard; attended elsewhere. Operation list updated for 1.3.1: init OAS 852, wipeout incl. factory OAS 2228-2235, reboot OAS 3858-3865, shutdown OAS 3908-3915, install OAS 3218-3224 / 3350, usbmode OAS 3082-3088, **defrag/start** (new, restarts) OAS 4016-4026; API reboots OAS 544-547. | Statement rewritten (attended class or disposable class). Rev-4 criterion 1 un-checked and replaced by two class criteria; criteria 2-4 keep ticks (attended class). New: grep check of disruptive calls outside `tests/attended/`, `tests/disposable/`, init helper; disposable suite after integration, shutdown last. Rework: `vitest.integration.config.ts` (new `disposable` project), `package.json` (`test:disposable`), `tests/unit/harness.node.test.ts` (attended test asserts CI exclusion of `ci.yml` only → extend to `live.yml`; new grep), `tests/support/attended-env.ts` tag. Done steps that carried it: STEP-M1B-020 (harness) — no reopen, new evidence from M4A steps. ARCHITECTURE D14 / §8 amended by the ARCHITECTURE agent. | STEP-M4A-060, STEP-M4A-050, STEP-M4A-220, STEP-M4A-240, STEP-M4A-250, STEP-M4A-280 |
| REQ-TEST-005 test device policy | **superseded** (rev 4 → 5) by REQ-TEST-007 + REQ-TEST-009 | Describes `my.ence.do` on fw 1.2.2-DIAG and the M1B permissions; 1.2.2 dropped (decision 2), M3B cancelled (decision 3), the upgrade makes the 1.2.2 key storage unreadable and needs wipe + init (OAS 452-463). Split: local virtual HEM (007), physical 1.3.1 unit (009); hosted modules refused (008). | Status `superseded`, `superseded_by: ["REQ-TEST-007", "REQ-TEST-009"]` (a split). Ticks stay (history). Retag `// implements: REQ-TEST-005` in `tests/support/device-env.ts`, `tests/support/test-keys.ts`, `// verifies:` in `tests/integration/device-policy.test.ts`, `tests/unit/test-keys.test.ts`, to 007/009. REQ-NET-011 mentions it in history text (no action). | STEP-M4A-060 |
| REQ-TEST-006 EHEMTEST key hygiene | record only (rev 3 → 4, stays `verified`) | Rule unchanged on 1.3.1; label 1..64 printable ASCII (OAS 4964-4965, 11104-11106) fits `EHEMTEST-<time>-<n>`. `depends_on` REQ-TEST-005 (superseded) → REQ-TEST-007, REQ-TEST-009. Simulated-authenticator pairings carry the prefix. | Rationale + `depends_on` + source. No rework beyond the sweep's message on an uninitialised module. | STEP-M4A-060, STEP-M4A-200 |

Open (M3B) / (M2B) boxes in this area: **none** (all TEST criteria at HEAD are checked).

### New REQs (status `approved`, decision 1)

| REQ | change | why (OAS lines / decision) | action | step |
|---|---|---|---|---|
| REQ-TEST-007 unattended live runs use a fresh local virtual HEM | new; supersedes REQ-TEST-005 (virtual part) | Decisions 4, 5: fresh self-hosted hem-playground per run, loopback-only ports, Caddy root as `EHEM_TEST_CACERT`, clean env; init needs check-in first (OAS 863-866, 1800-1812), post-init busy (OAS 157-166); api.encedo.com allowed. | Scripts up/down/root export, env clearing, baseline live run. | STEP-M4A-060, STEP-M4A-290 |
| REQ-TEST-008 hosted playground modules never a target | new | Decision 5 (`*.playground.ence.do` never a target; same `-sim` fwv as local, so only the host tells). | Refusal by WHATWG-parsed host in global setup + init helper, before any request; no override. | STEP-M4A-060 |
| REQ-TEST-009 physical 1.3.1 unit and what tests may do to it | new; supersedes REQ-TEST-005 (physical part) | Decisions 2-5; upgrade → wipe + init (OAS 452-463); protected set = TLS records + EXTAID pairings (OAS 1337, 9974). (M4B) record boxes. | Policy text now; records at M4B. | STEP-M4B-010 |
| REQ-TEST-010 live firmware gate 1.3.x | new | Decision 2; version needs no token, any state (OAS 1622-1634), `fwv` (OAS 10145-10147). Today `tests/support/integration-global-setup.ts` sends no gate. | Pure rule + global-setup probe (`clockRecovery: false`, no relay); `EHEM_TEST_ANY_FIRMWARE=1`. | STEP-M4A-060, STEP-M4B-010 |
| REQ-TEST-011 no device-identity pins | new | Same suite on local module, CI and physical unit; `hostname` depends on `Host` (OAS 1565-1568), build fields (OAS 1644-1647). Today `tests/integration/reach.test.ts` pins `fwv` 1.2.2; `keys-secp-mode.test.ts` records 1.2.2 behaviour. | `EHEM_TEST_HOSTNAME`; grep test; review of live files. | STEP-M4A-060, STEP-M4A-080, STEP-M4A-120, STEP-M4B-010 |
| REQ-TEST-012 disposable-module guard | new | Decision 5: `EHEM_TEST_DISPOSABLE=1` + WHATWG URL (userinfo/query/fragment refused) + loopback host; Node-specific: resolved addresses all loopback (Node resolves `*.localhost` via getaddrinfo); `-sim` read after it (OAS 1622-1634). C SDK vectors adapted. | Pure function in `tests/support/`, disposable global setup, guarded `describe`, init helper. | STEP-M4A-060, STEP-M4A-280 |
| REQ-TEST-013 simulated authenticator | new | Pairing/approval unattended: ext/init…token (OAS 1058-1543), ctx binding (OAS 1318-1323, 1432-1438), sealing (OAS 1337-1342, 9970-9988). Plugged in as the library's pairing/approval relays (REQ-AUTH-016, REQ-AUTH-026). Today pairing/approval live tests are attended only (`tests/attended/mobile-approval.test.ts`). | Test-support authenticator + fixtures + live cycle. | STEP-M4A-200 |
| REQ-TEST-014 policy-dependent tests assert their module's branch | new | Decision 5 policy matrix `[]` / all three; policy set once (OAS 380-384, 9655-9664); branches: raw ECDH 403 (OAS 6590-6598, 6700-6703), `/pubkey` (OAS 4343-4347), `return_pubkey` (OAS 4455-4459). | Init helper takes policy; tests read and assert; both legs locally at the gate. | STEP-M4A-060, STEP-M4A-130, STEP-M4A-160, STEP-M4A-280, STEP-M4A-290 |
| REQ-TEST-015 one recorded hem-playground pin | new | Decision 6 / user note 2026-11-29: pin f475f49 until changed; commit or tag before the M4B gate; one file read by local script and `live.yml` (complements REQ-BUILD-008). | Pin file + checks. | STEP-M4A-060, STEP-M4A-280, STEP-M4B-020 |
| REQ-TEST-016 virtual-HEM difference log | new | `ref/api/README.md`: simulator is a test vehicle, differences logged in `docs/FW-1.3.1-DIFFERENCES.md`, settled on hardware; known gaps (TLS by proxy, no power cycle, host clock, auth check order) per [C-SDK] / hem-playground. | Log started at the baseline run; rows settled at M4B. | STEP-M4A-060, STEP-M4A-270, STEP-M4B-010 |

### Cross-area notes for the lead
- REQ-BUILD-008 (BUILD area) depends on REQ-TEST-003/004; REQ-TEST-015 depends on REQ-BUILD-008 (no cycle).
- ARCHITECTURE.md D10 (cites REQ-TEST-005), D14 and §8 ("Disruptive … never run automatically") need the disposable class and the successors; anchors used here: `#8-testing-policy`, `#10-milestones`, `#1-decisions-fixed`, `#53-mobile-approval`.
- `superseded_by` of REQ-TEST-005 is a two-element list (split), unlike the single IDs elsewhere; the trace generator must accept it.
- Workplan: todo/STEP-M1B-000 mentions REQ-TEST-00x (historic). The cancelled M3B steps in `workplan/todo/` (e.g. STEP-M3B-090 upgrade tests, STEP-M3B-050 pairing) are replaced by STEP-M4A-250 / STEP-M4A-200 under the disposable class and the simulated authenticator.
