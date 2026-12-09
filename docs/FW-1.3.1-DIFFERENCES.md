# Firmware 1.3.1 — the virtual HEM against the reference

From M4 the library is developed and its live suites run against a **virtual
HEM**: a fresh local [hem-playground](https://github.com/encedo/hem-playground)
module per run (ARCHITECTURE.md §8.1, `tests/README.md`). The virtual HEM is
the test vehicle, not the contract: the contract is the vendored reference
`ref/api/hem-api-1.3.1.yaml`, cited as `OAS <line>`, and the physical device
is the final arbiter (REQUIREMENTS-MANAGEMENT.md §8). This log records every
place where the virtual HEM answers differently from the reference, and every
reference behaviour it cannot show, before a live test is adapted to it,
skipped for it or left without it (REQ-TEST-016).

**Rules.**

- The library follows the reference, never the simulator. A live test that
  cannot pass on the simulator for a reason below is skipped there only —
  `skipOnSimulator(context, 'D-<nn>', why)` from `tests/support/simulator.ts`,
  which recognises the simulator by the `-sim` suffix of the reported `fwv` —
  and is never removed. A test that accepts both answers names its row in a
  comment.
- **Effect** starts with `skipped:`, `adapted:` or `recorded:` and names the
  test file, or starts with `none`. `tests/unit/differences-log.node.test.ts`
  checks that every simulator skip names a `skipped:` row naming its file, that
  every file a `skipped:` / `adapted:` / `recorded:` row names mentions the
  row, and that every row a live test mentions exists.
- **State** is *open* (to be settled on the physical unit at M4B), *settled*
  (with the M4B finding and date) or *simulator only* (an artefact of the
  playground with no device counterpart). Every *open* row is settled at M4B
  or carried forward by a recorded user decision (REQ-TEST-016, REQ-TEST-009).
  A carried row stays *open*; its **Effect** ends with `Carried by the user
  decision of <date> (<why>)`, followed by where it goes when the decision
  says so, and the run that carried it lists it. A row whose other parts
  were settled on the unit is *settled* with its carried part and that
  decision stated in **State** (D-02, D-32).
- Findings only: no credentials, tokens, key ids or wire logs. The raw run
  logs stay in the git-ignored `tmp/playground/logs/`.

**Simulator** is hem-playground at the pinned commit
`f475f49f0d85c915977a7e0544720f994b75ea17` (`scripts/hem-playground.pin`;
reviewed and kept at the 1.0.0 release gate, 2026-12-09), which reports
`Encedo nGINE FW v1.3.1-sim` and `hwv` `PPA rev 2.2`, run by
`scripts/playground.sh` (Compose project `hem-js`, Caddy on loopback port
18443). "Observed" means seen in the baseline run of STEP-M4A-060 on
2026-11-29 (section *Runs*); "expected" means taken from the playground's
documentation and not yet exercised by a test, with the step that will.

## Differences

| ID | Operation | OAS | Reference says | Virtual HEM (f475f49) | Effect on the tests | State |
|---|---|---|---|---|---|---|
| D-01 | TLS on the HTTPS port; TLS import, the provisioning certificate, TLS recovery | 46, 452-463 | The device terminates TLS 1.3 itself (two suites) with the certificate of its keystore record `DNS:<hostname>`; a TLS import, the check-in `newcrt` and the TLS recovery replace that certificate. | Observed: Caddy 2.10 terminates TLS with its local CA (a new root with every fresh volume; leaf issuer `Caddy Local Authority - ECC Intermediate`, 12 h); the module is chosen by the TLS server name. The init creates `TLS PrivateKey` / `TLS Certificate` records that are not the served certificate. Expected (hem-playground README): a TLS import is refused and the provisioning-certificate write answers 406, so TLS import, provisioning certificate and recovery cannot be shown. | adapted: `tests/integration/reach.test.ts` — trust is `EHEM_TEST_CACERT` (the exported Caddy root) as the only anchor; the recorded certificate is Caddy's. The TLS import and recovery live tests skip on the simulator (D-25, D-27). | settled (physical unit 2026-12-05, STEP-M4B-010: the device terminates TLS 1.3 itself (`TLS_CHACHA20_POLY1305_SHA256`) with a ZeroSSL ECC DV certificate for its host name, valid to 2027-03-02, which Node's bundled roots trust; TLS import, provisioning certificate, newcrt and recovery are D-25, D-26, D-05 and D-27) |
| D-02 | The device clock (RTC) and the uptime clock | 741-749, 9387-9390 | Before the first RTC set the device time is the uptime, the challenge `exp` is uptime + 60; with `trusted_ts` off every login `iat` sets the RTC; the clock drifts. | Observed: a fresh module and a module after an API reboot report `clockSet` false until a check-in. Expected (C SDK log of the same commit, https://github.com/KajtomatO/encedo-hem-c-api): the simulator keeps the host's clock and only hides it until the RTC flag is set; the challenge `exp` is host time + 60; a login `iat` sets the flag the first time only; no drift. | none — the uptime-clock and drift rules are unit-tested (REQ-AUTH-009); `tests/attended/broker-drift.test.ts` stays attended; on the unit `tests/attended/open-items-m4.test.ts` (item-tts) measures the clock around a `trusted_ts`-off login. | settled (physical unit 2026-12-07 and 2026-12-08, STEP-M4B-010: the clock drifts — host − device about 1 s at 2026-12-07T16:14:21Z, 4.35-4.43 s at 2026-12-08T12:51:58Z and 4.65-4.79 s at 14:46:36Z, with no restart: slow by about 38-63 ppm (central about 46-48 ppm, about 4 s a day); with `trusted_ts` switched off, one fresh login set the RTC, already set, to its `iat` (host − device −0.37 to −0.16 s after it, OAS 741-743), as the reference. The challenge `exp` with `trusted_ts` off before the first RTC set (uptime + 60, OAS 9389) was not shown — the unit runs with `trusted_ts` on and its clock set — and is carried by the user decision of 2026-12-07) |
| D-03 | `GET /api/auth/token` (login challenge) on a module that is not initialised | 643-646 | Check order: 403 when `trusted_ts` is on and the RTC is not set, then 409 not initialised, then 409 busy. | Observed: after a classic wipe, before the check-in, the challenge answers 409. Expected (C SDK log): the simulator checks "not initialised / busy" (409) before its `trusted_ts` 403. Whether the wiped module has `trusted_ts` on is not reported. | adapted: `tests/disposable/10-wipe-reinit.test.ts` — the login before the check-in accepts 403 or 409 and records which. Carried by the user decision of 2026-12-05 (no wipe, no provisioning; not among the checks chosen in STEP-M4B-010) to a unit that may be wiped. | open |
| D-04 | Reboot, shutdown and power | 544-547, 3858-3865, 3908-3915 | An API reboot restarts the device (seconds unreachable); after a shutdown the device needs a power cycle and gives no reply. | Observed: an API reboot is an instant new boot (status answers again within 1 s with uptime 0 and the clock unset); after a shutdown the module's connection is dropped and the proxy answers **502**. A container restart is not a power cycle (the boot state lives in Redis); a shut-down module stays down until it is reset (`scripts/playground.sh reset`) or the stack is torn down. | adapted: `tests/disposable/90-shutdown.test.ts` — after the shutdown the simulator's 502 is accepted beside "no reply"; it runs last. `tests/disposable/30-reboot.test.ts` asserts nothing about the unreachable window. Power-cycle tests stay attended. | settled (physical unit 2026-12-05 and 2026-12-07, STEP-M4B-010: an API reboot acknowledged, unreachable on the way and answering again 14 s after the request (uptime 7 s, clock unset); unplugged and plugged back, uptime 8 s and the clock unset; unplugged, no route to the device (`ENETUNREACH`); a shutdown acknowledged, then no reply at all (no 502) and the host lost the CDC-ECM device; back after a power cycle (uptime 8 s, clock unset) — as the reference. Each time the client came back with one new login, after the reboot and the power cycle through one automatic check-in) |
| D-05 | `POST /api/system/checkin` cloud actions and `newcrt` | 540-543, 1914-1933 | With `trusted_backend` the backend's reply may carry an action (lock, wipe, reboot, brick, upgrade) that the device runs, and a `newcrt` that replaces the TLS certificate. | Observed: the check-in through `api.encedo.com` answers `OK` (once with a `newuis`); in the run of STEP-M4A-080 every check-in (fresh module, initialised module, after a wipe) answered `OK` and left the clock set, with no `newcrt`. Expected (hem-playground README): actions are reported but never run; `newcrt` is reported as `ERROR`. | none — actions, the token-cache drop on `L` (REQ-SYS-034) and `newcrt` are unit-tested only (STEP-M4A-080). On the unit the check-in answered `OK` with a `newuis`, no action and no `newcrt` (STEP-M4B-010). Carried by the user decision of 2026-12-08 (only `api.encedo.com` can trigger the actions and `newcrt`) to a later session or unit; 1.0.0 is not blocked. | open |
| D-06 | `GET /api/system/version` release CIDs | 1644-1647 | `fwc` / `blc` are present when the footer carries a CID (release builds). | Observed (also in the run of STEP-M4A-080): the reply has no `fwc` / `blc`; it carries the bootloader group (`blv` `Encedo Secure Bootloader v2.0.2`, `blk`, `bls`) and `uis`, no `sd_csd` / `sd_cid` (no token sent, initialised). | none — the CIDs are optional and asserted only when present (`tests/integration/system.test.ts`, REQ-TEST-011). | settled (physical unit 2026-12-05, STEP-M4B-010: `fwc` and `blc` present, also on this DIAG/DEBUG build) |
| D-07 | `GET /api/system/selftest` `repo_stats` | 10232-10243 | `fragmented` and `freeslots` are computed from the key store. | Observed (run of STEP-M4A-080): every field of the 1.3.1 required list plus `selftests` and `se_state`; `repo_stats` `{total 2, deleted 48, invalid 0, fragmented 0, freeslots 510}` — `fragmented` stays 0 with 48 deleted records against 2 live ones. | none — presence and types only (`tests/integration/system.test.ts`). | settled (physical unit 2026-12-05, STEP-M4B-010: `repo_stats` `{total 3, deleted 173, invalid 0, fragmented 95, freeslots 22488}` — `fragmented` is computed, as the reference) |
| D-08 | `POST /api/auth/init` `storage_mode` | 9626-9633 | One of 80, 81, 83, 160, 161, 163; anything else is 400. | Expected (C SDK log): any number is accepted. | none — the library refuses a value outside the list before any request (REQ-AUTH-022), so no live test sends one. | simulator only |
| D-09 | Request rate, key count, module lifetime | 52, 424, 10232-10243 | No request-rate limit (the DoS protection bounds the header time only); the key count is bounded by the key store. | Expected (hem-playground README): at most 3000 requests per minute per module (then 429), 512 keys per module, idle modules dropped after 30 days, 3 modules per owner e-mail. | none — the suites stay far below the limits (pacing 150 ms); a 429 would be a simulator artefact, not a device answer. | simulator only |
| D-10 | `POST /api/crypto/hmac/verify` in stored-key mode with an asymmetric KID | 5491-5494 | An asymmetric key gives `verified: false`. | Observed: 404 (`HemNotFoundError`). | adapted: `tests/integration/signatures.test.ts` — either outcome is accepted and recorded. | settled (physical unit 2026-12-05, STEP-M4B-010: `verified: false`, as the reference) |
| D-11 | The busy window after `auth/init` (PPA disk format) | 157-166, 966-967 | An OAS-internal conflict: 157-166 says every `/api/` endpoint except status and version answers 409 until `format` is `done`; 966-967 says the non-`/api/system/*` endpoints. | Observed: `GET /api/system/config` answers 409 during the format (`status1`); `format` reads `done` about 4.1 s after the init reply. The simulator follows 157-166. | none — the init helper and the re-initialisation wait for `format` before any other call (157-166). Carried by the user decision of 2026-12-05 (no wipe, no provisioning; not among the checks chosen in STEP-M4B-010) to a unit that may be wiped. | open |
| D-12 | `GET /api/system/config/attestation` | 2571-2597 | A provisioned PPA answers `crt` (the certificate stored in the secure element, issued by the Encedo custody CA) and `genuine`. | Observed: `genuine` and `crt`; the certificate is the self-signed pair `scripts/playground.sh` generates for the module (`PG_ATT_KEY` / `PG_ATT_CERT`), not an Encedo chain. | none — the shape is asserted, the chain is not. | simulator only |
| D-13 | The HTTP layer and TLS: header names, keep-alive, ALPN, malformed requests, the TLS version and suites | 46, 48, 50-52, 58-59, 100, 120, 134-135, 298-319, 331, 425-428 | The firmware parses HTTP itself: at most 32 headers and, over HTTPS, a header block of at most 11680 bytes, names case-insensitive, keep-alive honoured, no reply for a malformed request; TLS 1.3 only, with `TLS_CHACHA20_POLY1305_SHA256` and `TLS_AES_256_GCM_SHA384`. The reference says nothing about ALPN; whether the device offers any is open, to be checked on hardware (M4B). | Expected (hem-playground README): Caddy fronts the module, so header handling, keep-alive and the answers to malformed requests are Caddy's. Observed (run of STEP-M4A-260, both legs): Node 24 negotiates TLSv1.3 with **`TLS_AES_128_GCM_SHA256`**, a suite the device does not offer, and no ALPN protocol; the `X-Request-ID` echo is the module's (OAS 331, as the reference). | recorded: `tests/integration/transport.test.ts` — the protocol, suite and ALPN are logged, only "TLS 1.2 or later" is asserted; the device's TLS and HTTP layer are probed on raw connections by the attended `tests/attended/short-gaps-m4.test.ts` (gap-http), which asserts the keep-alive, header-name, 32 / 33-header, malformed-request, oversized-header and TLS answers below (REQ-NET-013, REQ-TEST-016). | settled (physical unit 2026-12-05, 2026-12-07 and 2026-12-08, STEP-M4B-010: the device itself negotiates TLSv1.3, `TLS_CHACHA20_POLY1305_SHA256` for Node's default offer and `TLS_AES_256_GCM_SHA384` when only that is offered; TLS 1.2 only is refused with alert `protocol_version` (70) and `TLS_AES_128_GCM_SHA256` only with `handshake_failure` (40) (OAS 46, 48); with `http/1.1` offered no ALPN protocol is selected (the reference names none); a valid `X-Request-ID` is echoed (OAS 331). Two requests with `Connection: keep-alive` on one connection are both 200 with `Connection: keep-alive`, and a 404 keeps the connection; a request without a `Connection` header is answered 200 with `Connection: close` and closed (OAS 298-319, 425). Mixed-case header names are honoured, and a POST with a lower-case `content-length` gets 404, not 411 (OAS 51, 120, 426-427). An `HTTP/1.0` request line is answered `HTTP/1.1 200`; an `HTTP/2.0` request line, a line that is not HTTP and a header line without a colon get no byte and are closed in 7-19 ms (OAS 50, 52). An unknown method gets 405 with `Connection: close` and no `X-Request-ID` echo (OAS 58-59, 134-135, 331). 32 headers are answered 200, 33 get no byte and are closed; a header block of about 8 KB is answered 200, one of about 12 KB (over the 11680-byte buffer) gets no byte and is closed after 14 ms, with no restart and `fls_state` 0 (OAS 46, 52, 100); an idle connection is closed after about 2 s (OAS 52) — as the reference) |
| D-14 | `GET /api/system/config` HSTS and DoS-protection settings | 330, 423-424 | Factory defaults: HSTS off, DoS protection on with 2 s. | Observed: a module initialised by the harness reports `http_option_hsts` true and `http_option_dosprot_mode` 0. | none — the configuration read reports what the device sends (`tests/integration/config-logger.test.ts` logs it). | settled (physical unit 2026-12-05, STEP-M4B-010: HSTS off and `http_option_dosprot_mode` 2 on the unit as the user provisioned it — the reference's defaults) |
| D-15 | Factory wipe and plain HTTP | 452-463, 2228-2235 | After a factory wipe the device has no HTTPS until it is initialised again; over plain HTTP `status` reports `https: false`. | Expected (hem-playground README): `https: false` is reported over HTTP while Caddy keeps serving HTTPS. The harness publishes no plain-HTTP port. | recorded: `tests/disposable/12-factory-wipe.test.ts` — the `https` member of the status after the factory wipe and after the re-initialisation is logged, never asserted; the harness reaches the module through the proxy's HTTPS only (no plain-HTTP port is published), so the plain-HTTP reply after a factory wipe is a physical-device check (REQ-SYS-035, M4B). Carried by the user decision of 2026-12-05 (no wipe, no provisioning; not among the checks chosen in STEP-M4B-010) to a unit that may be wiped. | open |
| D-16 | `GET /api/system/version` `fwk` | 1628-1629, 10149-10151 | `fwk` is the firmware footer's X25519 application key, the same bytes as the check-in challenge's `aud`; not the Ed25519 publisher key that `blk` shows. | Observed (run of STEP-M4A-080, both legs): `fwk` equals `blk` and differs from the check-in `aud`. | recorded: `tests/integration/system.test.ts` — the comparison of `fwk`, `blk` and the decoded `aud` is logged, never asserted. | settled (physical unit 2026-12-05, STEP-M4B-010: `fwk` equals the check-in `aud` and differs from `blk`, as the reference) |
| D-17 | `POST /api/system/config` user-key change with a proof that does not check out | 2249-2261, 2464-2466, 10612-10618 | 400 with the body `{"updated":false}` when nothing else in the request changed; the key is not changed. | Observed (run of STEP-M4A-090, both legs): 400 with **no body**; the key is unchanged (the passphrase the other client set still logs in). | adapted: `tests/disposable/25-passphrase-change.test.ts` — the 400 (`HemBadRequestError`) and the unchanged key are asserted; the body is recorded and either `{"updated":false}` or none is accepted. The body is unit-tested in the passphrase-change unit tests. On the unit `tests/attended/open-items-m4.test.ts` (item-stale) asserts the 400 and records the body. | settled (physical unit 2026-12-08, STEP-M4B-010: a session logged in before another client changed the user passphrase tried a change; it was refused with 400 (`HemBadRequestError`) and the body `{"updated":false}`, and the temporary passphrase still logged in, so the key was not changed — as the reference) |
| D-18 | `POST /api/keymgmt/search` reply envelope | 11338, 11347-11354 | `KeyListEnvelope` requires `invalid` in the search reply too (unreadable records met from the start of the storage, no page slot). | Observed (run of STEP-M4A-100): the search reply has `offset`, `deleted`, `total`, `listed` and `list` but no `invalid`; the list reply carries `invalid` 0. | recorded: `tests/integration/keys.test.ts` — the member names of a search reply are logged, `invalid` is never asserted there; the library reads `invalid` as optional (0 when absent, REQ-KEY-004) and the list reply's `invalid` is asserted. | settled (physical unit 2026-12-05, STEP-M4B-010: the search reply carries `invalid` (0), as the reference) |
| D-19 | `POST /api/keymgmt/update` — the rewritten record's place in `list` | 4898-4899 | The new record is appended at the end of the storage and the old one wiped, so the updated key moves to the end of `list`. | Observed (run of STEP-M4A-110, both legs): of four records (the two TLS records, key A, key B) key A stayed third and B last after a label-only update — the key keeps its position; the C SDK log of the same commit (https://github.com/KajtomatO/encedo-hem-c-api) saw the same for description and removal updates. | recorded: `tests/integration/keys-m2.test.ts` — the positions before and after a label-only update are logged, never asserted; the library documents "do not rely on the list order" (REQ-KEY-006). | settled (physical unit 2026-12-05, STEP-M4B-010: after a label-only update the key moved to the end of `list` (from fourth to fifth of five records), as the reference) |
| D-20 | `POST /api/crypto/hpke/seal` to a stored key pair of a type that is no HPKE KEM (ED25519) | 7390-7397, 7450-7467 | Check order: key lookup (404), then the key type (400 for secp256k1, Edwards, ML-DSA, symmetric), then the `HPKE` flag of a key pair (403), so such a key pair is 400. | Observed (run of STEP-M4A-190, both legs): an ED25519 key pair (default mode) → **403**; the simulator checks the flag of a key pair before the type on seal. `hpke/open` was not probed with it; the C SDK log of the same commit (https://github.com/KajtomatO/encedo-hem-c-api) saw 400 there, the reference order. | adapted: `tests/integration/hpke.test.ts` — the ED25519 seal accepts 400 or 403 and records which (REQ-OPS-023); the library maps both by the status table, no client check. | settled (physical unit 2026-12-05, STEP-M4B-010: 400, as the reference) |
| D-21 | `POST /api/auth/ext/mac` with a low-order `epk` | 1292-1294, 9714 | The shared-secret failure of a low-order key (u = 0) is 500. | Observed (run of STEP-M4A-200, both legs): **400**. `ext/init` with the same key answers 400 on both, as the reference (OAS 1075). | adapted: `tests/integration/ext-auth.test.ts` — the `ext/mac` probe accepts 400 or 500 and records which; the library maps both by the status table (the 500 message names the low-order key). | settled (physical unit 2026-12-05, STEP-M4B-010: `ext/mac` 500, as the reference; `ext/init` 400) |
| D-22 | `POST /api/auth/ext/validate` with a low-order `epk` claim | 1147-1156, 1198-1199 | The `epk` claim's format is checked before the store, its X25519 agreement only after it: a low-order `epk` gives 400 **with the app key already stored** (no audit record). | Observed (run of STEP-M4A-200, both legs): 400 with **nothing stored**; the simulator checks the agreement before the store (hem-playground `DEV-501` comment). | adapted: `tests/disposable/40-ext-authenticator.test.ts` — the 400 and its message naming the `EXTAID` records are asserted; whether a record was stored is recorded, either is accepted and a stored one is deleted. The message is unit-tested. Carried by the user decision of 2026-12-05 (no wipe, no provisioning, no new pairing; not among the checks chosen in STEP-M4B-010), confirmed 2026-12-07, to a unit that may be wiped; 1.0.0 is not blocked. | open |
| D-23 | `GET /api/logger/{file}` — the line terminator of an audit-log file | 8242, 8293-8294 | Every line of a PPA file ends in CRLF (an EPA publishes the lines over MQTT without CRLF). | Observed (run of STEP-M4A-210, both legs): the downloaded file (`text/plain`, 575 bytes, 5 lines) ends its lines in LF, not CRLF; its content is otherwise v2 as the reference says. | recorded: `tests/integration/config-logger.test.ts` — the lines are split on CRLF or LF and the terminator seen is logged, never asserted; the library returns the bytes verbatim and parses no line (REQ-SYS-011). | settled (physical unit 2026-12-05, STEP-M4B-010: CRLF, as the reference (94 lines, every one signed)) |
| D-24 | `POST /api/system/config` with `gen_csr` | 2308-2316, 10693-10705 | The reply carries `csr` (base64 DER PKCS#10 v1 for the stored key `DNS:<hostname>`) and, when the device can produce one, `genuine` (PPA: secure element slot 0). | Observed (run of STEP-M4A-220, both legs): `csr` is one DER SEQUENCE of 357 bytes; the reply has **no `genuine`**, although the module's attestation signs a `genuine` with its key (D-12). | recorded: `tests/integration/csr-attestation.test.ts` — the CSR is asserted to be one DER SEQUENCE; whether `genuine` comes with it is logged, and its three segments are asserted only when present. | settled (physical unit 2026-12-05, STEP-M4B-010: a 376-byte DER CSR with `genuine` (three segments), as the reference) |
| D-25 | `POST /api/system/config` TLS import on an initialised module | 2280-2306, 10422-10459 | A certificate alone replaces the stored certificate when it matches the stored key `DNS:<hostname>`; identical material counts as imported; the reply is `updated: true, reboot_required: true`. | Expected (hem-playground README, https://github.com/encedo/hem-playground): a TLS import is refused ("a playground module keeps the certificate of its domain"), and the served certificate is the proxy's (D-01). | skipped: `tests/disposable/15-tls-import-recovery.test.ts` — the certificate-only import of the served certificate; the request bodies and the bundle checks are unit-tested (REQ-SYS-014), the import itself is a physical-device check (M4B). Carried by the user decision of 2026-12-05 (no wipe, no provisioning; not among the checks chosen in STEP-M4B-010) to a unit that may be wiped. | open |
| D-26 | `POST /api/system/config/provisioning` on a module that is not initialised | 2968-3081 | A PPA in factory state (no certificate stored) stores the certificate (200); one that holds a certificate answers 406 before reading the body; an initialised device 409. | Observed (run of STEP-M4A-220, both legs): after a factory wipe the module answers its own nonce-less token and certificate (455 bytes) with 406, the reference's answer for a chip that holds a certificate; an initialised module answers 409 as the reference. Expected (hem-playground README): every write of a module that is not initialised is 406, so the success path cannot be shown. | recorded: `tests/disposable/12-factory-wipe.test.ts` — the answer of the wiped module to its own token and certificate is logged and asserted as `HemOperationFailedError` (the reference's 406 for a chip that holds a certificate); `tests/disposable/15-tls-import-recovery.test.ts` asserts the 409 of the initialised module. The success path needs a PPA in factory state (M4B, conditional). Carried by the user decision of 2026-12-05 (no wipe, no provisioning; not among the checks chosen in STEP-M4B-010) to a unit that may be wiped. | open |
| D-27 | TLS recovery: attestation, the provisioning cloud, the bundle write | 46, 2170-2189, 2280-2292 | A PPA without TLS material gets a bundle `{emp, key, crt}` for its secure element from the provisioning cloud and serves it after a reboot. | Expected: the module's TLS is the proxy's (D-01) and it refuses a TLS import of an initialised module (D-25); its attestation key is the run's generated test pair (D-12), for which the cloud has no device. | skipped: `tests/disposable/15-tls-import-recovery.test.ts` — no request goes to the provisioning cloud; the call (version read, EPA refusal, one token, the bundle verbatim) is unit-tested (REQ-SYS-032), the recovery itself is a physical-device check (M4B). Carried by the user decision of 2026-12-05 (no wipe, no provisioning, no new pairing; not among the checks chosen in STEP-M4B-010), confirmed 2026-12-07, to a unit that may be wiped; 1.0.0 is not blocked. | open |
| D-28 | `POST /api/system/config` HTTPS bootstrap of a PPA that is not initialised | 2170-2189 | The bootstrap `tls` is accepted once per power-up: a second one is 409 until a reset; the bundle is checked by the HTTPS task, which does not start HTTPS with material that does not fit the device. | Observed (run of STEP-M4A-220, both legs): after a factory wipe the first bootstrap (a bundle of the exact shapes) is an empty 200 without a token, and so is the **second** one since power-up (the reference: 409); the status read through the proxy carries no `https` member before or after. | adapted: `tests/disposable/12-factory-wipe.test.ts` — the first bootstrap's empty 200 without a token is asserted; the second is logged, a 409 is asserted to be `HemDeviceStateError` and a 200 is accepted. Carried by the user decision of 2026-12-05 (no wipe, no provisioning; not among the checks chosen in STEP-M4B-010) to a unit that may be wiped. | open |
| D-29 | `POST /api/system/config/attestation` — `device.assurance` and the signer | 2702-2705, 10967-10972 | `assurance` `hard` means a PPA whose token is signed inside the ATECC608 secure element (slot 0, the device certificate key); `soft` an EPA signed with its derived attestation key. | Observed (run of STEP-M4A-230, both legs): `hwv` `PPA rev 2.2`, **`assurance` `hard`**, the token signed with the run's generated attestation pair (D-12) in software — the header `kid` is the SHA-1 of the header `jwk` and equals the SKID of the nonce-less `genuine`; no `fw_cid` / `bl_cid`. | recorded: `tests/integration/attestation-token.test.ts` — the device block is logged; the header `kid` / `jwk` link and the ES256 signature are asserted, `assurance` never is. A verifier must not trust a virtual-HEM token (`device.assurance` on the physical unit: M4B, REQ-SYS-037). | simulator only |
| D-30 | `GET /api/system/defrag/check` and `GET /api/system/defrag/start` | 3946-4120, 11169-11216 | The report walks the real key log: `used` is the end of the last record, `invalid` / `duplicates` / `broken` count damaged records, `reserved` is the RESERVED sector's state; `reclaimable` follows the plan rules (backup fits RESERVED, at least 8 KB shift at every slot boundary crossed, at least 8 KB gain); the start answers 409 with the report for `invalid` > 0, 503 without RAM, 500 when the request cannot be written; after a 202 the device is away for some seconds while the reclaim runs at boot. | Observed (run of STEP-M4A-240, both legs): a record-size model — each delete adds to `deleted_size` (192 bytes plus the key's own lengths), `used` is the live records plus `deleted_size` (it grows on a delete); `invalid`, `duplicates`, `broken` and `broken_size` always 0 and `reserved` always `idle`; `reclaimable` exactly when `deleted_size` ≥ 8192 (40 holes in the run); a 202 with the report, then an instant new boot (status answered within 12 ms, uptime 0, clock unset) with the holes gone (`deleted` 0, `used` back to the live records) and the live keys kept; a second start 200 with the report. Expected (hem-playground source at the pin): never 409 with a report, 503 or 500. | recorded: `tests/integration/defrag-check.test.ts` — the report and one hole logged, only `keys`, `deleted`, `deleted_size` and `invalid` asserted; `tests/disposable/35-defrag.test.ts` — holes are made until the report says `reclaimable`, nothing about the away window is asserted. The 409 with a report, 503, 500 and non-zero `invalid` / `broken` are unit-tested only (STEP-M4A-240). | settled (physical unit 2026-12-05 and 2026-12-07, STEP-M4B-010: the report follows the key log — a key created and deleted moved `used` on the create, not on the delete; with 177 holes (`deleted_size` 64256) `reclaimable` and `reclaimable_size` 64256, `reserved` `idle`, the damage counters 0; the start answered 202 with the report, the unit was away and answered again 22 s after the request (uptime 14 s, clock unset), with `deleted` 0, `used` 67296 → 3040, every key kept (id, label, type) and a test key's HMAC unchanged — as the reference (OAS 4020-4032). The 409 with a report, 503 and 500 were not met: the unit has no damaged record) |
| D-31 | The upgrade family: `upload_fw`, `check_fw`, `install_fw`, `upload_ui`, `check_ui`, `install_ui`, `usbmode` | 3082-3402, 3471-3668 | `check_fw` verifies the image's Ed25519 signature with the running firmware's publisher key, its footer and its version (no downgrade), and strict Intel HEX; a failed check is 406 until the next upload. `install_fw` restarts into the bootloader, which installs the image; status reports `fw_upgrade` until the next reboot. `check_ui` answers 201 also with nothing uploaded and then ends as failed; a finished check reports 200 or 406 once and goes idle. Only an archive signed by one of three pinned publishers passes. `usbmode` restarts into the bootloader's USB mode and the device leaves the network. | Observed (run of STEP-M4A-250, both legs): a `.bin` image passes the check unless its first byte is 0xFF; no signature, footer or version is checked (the source at the pin also takes a `.hex` image when it is well-formed Intel HEX, not exercised). The check answers 201, 202, then the result (about 0.4 s at a 200 ms interval); a failed result stays 406 on every call, for the dashboard too (source at the pin). `install_fw` is an instant new boot (status within 12 ms, uptime 0, clock unset) with `fw_upgrade` set and nothing installed; the next reboot clears `fw_upgrade`. `check_ui` with nothing uploaded answers 201 on every call (the 3 s bounded check ended with `HemTimeoutError`). The archive check follows the pinned publishers and the tar rules. `usbmode` is a plain reboot (status within 0.6 s, uptime 0, clock unset). | adapted: `tests/disposable/60-upgrade.test.ts` — the test image is generated (any non-0xFF `.bin`), the refused image has an erased first byte, and a dashboard check without an upload is bounded at 3 s with a `HemTimeoutError` accepted on the simulator beside the reference's `verified: false`; `tests/disposable/70-usbmode.test.ts` — the module is expected back with a new boot. The physical install (a signed image), the archive of a pinned publisher and the device's USB-mode presentation are M4B. Carried by the user decision of 2026-12-05 (the upgrade family not among the checks chosen in STEP-M4B-010); its `usbmode` part, D-34 on the unit, stays with D-34, left an open point by the user decision of 2026-12-09 (not a priority); recorded as a carry to a host that survives the re-enumeration, 1.0.0 not blocked (the user's answer of 2026-12-09, "Carry it, like D-05"). | open |
| D-32 | `POST /api/auth/token` with the scope `storage:disk2` | 34-35, 287, 810-817, 7821, 7841, 7886-7888 | `storage:disk<N>` names disk 0 or 1, and 0 to 2 in a DEBUG build (an R&D build, not a release image); a scope value that is not valid is 400 at the login. Disk number 2, the internal volume, exists in DEBUG builds only (7821), and an unlock of disk 2 in a DEBUG build exposes it read-only, also with a `:rw` scope (7886-7888). | Observed (every integration run since STEP-M4A-070, both legs): the login is refused with 400, a release build's answer (the simulator reports `v1.3.1-sim`, not a DEBUG build). | adapted: `tests/integration/scopes.test.ts` — a DEBUG build (`fwv` carries `-DEBUG`) is expected to issue the token, any other build to refuse it with 400 (STEP-M4B-050, user decision 2026-12-07); the token is never used. The client refuses `storage:disk2` before any request on every build (REQ-AUTH-028). | settled (physical unit 2026-12-05, STEP-M4B-010: the unit runs `Encedo nGINE FW v1.3.1-DIAG-DEBUG` and issues the token for `storage:disk2`, as the reference says for a DEBUG build. On 2026-12-07 its USB host view showed a third, write-protected 2 GiB volume beside disks 0 and 1; that it is disk 2 was not checked and no unlock of disk 2 was tried. The 400 of a release build was not checked on hardware — the unit has no release image — and is carried to a release image by the user decision of 2026-12-07) |
| D-33 | `POST /api/auth/ext/token` with the app's reply to an `authreq` that carries `ctx` | 233, 1432-1438 | The `jti` MAC is recomputed with the `ctx` of the `authreply`, so the authenticator's reply must carry the request's `ctx`; one that is missing or differs is 401 without consuming the nonce. | Observed (run of STEP-M4A-200, both legs): the simulated authenticator (`tests/support/sim-authenticator.ts`) returns the `ctx` and its reply is redeemed; a reply with another `ctx` or none is 401. | recorded: `tests/attended/mobile-approval-m4.test.ts` — push 7 records whether the app's reply to a request with `ctx` is redeemed or refused with 401; the library sends `ctx` as given and maps the 401 (REQ-AUTH-014). | settled (physical unit 2026-12-05, STEP-M4B-010: the Encedo app on the paired Android phone was sent an `authreq` that carries `ctx` twice, at 20:40Z and, after the user updated the app (user statement 2026-12-05), at 20:47Z (the app versions were not recorded); its reply was refused with 401 both times, while its replies to requests without `ctx` were redeemed. That is consistent with the app not returning `ctx` and the device recomputing the MAC as the reference says (OAS 1432-1438); the members of the app's reply were not recorded) |
| D-34 | `GET /api/system/upgrade/usbmode` — what the USB host sees | 15, 41, 3086-3089, 3124 | About 2 s after the 200 the device restarts into the bootloader's low-level USB mode and serves no further HTTP traffic; the reference names no USB identity for that mode (the application enumerates as a CDC-ECM network adapter). | Observed (run of STEP-M4A-250, both legs): a plain reboot — status within 0.6 s, uptime 0, clock unset (D-31); there is no USB side. | recorded: `tests/attended/restart-modes.test.ts` — the USB-mode check records the acknowledgement, the silence on the network and the host's USB view, never asserting a USB identity; on the simulator the disposable USB-mode test expects the module back with a new boot (D-31). On the unit (2026-12-07, STEP-M4B-010) the test host crashed during the re-enumeration and only the host's USB log recorded the unit, as `04d8:ec95` CDC-ACM; the acknowledgement, the restart about 2 s after the 200 and the end of HTTP traffic (OAS 3124) were not recorded. Carried by the user decision of 2026-12-09 (an open point, not a priority: "For now lets leave D-34 (USB mode) as open point. It is not a priority right now."; carried like D-05: "Carry it, like D-05") to a host that survives the re-enumeration, e.g. bare metal (ARCHITECTURE.md §11 risk 21); 1.0.0 is not blocked. | open |

## Runs

### Physical unit, STEP-M4B-010 — 2026-12-05 to 2026-12-08

The user's physical PPA: `hwv` `PPA rev 2.2`, `blv` `Encedo Secure
Bootloader v2.0.2`, `fwv` `Encedo nGINE FW v1.3.1-DIAG-DEBUG` — an R&D build
with DIAG and DEBUG (OAS 34-35), not a release image; every row settled here
was settled on that build. Reached over USB at `https://my.ence.do`
(192.168.7.1) from a test host that is a virtual machine with the unit
passed through over USB; provisioned by the user before the step, with no
wipe, no provisioning and no policy change during it (user decision
2026-12-05, recorded in STEP-M4B-010); policy
`["pubkey_in_search","pubkey_in_list"]`, `trusted_ts` on (configuration
`trustedTime` true) and `trusted_backend` on. The integration suite from a
clean environment (only `EHEM_TEST_*` set), 2026-12-05: 26 files, 169 of 170
tests passed, the one failure `storage:disk2` (D-32); the protected records
and every configuration member but `nonce` and `updatedAt` were the same
before and after; `updatedAt` moved because `tests/integration/system.test.ts`
writes the configuration (`user`, `allowKeysearch`) and restores it.
Attended on 2026-12-05:
`tests/attended/mobile-approval.test.ts`,
`tests/attended/mobile-approval-m4.test.ts`,
`tests/attended/power-cycle.test.ts`; on 2026-12-07:
`tests/attended/restart-modes.test.ts` (shutdown; USB mode see D-34),
`tests/attended/passphrase-storage.test.ts`,
`tests/attended/browser-cors-m4.test.ts` and
`tests/attended/short-gaps-m4.test.ts`, whose gap-http check ran again on
2026-12-08; on 2026-12-08, under the user's go for these runs:
`tests/integration/scopes.test.ts` alone (STEP-M4B-050), 5 of 5 passed,
and the four items of
`tests/attended/open-items-m4.test.ts`, one per run (user decision
2026-12-08). Before and after group 2 (2026-12-07, the passphrase, storage
and reclaim checks of `tests/attended/passphrase-storage.test.ts`) the three
protected records (`TLS PrivateKey`, `TLS Certificate`, the paired phone's
record), the policy, the origin list, the storage modes and the
configuration were the same; only `nonce`, `spk` (per boot), `updatedAt`
(the passphrase writes), the uptime, the temperature and the clock moved.
The final read-only snapshot of 2026-12-08, against the one at the start of
the step (2026-12-05) and the one before group 2: the configuration (policy,
origin list, every other member), the key list (the same three records) and the storage
modes were the same; only `nonce`, `spk` (per boot), `updatedAt`
(2026-12-07T14:26:35Z, during the passphrase check), the uptime, the
temperature and the clock moved, and no `EHEMTEST` key was left. A
read-only snapshot after the 2026-12-08 afternoon runs, against that final
one: the configuration (`trustedTime` true, policy, origin list, every
other member), the key list (3 keys) and the storage modes were the same;
only `updatedAt` (the two `trusted_ts` writes), `nonce`, the temperature,
the clock and the uptime moved. Rows settled: D-01, D-02, D-04, D-06, D-07,
D-10, D-13, D-14, D-16 to D-21, D-23, D-24, D-30 and the new rows D-32 and
D-33. Rows carried: D-03, D-11, D-15, D-22, D-25 to D-28 and D-31 (below),
D-05 (user decision 2026-12-08); settled with a part carried by the user
decision of 2026-12-07: D-02 and D-32. D-34 with the `usbmode` part of D-31
is left an open point by the user decision of 2026-12-09 and carried,
1.0.0 not blocked (the user's answer of 2026-12-09, "Carry it, like
D-05"); every other open row has a carrying user decision. With no row,
what the app offers for a `keymgmt:search` push
(quirk 20) is closed as resolved by the user decision of 2026-12-09 (below).
The physical validation before 1.0.0 is this run of `1.0.0-rc.1` together
with the virtual-HEM runs of `1.0.0-rc.2` (local run 20261208T160622Z and
the CI live run 48293999624 of its tag, hem-playground f475f49, both legs
green), user decision 2026-12-09. Seen per row (settled or open)
and for checks with no row:

- Phone (D-33), 2026-12-05, the Encedo app on the already paired Android
  phone (no new pairing): `tests/attended/mobile-approval.test.ts` 5/5
  (approved, rejected, ignored, mobile login mode with one push per key).
  `tests/attended/mobile-approval-m4.test.ts`: push 6, one approval for
  {`keymgmt:list`, `keymgmt:use:<kid>`}, timed out after 180 s on its first
  run; the user then updated the app ("I updated the phone app. Try again
  the 6th test", 2026-12-05), and on the rerun one approval was issued for
  both values and served `keys.list` and an HMAC. Push 7, a request that
  carries `ctx`: the reply refused with 401 at 20:40Z, before the update,
  and at 20:47Z, after it. The app versions were not recorded.
- Clock (D-02): with `trusted_ts` on, the clock was unset after an API
  reboot, a power cycle, the shutdown's power cycle and the reclaim's
  restart, and logins were refused with 403 until a check-in (OAS 643-644,
  687); each time the client's automatic check-in set it with one check-in.
  Drift: host − device was 1 s (rounded to the whole second, so between
  about −0.6 s and +1.5 s) at 2026-12-07T16:14:21Z and between 4.35 s and
  4.43 s at 2026-12-08T12:51:58Z, about 74 257 s later, with no restart
  between them (uptime 6122 → 80 378 s) and the host clock
  NTP-synchronised: the device clock runs slow by about 38 to 68 ppm (about
  3.3 to 5.9 s a day; central estimate about 46 ppm, 4 s a day). A third
  point, 2026-12-08T14:46:36Z, from the moment the whole-second `time`
  ticked over: host − device between 4.65 s and 4.79 s, so +0.22 to +0.43 s
  over the about 6 878 s since the second point, 32 to 63 ppm by the tick
  method alone; with the long baseline, about 38 to 63 ppm (central estimate
  about 46 to 48 ppm, 4 s a day).
  `tests/attended/open-items-m4.test.ts` (item-tts), 2026-12-08: `trusted_ts`
  written false → `updated` true, no `reboot_required`, read back false;
  the status then had `trustedTime` false and `clockSet` true; one fresh
  login (852 ms) set the RTC to its `iat` — host − device −0.37 to −0.16 s
  after it (OAS 741-743); `trusted_ts` written back true (`updated` true),
  the status `clockSet` and `trustedTime` true, and a new login worked; the
  run so reset the device clock to the host's. The `trusted_ts`-off
  challenge `exp` before the first RTC set (uptime + 60, OAS 9389) cannot be
  shown on this unit, which runs with `trusted_ts` on and its clock set, and
  is carried by the user decision of 2026-12-07; the row is settled with
  that carry.
- Check-in (D-05): `OK` with a `newuis`, no `newcrt` and no action; the
  actions and `newcrt` were not shown — only `api.encedo.com` can trigger
  them — and are carried by the user decision of 2026-12-08 to a later
  session or unit; 1.0.0 is not blocked.
- Passphrase (D-17), 2026-12-07: the user passphrase changed to a
  temporary one in 433 ms (OAS 2247-2255); the client dropped its cached
  `system:config` token and continued with the new credential; the new
  passphrase logged in and the old one was refused with 401; changed back in
  1167 ms, the original logged in and the key list was unchanged (3 keys).
  2026-12-08, `tests/attended/open-items-m4.test.ts` (item-stale): another
  client changed the passphrase to a temporary one; a session that had
  logged in before that tried a change and was refused with 400
  (`HemBadRequestError`), body `{"updated":false}` (OAS 2252-2255,
  2464-2466); the temporary passphrase still logged in; changed back, the
  original logged in.
- Scopes (D-32), 2026-12-08, `tests/integration/scopes.test.ts` alone
  (STEP-M4B-050): 5 of 5 passed on `v1.3.1-DIAG-DEBUG` — `storage:disk2`
  issued a token (never used), a nine-value array was refused with 400.
- Key-search approval push (no row), 2026-12-08,
  `tests/attended/open-items-m4.test.ts` (item-search): one `keymgmt:search`
  push at 14:46:55Z got no answer and ended with `HemApprovalTimeoutError`
  after 181 s. The push reached the app: its history lists it as
  `keymgmt:search` (user statement 2026-12-08). Nobody answered it within
  the 180 s, so whether the app lets it be approved or rejected was not
  observed. Quirk 20 (ARCHITECTURE.md §6) is closed as resolved on this
  observation by the user decision of 2026-12-09 ("close as resolved");
  approving or rejecting such a push was not exercised and nothing more is
  required.
- Load (no row; three HTTPS workers, OAS 46), 2026-12-08,
  `tests/attended/open-items-m4.test.ts` (item-load): one client, back-to-back `system.status()` and
  `keys.list()`, 392 calls in 30.0 s, no error, no new login, latency min
  67 / median 72 / p95 126 / max 134 ms; three clients at once, 404 calls
  in 30.1 s, no error, latency 146 / 213 / 309 / 367 ms; no restart (uptime
  87461 → 87525 s), `fls_state` 0. About 13 calls a second either way with
  the latency about tripled — consistent with the requests being served one
  after another; no stall.
- Storage lock and unlock (no row; OAS 7802-7987), 2026-12-07, the status
  `storage` entry and the USB host's view per step: at the start disk 0
  `rw` (host 29 GiB, writable) and disk 1 `-` (host no medium); lock disk 0
  → `-`, host no medium; unlock disk 0 `ro` → `ro`, host 29 GiB read-only;
  unlock disk 0 `rw` on the plain path → `rw`, while the Linux host kept the
  volume flagged read-only (why was not checked); unlock disk 1 `ro` →
  `ro`, host 86.8 GiB read-only; lock disk 1 → `-`, host no medium. It ended
  in the starting modes. The third, write-protected 2 GiB volume was there
  throughout (D-32).
- Reclaim (D-30), 2026-12-05: `used` 17856, `keys` 3, `deleted` 36,
  `deleted_size` 14912, `reclaimable` with `reclaimable_size` 14912,
  `invalid`, `duplicates` and `broken` 0, `reserved` `idle`; one key created
  and deleted moved `used` 17856 → 17952 → 17952 (it grows on the create,
  not on the delete, unlike the simulator) and `deleted_size` by 96.
  2026-12-07: report `used` 67200, `keys` 3, `deleted` 177, `deleted_size`
  and `reclaimable_size` 64256, `reclaimable`, `reserved` `idle`, the damage
  counters 0; after a test key was created `system.defragStart` answered
  `started: true`, `acknowledged: true` with the report (`keys` 4); the unit
  answered again 22 s after the request (uptime 14 s, clock unset, key
  storage not locked, key chain not broken, disks back to `rw` / `-`); the
  test key gave the same HMAC, the four keys kept id, label and type, and
  the report read `used` 3040, `deleted` 0, `deleted_size` 0, not
  `reclaimable`. The client logged in three times afterwards, once per scope
  it then used (`keymgmt:use`, `keymgmt:list`, `system:config`), and its
  clock recovery ran.
- Shutdown (D-04), 2026-12-07: acknowledged; no reply 10 s later (the probe
  timed out); the host lost `04d8:ec9c` CDC-ECM and saw nothing new; after
  an unplug and a plug-in uptime 8 s, the clock unset, and the first call
  needed one new login.
- USB mode (D-34, left open 2026-12-09), 2026-12-07: the USB-mode check of
  `tests/attended/restart-modes.test.ts` was started; the test host crashed
  during the unit's re-enumeration and the client's record was lost, so that
  its `system.rebootIntoUsbMode()` call reached the unit is inferred. Seen
  only in the host's USB log: at the host's next boot the unit enumerated as
  `04d8:ec95` "Encedo - CDCACM", a CDC-ACM serial device, instead of its
  normal `04d8:ec9c` "Encedo - CDCECM" with mass storage, and as the normal
  device again at the boot after that; a plain
  detach (the shutdown, an unplug) did not crash the host. Not repeated
  ("Skip USB mode. It caused system crash.", user decision 2026-12-07). The
  acknowledgement, the restart about 2 s after the 200 and the end of HTTP
  traffic (OAS 3124) stay open, to be tested on a host that survives the
  re-enumeration, e.g. bare metal (user decision 2026-12-07). User decision
  2026-12-09: "For now lets leave D-34 (USB mode) as open point. It is not
  a priority right now." The row stays open; recorded as a carry with 1.0.0
  not blocked (the user's answer of 2026-12-09, "Carry it, like D-05").
- Browser CORS (no row; OAS 170-202, 331), 2026-12-07, headless Chromium,
  no configuration write: the unit's own allow-list `*.ence.do *.encedo.com
  *.onchato.com encedo.github.io` already refuses a foreign origin, so it
  was not narrowed (the user accepted it in place of the narrowing write,
  user decision 2026-12-07). A preflight from `https://app.ence.do` → 204 with
  `Access-Control-Allow-Origin` echoed, `Access-Control-Allow-Methods: GET,
  POST, DELETE, OPTIONS`, `Access-Control-Allow-Headers: Content-Type,
  Authorization, X-Request-ID, Content-Disposition` (the PPA's addition),
  `Access-Control-Max-Age: 86400`, `Vary: Origin`,
  `Access-Control-Allow-Private-Network: true`,
  `Private-Network-Access-Name: encedo-ppa` and the `X-Request-ID` echoed;
  from `https://app.example` → 412 with only the `X-Request-ID` echoed (no
  `Access-Control-Allow-Origin`) — as the reference. A page at `app.ence.do` read
  the status and logged in and listed the keys with a caller-supplied
  `X-Request-ID`; a page at `app.example` got `HemUnreachableError`
  ("Failed to fetch") for both, as the README says.
- Short gaps (no row), 2026-12-07, `tests/attended/short-gaps-m4.test.ts`:
  two clients signed with one ML-DSA-65 key at the same time, twice (pure
  and pure, 634 / 277 ms; pure and HashML-DSA-SHA256 over a SHA-256 digest,
  664 / 533 ms); every signature succeeded, no device-wide lock error
  (`HemDeviceStateError`) was met and all four verified (REQ-OPS-013,
  REQ-OPS-014). TOTP from the device clock without `time`, with the clock
  set (host − device 1 s): step 59888668, the step of the status time and of
  the host, the same code as with `time` = step × 30, and a verify without
  `time` verified (REQ-OPS-019, REQ-OPS-020). Three on-demand self-tests 3 s
  apart took 1366, 1363 and 1361 ms, `fls_state` 0 throughout, no restart
  (uptime grew), storage unchanged (REQ-SYS-027). The HTTP-layer probes are
  D-13: their first run on 2026-12-07 failed only because the go for the
  oversized header block did not come within 10 minutes (none was sent); on
  2026-12-08 the first run gave the same findings but failed the test's own
  check after the 12 KB block (two uptime reads in the same whole second,
  no restart), the test then paused 1 s before that read (commit 4a8630f),
  and the second run passed.
- Carried, not run on the unit: the user decision of 2026-12-05 (no wipe,
  no provisioning, no policy change; the phone check limited to approvals)
  chose the checks of the step and carried every check not chosen. Carried
  so to a unit that may be wiped: D-03, D-11, D-15, D-25, D-26 and D-28
  (factory wipe, initialisation, TLS import, provisioning-certificate write,
  HTTPS bootstrap). D-22 (a new pairing, REQ-AUTH-024) and D-27 (TLS
  recovery, REQ-SYS-032) the same, confirmed by the user decision of
  2026-12-07 to a future unit that may be wiped; 1.0.0 is not blocked by
  them. D-31 is carried the same way (the upgrade family was not chosen; no
  signed firmware image or dashboard archive was used); `usbmode` is D-34,
  left an open point by the user decision of 2026-12-09 (not a priority).
- Attestation (D-12, D-29, simulator only): on the unit `crt` is issued by
  `Encedo Custody CA` (its validity ended 2024-10-07) and `genuine` verifies
  with it; the token has `assurance` `hard`, `fw_cid` and `bl_cid`.
- USB host view in normal mode, 2026-12-07: `04d8:ec9c` CDC-ECM and a
  mass-storage device with three volumes — disk 0 (29 GiB, read-write),
  disk 1 (no medium while locked) and a write-protected 2 GiB one (D-32).

### Run of STEP-M4A-260 — 2026-11-30

`npm run live:local -- --policy both` (run `20261129T231410Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 26 files, 170
tests, disposable 12 files, 42 tests passed and 2 skipped (D-25, D-27); leak
check clean. The transport against OAS 46, 111, 331; row D-13 updated:

- Request ID (both legs): `system.status`, `keys.list` and
  `system.version` sent with `X-Request-ID` (13, 11 and 64 characters)
  each got the same value back in the reply's `X-Request-ID`, as OAS 331
  says; the login of `keys.list` (challenge and proof) and a status read
  without an ID sent none and got none back. An invalid ID (with a space)
  was refused before any request.
- TLS (both legs): TLSv1.3, suite `TLS_AES_128_GCM_SHA256`, no ALPN
  protocol — the proxy's choice, not one of the device's two suites
  (D-13); the device's own TLS is an M4B record.

### Run of STEP-M4A-250 — 2026-11-30

`npm run live:local -- --policy both` (run `20261129T220653Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 25 files, 167
tests, disposable 12 files, 42 tests passed and 2 skipped (D-25, D-27); leak
check clean. The upgrade family against OAS 3082-3668; new row D-31:

- Firmware (both legs): `check_fw` with nothing uploaded → 404
  (`HemUnsupportedError` naming both readings); `install_fw` → 409 before
  any upload and after a failed check; a 4 096-byte image with an erased
  first byte → `verified: false` on two checks in a row; the largest image
  (3 145 727 bytes) uploaded in about 20 ms and checked `verified: true`;
  the install `acknowledged: true`, then a new boot with `fw_upgrade` true and
  the clock unset; the same client logged in with one proof through one
  check-in; `install_fw` again → 409.
- Dashboard (both legs): `check_ui` with nothing uploaded answered 201 on
  every poll (bounded at 3 s, `HemTimeoutError`; D-31); `install_ui` → 406
  before any upload; a 3 168-byte tar with a manifest and a trailer of no
  pinned publisher uploaded, checked `verified: false`, activation → 406.
- USB mode (both legs): `acknowledged: true` (the call's own login one
  proof), a new boot within 0.6 s with `fw_upgrade` cleared, the same client
  logged in with one proof through one check-in.

### Run of STEP-M4A-240 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T205029Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 25 files, 167
tests, disposable 10 files, 39 tests passed and 2 skipped (D-25, D-27); leak
check clean. The key-storage reclaim against OAS 3946-4120; new row D-30:

- Report (integration, both legs): every field present, `invalid`,
  `duplicates` and `broken` 0, `reserved` `idle`; one EHEMTEST key created
  and deleted moved `keys` 2 → 3 → 2 and `deleted` 11 → 12.
- Reclaim (disposable, both legs): on the freshly re-initialised module 40
  create-and-delete rounds made the report `reclaimable` (`deleted_size`
  9440); `system.defragStart` answered 202 with that report
  (`started: true`, `acknowledged: true`), the module came back at once
  (uptime 0, clock unset), the same client logged in once through one
  check-in, an HMAC key created before gave the same MAC, and the next check
  showed `deleted` 0 and the same `keys`; a second start answered 200
  (`started: false`) without a new login.

### Run of STEP-M4A-230 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T194508Z`, repeated as
`20261129T202103Z` after the review fixes, same counts and findings), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 24 files, 166
tests, disposable 9 files, 38 tests passed and 2 skipped (D-25, D-27); leak
check clean. Attestation with a nonce against OAS 2891-2967 and the
attestation token against OAS 2690-2890, 10745-11131; new row D-29:

- Nonce attestation: 32- and 64-byte challenges as 43- and 86-character
  unpadded base64url segments; `genuine` 178 and 221 characters, four
  segments starting with the sent nonce, the SKID of the nonce-less token,
  SIG 64 bytes that verifies as raw `r || s` over SHA-256 of
  `<nonce>.<SKID>.<TS>` with the key of `crt`.
- Device-only token (after a key read: its `keymgmt:use:<kid>` token sent
  as is, one login proof; in the first run the seed was a key listing's
  `keymgmt:list` token, which could not tell the any-token rule apart): `alg` ES256, `typ` `encedo-attest+jwt`, header `kid` the
  SHA-1 of the `jwk` point; `iss` `https://attest.encedo.com`, `aud` and
  `nonce` echoed, `exp` − `iat` = 300; the ES256 signature verifies with the
  header key; `device.policy` the leg's policy (`[]`, then the three names);
  `auth` `v` 1, `mth` `pwd`, `tts` true; `assurance` `hard` (D-29).
- Key token: a P-256 ExDSA key with metadata and `pop_args` `{}` — the key
  block as created, a 33-byte compressed `primary`, a 64-byte signature
  proof that verifies over the canonical input (OAS 2762-2764), on a
  `keymgmt:use:<kid>` token; the same kid in upper case (scope and body as
  given) answers 200 with the key block naming the key in lower case; an
  unknown kid gives a token without a key block, and 400 with `pop_args`.
- ECDH proof (X25519 key, mode `ECDH`), KEM proof (ML-KEM-768, a ciphertext
  from `crypto.mlkemEncaps`) and HPKE proof (X25519 key, mode `HPKE`, an
  export-only context set up by the test): `pop.mac` and `pop.export`
  recomputed here match (OAS 2765-2774).

### Run of STEP-M4A-220 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T181412Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 23 files, 158 tests,
disposable 9 files, 38 tests passed and 2 skipped (D-25, D-27); leak check
clean. The configuration-write administration calls against OAS 2155-2556,
attestation against OAS 2561-2689 and the provisioning write against
OAS 2968-3081; new rows D-24 to D-28:

- `gen_csr`: a 357-byte DER CSR, no `genuine` (D-24).
- Attestation (initialised): `crt` only (the provisioned-PPA shape); `genuine`
  134 characters, SKID 20 bytes, TS decimal, SIG 64 bytes; the SKID is
  SHA-1 of the certificate's public point and the SIG verifies as raw
  `r || s` with the certificate's key; the certificate is the pair the
  harness generated (D-12). After a key listing the attestation reused its
  token (one login proof).
- Factory wipe: acknowledged in about 150 ms, not initialised with the clock
  unset within 0.2 s; no `https` member in the status read through the proxy,
  before or after the re-initialisation (D-15). Self-test, attestation and
  random bytes without a token; the EPA bootstrap refused by the library
  before any write (the status reports `storage`); the provisioning write
  406 (D-26); the PPA bootstrap twice 200 without a token (D-28); check-in
  `OK`, re-provisioning, both roles log in, a second provisioning 409.
- Initialised module: the provisioning write 409 (`HemDeviceStateError`);
  the certificate-only TLS import and the TLS recovery skipped (D-25, D-27).

### Run of STEP-M4A-210 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T170349Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 22 files, 155 tests,
disposable 7 files, 30 tests; leak check clean. The audit log against
OAS 7988-8336 and the storage routes against OAS 7802-7987; one difference
(D-23):

- `logger/key`: 32, 32 and 64 bytes; the proof verifies over
  `encedo-logger-key:v1:` ‖ nonce with `verifyLoggerKeyProof` and fails over
  the raw nonce; a second call has the same key and a new nonce.
- `logger/key/{nonce}`: random 32- and 64-byte challenges echoed exactly,
  the proofs valid with the challenge as the expected nonce, the key equal to
  the plain call's; another challenge reports not valid.
- `logger/list`: `offset` 0, `total` 1, `listed` 1 and `oldest`, `newest`,
  `current` present; the current id not listed; limit 1 → one id; offset =
  `total` → `offset` echoed, `listed` 0, an empty `id`.
- `logger/{file}` of the listed file: `text/plain`, a `# Encedo nGINE FW
  v1.3.1-sim` line, then a v2 header (type 0, subject `v2`, 96-byte data)
  whose per-file key the logger key certifies; all 4 lines verify with the
  per-file key, no `seq` gap; the lines end in LF (D-23). The current file →
  409 (`HemDeviceStateError`); `00000000` → 404 (`HemUnsupportedError`).
- Storage (disposable): lock of slots 0 and 1 → empty 200 each; unlock `ro`
  and `rw` of each slot on `/unlock/ro`, `/unlock/rw` and the plain
  `/unlock` → empty 200, and the status `storage` entry of the slot shows the
  mode (`ro` / `rw`), back to `-` after the lock. The USB host's view is not
  observable on the simulator.

### Run of STEP-M4A-200 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T160017Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 22 files, 152 tests,
disposable 6 files, 21 tests; leak check clean. The external authenticator
against OAS 1058-1538 through the simulated authenticator
(`tests/support/sim-authenticator.ts`), no phone and no broker; two
differences (D-21, D-22):

- `ext/init`: the pairing request (header `alg`, `typ`, `ecdh`; claims
  `jti`, `exp`, `aud`, `iss`) verifies with X25519(local key, EID), `aud` is
  the key sent, `exp` 24 h ahead. `ext/mac`: the MAC verifies with
  X25519(local key, EID) over the 32-byte nonce.
- A low-order key (u = 0): `ext/init` 400 as the reference; `ext/mac` 400
  where the reference says 500 (D-21).
- `ext/request` with no pairing: an `authreq` for `keymgmt:list`, for the
  set {`keymgmt:list`, `keymgmt:gen`}, and with a 64-byte `ctx` and a
  128-byte `note` of multi-byte UTF-8, both echoed; lifetime 3600 s; the
  `scope` object empty.
- Pairing through `auth.pair` with the simulated pairing relay: the record
  has the type `ECDH,CURVE25519` (parsed with no unknown token), the
  `EHEMTEST` label of the reply, the description `EXTAID` + the 32-byte pid
  and the app's public key; the device's confirmation code matched the
  reply. The same app key under a new pid → 409 and no second record.
- A mobile-mode client with a `ctx` logged in by one approval (role `app`,
  the sealed scope `keymgmt:list`, `ctx` and `note` in the `authreq`) and
  listed the keys; one approval of {`keymgmt:list`, `keymgmt:search`} served
  a list and a description search; a reply with another `ctx` and one with
  none → 401, after which the right reply was redeemed and served a call,
  and the same reply again → 401; a declining app → the library's rejected
  outcome with nothing redeemed.
- A pairing reply with a low-order `epk` claim → 400 with nothing stored,
  where the reference stores the app key first (D-22).
- Afterwards no `EHEMTEST` pairing record was left, and the file made no
  request through the global `fetch` (no broker, no check-in).
- The `authreq` of the set with a `ctx` and a `note` is the committed
  fixture `tests/fixtures/ext-auth/authreq-1.3.1-sim.ts` (leg `none`).

### Run of STEP-M4A-190 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T151350Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 21 files, 148 tests,
disposable 5 files, 14 tests; leak check clean. HPKE seal and open against
OAS 252-257, 7333-7589, 12541-12701; one difference (D-20):

- A stored key of mode `HPKE` of each single-key KEM seals with the default
  suite and opens to the message: `0010-0001-0001`, `0011-0002-0002`,
  `0012-0003-0002`, `0020-0001-0001`, `0021-0003-0002`, `0040-0001-0001`,
  `0041-0001-0002`, `0042-0003-0002`, `enc` 65 / 97 / 133 / 32 / 56 / 768 /
  1088 / 1568 B, ciphertext message + 16 — as the reference.
- X-Wing on an `HPKE`-mode MLKEM768 + CURVE25519 pair: `647a-0001-0002`, a
  1120-byte `enc`; seal and open on one login and one bearer whose `scope`
  claim is the two-value array.
- DHKEM-X25519 in the 3 KDF × 3 AEAD suites with a 2048-byte message, a
  128-byte info and a 256-byte aad together: sealed and opened.
- A seal to the raw public key of a device key (`keys.get`, 32 B) reused the
  `keymgmt:use:<kid>` token (any valid token, no further login) and opened
  with the key; a seal to the 33-byte compressed P-256 key gave a 65-byte
  `enc` and opened.
- Interop with the test-only RFC 9180 reference on Web Crypto (proven on
  RFC 9180 A.1): the device's seal to a local X25519 key (`0020-0001-0001`,
  info and aad) opens locally; a local seal (`0020-0003-0002`) to a device
  key opens on the device; a seal by `kid` to an imported CURVE25519 public
  key (no flag needed) opens locally, and open with that key → 400.
- Another aad, another info, another aead and one changed ciphertext byte →
  406; a CURVE25519 key pair of mode `ECDH` → 403 for seal and open; an
  unknown key → 404 for both.
- An ED25519 key pair → 403 where the reference says 400 (D-20).

### Baseline run of STEP-M4A-060 — 2026-11-29

`npm run live:local -- --policy both` on the development host: hem-playground
`f475f49f0d85c915977a7e0544720f994b75ea17` (`Encedo nGINE FW v1.3.1-sim`),
cloned from a local mirror of https://github.com/encedo/hem-playground with its
`manager` and `manager/sdk` submodules (`171dde8`, `612d14c`), a fresh module
per leg at `https://test.localhost:18443`, trust = the module's Caddy root
only. Per leg: init helper (check-in through `api.encedo.com`, provisioning,
format wait, policy read back), integration suite, disposable suite (classic
wipe and re-initialisation, master role, API reboot with clock recovery,
shutdown last), leak check, tear-down. The results are in the STEP-M4A-060
evidence; the rows above marked "observed" were seen in this run.

### Run of STEP-M4A-080 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T064916Z`, repeated
after the review as run `20261129T071600Z` with the raw status fields of
every state logged), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17`: both legs passed —
integration 17 files, 71 tests passed (10 todo of later steps), disposable 4
files, 11 tests. The system replies against OAS 10008-10420:

- **Status, fresh module** (init helper, before any check-in): the fields
  `cc_mode`, `ctx`, `fls_state`, `inited` (false), `storage`, `temp`, `tts`,
  `uptime` — no `ts` / `time` (clock not set), no `hostname`, `format`,
  `https`, `logger`, `defrag`, `keystore`; nothing beyond the schema.
  `health()` reachable, initialised false, clock not set, healthy false.
  After the check-in (`OK`) the same fields plus `ts` and `time`: the clock
  is set.
- **Status, initialised module** over HTTPS by host name: the fields
  `cc_mode`, `ctx`, `fls_state`, `format` (`done`), `storage`
  (`["8388607:-","22727677:-"]`), `temp`, `time`, `ts`, `uptime` — no
  `hostname` (the `Host` header starts with it, OAS 1565-1568), no
  `inited`, `https`, `tts`, `logger`, `defrag`, `keystore`; nothing beyond
  the schema.
- **Status, not initialised** (after the classic wipe): the same fields as
  the fresh module (`cc_mode` 0, `inited: false`, `tts: false`, no `ts` /
  `time`, no `format`), nothing beyond the schema; `health()` reachable,
  initialised false, healthy false; after the check-in `ts` and `time` too.
- **Version:** `fwv` `Encedo nGINE FW v1.3.1-sim` (the compatibility check
  parses 1.3.1), the bootloader group and `uis`, no release CIDs (D-06);
  `fwk` equals `blk`, not the check-in `aud` (D-16).
- **Configuration:** the 1.3.1 required list with `policy` equal to the leg's
  (`[]` / all three names) and no `devid`; `instanceid`, `genuine_id` and the
  storage fields present. A write of `user` and `allow_keysearch` answered
  `updated: true` and read back; the same value again `updated: false`
  (OAS 2257-2263); both restored.
- **Self-test:** the 1.3.1 fields (D-07); two overlapping runs from two
  clients gave one result and one 409 `HemDeviceStateError`, as
  OAS 1728-1734 says.

### Run of STEP-M4A-090 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T075521Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17`: both legs passed — integration
17 files, 71 tests passed (10 todo of later steps), disposable 5 files, 14
tests. The user passphrase change (`tests/disposable/25-passphrase-change.test.ts`,
OAS 2247-2255, 10605-10639):

- A user session changed the passphrase with the 64-byte-key proof (about
  230 ms after the PBKDF2 derivation), its cache was empty afterwards, it
  logged in with the new key; a new client with the new passphrase logged
  in, the old passphrase was refused with 401; the change back was accepted.
- A session whose current key was no longer the device's (another client had
  changed it) got 400 `HemBadRequestError` with no body (D-17); the key the
  other client set still logged in.
- A master session set a new user passphrase with the 32-byte recovery proof
  and kept its token; the user logged in with the new passphrase and not with
  the old one; the master changed it back.

### Run of STEP-M4A-100 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T084519Z`, repeated
after the review as run `20261129T090529Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 17 files, 83 tests
passed (8 todo of later steps), disposable 5 files, 14 tests; leak check
clean. Key management against OAS 4122-5131, 11264-11420:

- **Vocabulary:** the 24 types were created and listed with the flags of
  OAS 4742-4761; a `SECP256R1` create without a mode is
  `ATT,PKEY,SECP256R1` (no usage flag, OAS 4742-4745); `ECDH_RAW` is
  `ATT,PKEY,ECDH,ECDH_RAW,SECP256R1` and returns its raw 32-byte secret on
  both legs; `CURVE25519` with `HPKE` is `ATT,PKEY,HPKE,CURVE25519`; `SHA1`
  is `ATT,SHA1`. Every type string of the listing parsed with no unknown
  token; the fresh module holds no pairing record (that parse is for
  STEP-M4A-200).
- **Records:** `get` returns `created`, `descr`, `label`, `type`
  (equal to the listing) and `updated`, plus `pubkey` for an asymmetric key
  (32 bytes for `ED25519`); the TLS key (`ATT,PKEY,GENERIC_DER`,
  `TLS PrivateKey`) gives a 33-byte point, the certificate
  (`CERT,GENERIC_DER`) its 614-byte DER. A 64-character label and a 128-byte
  description round-trip; the description is found by prefix, suffix and
  substring search and by `findByDescription`; `xEXTAID` is stored
  unchanged.
- **Listing and search:** 17 records come in pages of 15 and 2; the list
  reply carries `invalid` 0. A search with no match is a 200 empty page whose
  `total` is the record count (16); its reply has `deleted`, `list`,
  `listed`, `offset` and `total` but no `invalid` (D-18).
- **Statuses:** a `get` of an unknown key id, a second `delete` and a `get`
  after the delete are 404 `HemNotFoundError`; a duplicate import is 409
  `HemDeviceStateError`; an X25519 key of 32 zero bytes is 400
  `HemBadRequestError`; an `ED25519` import with `ECDH` is
  `ECDH,ExDSA,ED25519`; an ML-KEM-768 public key from `node:crypto` imports
  as `PQC,MLKEM768`.

### Run of STEP-M4A-110 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T092347Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 17 files, 85 tests
passed (6 todo of later steps), disposable 5 files, 14 tests; leak check
clean. Key update against OAS 478-483, 4883-5007, 11509-11538:

- A label-only update kept the 17-byte description and `created` (read
  back through `get`); a description-only update kept the new label and
  stored the 19-byte description; an update with an empty description
  (sent as `descr: ""`) removed it — `get` and the listing carry no
  `descr`.
- The updated key kept its place in the listing (third of four) instead of
  moving to the end (D-19).
- An unknown key id is 404 `HemNotFoundError` for a rename and for a
  removal.

### Run of STEP-M4A-120 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T100117Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 18 files, 91 tests
passed (5 todo of later steps), disposable 5 files, 14 tests; leak check
clean. Key derive against OAS 5132-5290, 11576-11640; no difference from the
reference:

- HKDF-SHA512 with info `encedo-derive:v1:<target>` reproduced byte for
  byte off the device: a `SHA2-256` key from a `CURVE25519` parent and a
  local X25519 peer, without and with a 16-byte salt (device HMAC = local
  HMAC-SHA256, key id = SHA-1 of the key); a `SHA2-256` child of that HMAC
  parent with no peer; `SHA1`, `CURVE25519` and `SECP256R1` targets by key
  id and public key (`SECP256R1`: the scalar reduction of FIPS 186-5
  A.2.1).
- Derived keys carry no `ATT`: `SHA2-256`, `AES256`, `SHA1`,
  `PKEY,ECDH,CURVE25519`, `PKEY,ECDH,SECP256R1` (the library's `mode: ECDH`
  default); a `SECP256R1` target from a P-256 parent completes an ECDH.
- Deriving the same key again is 409 `HemDeviceStateError`; an `HPKE`-only
  parent and a `CURVE25519` parent without a peer are 406
  `HemOperationFailedError`; an unknown and an `MLKEM768` target sent past
  the library's validation are 400 and create nothing.

### Run of STEP-M4A-130 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T103553Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 19 files, 97 tests
passed (5 todo of later steps), disposable 5 files, 14 tests; leak check
clean. The key-management extras against OAS 4331-4545, 4823-4838,
5225-5239; no difference from the reference:

- Listing with public keys (`/list/{offset}/{limit}/pubkey`, OAS 4331-4351).
  Policy `[]`: accepted, no entry carries `pubkey`. Policy with
  `pubkey_in_list`: `ED25519` 32 B, `SECP256R1` 33 B, an imported X25519
  key 32 B and four `MLKEM768` keys 1184 B, each equal to `get`'s; `AES256`
  and the `GENERIC_DER` records none; a page from the first ML-KEM key
  ends after 3 public keys (`listed` 3 of 4 remaining), and the walk
  returns every record once.
- Search filters (OAS 4427-4433), both legs: `type` returns only that type;
  `mode: ECDH` also returns the `ECDH_RAW` X25519 key; `mode: ECDH_RAW`
  returns only that key, not the `ECDH`-only one; `ExDSA` the `ED25519` and
  the `ECDH,ExDSA` P-256 key; `type: ED448` an empty page.
- Search `return_pubkey` (OAS 4455-4460): with `pubkey_in_search` the
  `ED25519` match carries the public key `get` returns; with policy `[]`
  none; an `AES256` match never.
- Create and derive replies (OAS 4823-4838, 5225-5239), both legs: create
  with `return_pubkey` returns the record (`ATT,PKEY,ECDH,ExDSA,SECP256R1`,
  label, description, times equal to the list entry) with the 33-byte
  public key `get` returns; without it no `pubkey`. A derived `AES256` key
  returns the record `AES256` without a public key, a derived `CURVE25519`
  key `PKEY,ECDH,CURVE25519` with the 32-byte public key `get` returns.

### Run of STEP-M4A-140 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T110808Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 19 files, 103 tests
passed (4 todo of later steps), disposable 5 files, 14 tests; leak check
clean. ExDSA sign and verify against OAS 436, 5735-5987, 11888-12021, HMAC
hash against OAS 5295-5435; no difference from the reference:

- ECDSA signatures are raw `r || s` (OAS 436, 11943-11953): P-256 64 B,
  P-384 96 B, P-521 132 B with `SHA*WithECDSA` and with the prehashed
  `ECDSA` over a locally made digest, each verified by Web Crypto against
  the key's compressed point without conversion and by the device;
  secp256k1 64 B; Ed25519 64 B (Web Crypto true); Ed448 and `Ed448ph`
  114 B; `Ed25519ctx` with a context 64 B, verified true with that context
  and false with another.
- `det: true` (OAS 11936-11941): two signatures of one message byte-equal,
  also with the prehashed `ECDSA` over a 32-byte digest (and equal to the
  hashed one); two without `det` differ.
- Statuses (OAS 5816-5823, 5943-5951): a `SECP256R1` key of mode `ECDH`
  (no `ExDSA`) signs with 400; a DER form of a P-256 signature (71 / 72 B)
  is 400 on verify; an imported `SECP256R1` public key of mode `ExDSA`
  verifies a Web Crypto signature (true, false over another message) and
  cannot sign (400).
- HMAC hash with a `SHA2-256` key: 32 B, equal for the same message, other
  for another (`tests/integration/crypto.test.ts`); the hmac/verify row
  D-10 is unchanged (404 for an asymmetric key in stored-key mode).
- Not exercised: the simulator's verify does not refuse `Ed25519ctx`
  without a context (seen in the simulator source, not run; OAS
  5950-5951 says 400) — the library refuses it before sending.

### Run of STEP-M4A-150 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T115101Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 19 files, 112 tests
passed (no todo left), disposable 5 files, 14 tests; leak check clean.
Encrypt, decrypt, wrap and unwrap against OAS 5988-6574, 11662-11722,
12023-12248; no difference from the reference:

- Ciphers with a stored `AES256` key (OAS 5993-5999): CBC 47 → 48 B with a
  16 B IV and no tag; GCM 47 → 47 B with a 12 B IV and a 16 B tag;
  ChaCha20-Poly1305 47 → 47 B with a 12 B nonce and a 16 B tag; all three
  decrypt back; two GCM encryptions differ. An altered tag or other AAD is
  406 for GCM and ChaCha20-Poly1305. `AES128-GCM` on the `AES256` key,
  `AES256-CBC` and ChaCha20-Poly1305 on an `AES128` key are 400
  (OAS 6000-6004).
- Wrap and unwrap (OAS 497-499, 12151-12248): 32 → 40 B and back; one
  flipped bit 406; an `AES128` key without `alg` 400, with `alg: 'AES128'`
  16 → 24 B and back; 2048 → 2056 B and back; an unknown KID 404.
- Agreed-key mode with a device X25519 key and a local peer
  (OAS 6008-6009, 6313-6314): `AES256-GCM` made with `hkdf_ctx` and
  `hkdf_salt` decrypts locally under HKDF-SHA512 with
  `encedo-encrypt:v1:aes256-gcm:`, and on the device; another salt, another
  context or none at all is 406. ChaCha20-Poly1305 round-trips on the
  device. `AES256` wrap output unwraps locally with Web Crypto AES-KW under
  the KEK derived with `encedo-wrap:v1:aes256:`, and on the device; another
  context is 406. The HMAC in this mode equals the local HMAC-SHA256 with
  the raw secret, on both legs (the policy does not matter here).

### Run of STEP-M4A-160 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T123819Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 19 files, 114 tests,
disposable 5 files, 14 tests; leak check clean. Repeated after the review
fix (run `20261129T130345Z`, same pin): both legs passed with the same
counts. ECDH against OAS 474-477, 6575-6737, 12250-12362; no difference
from the reference:

- Raw ECDH (no `alg`) with an X25519 key of mode `ECDH`: leg `none` 403,
  also with a stored peer and for a P-384 key of mode `ECDH`; leg `all` the
  secret, equal to the local Web Crypto one (32 B; P-384 48 B). A key of mode
  `ECDH_RAW` returns the raw secret on both legs: X25519 32 B (by `pubkey`
  and by stored peer), P-384 48 B and P-521 66 B, each equal to the local
  secret — the full length, no 32-byte truncation. The device reports the
  `SECP*` public keys compressed (49 and 67 B) and takes compressed peers.
- `alg: 'SHA2-384'` on the mode-`ECDH` X25519 key gives the 48-byte SHA-384
  of the local secret on both legs.
- `hkdf_args` on the mode-`ECDH` X25519 key, both legs, no 403:
  `HKDF-SHA2-256` with three items (salt + info, `hkdf_len` 16, none) gives
  32 / 16 / 32 B equal to Web Crypto HKDF over the local secret; one
  `HKDF-SHA2-512` item of 128 B through a stored peer equals the local one.

### Run of STEP-M4A-170 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T133248Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 20 files, 122 tests,
disposable 5 files, 14 tests; leak check clean. Random, KDF and HMAC OTP
against OAS 250-257, 5572-5733, 6739-7005, 11808-11886, 12364-12428; no
difference from the reference:

- `crypto/random`: 32 B without a length, 1 and 8192 B with one, two
  8192-byte draws differ; on an initialised module the cached
  `keymgmt:use:<kid>` token of a preceding HMAC is accepted (no login); on
  the wiped, not initialised module the call succeeds without a token, also
  from a client holding a passphrase (no login attempted).
- `crypto/kdf` on a SHA2-256 key derived from a local X25519 agreement:
  HKDF (16, 42, 128, 32 B; with and without salt and info) and SP 800-108
  (16, 32, 64, 128 B, and 48 B without info) byte-exact against the local
  RFC 5869 / SP 800-108r1 values. On a created SHA2-256 key the 32-byte
  SP 800-108 output equals the device HMAC of `[1]32 || info || [256]32`;
  HKDF is stable per salt and changes with it; a SHA3-256 key → 400.
- `crypto/hmac/otp` on a SHA1 key derived the same way: HOTP counters 0, 1,
  2, 1000 (6 / 8 digits) and TOTP times 59, 1111111109, 1234567890
  (periods 30 / 60) byte-exact against RFC 4226 / 6238 computed locally,
  steps included; the TOTP codes verify at their step. On a created SHA1
  key: HOTP steps equal the counters, TOTP T and T + 30 one step apart, the
  6-digit code is the tail of the 8-digit one, an HMAC SHA2-256 key → 400;
  verify: c true / c, the same code again true (no replay state, as
  OAS 5578-5583 says), c + 1 at c false with window 0 and true / c + 1 with
  window 1, a wrong code false.

### Run of STEP-M4A-180 — 2026-11-29

`npm run live:local -- --policy both` (run `20261129T142602Z`), the same pin
`f475f49f0d85c915977a7e0544720f994b75ea17` (`manager` `171dde8`,
`manager/sdk` `612d14c`): both legs passed — integration 20 files, 129 tests,
disposable 5 files, 14 tests; leak check clean. ML-KEM, ML-DSA and X-Wing
against OAS 7006-7795, 12430-12777; no difference from the reference:

- ML-KEM-512 / -768 / -1024: 768 / 1088 / 1568-byte ciphertexts, 32-byte
  secrets, decapsulation recovers the secret and its `alg` names the key's
  set (the 1.2.2 `alg` defect is absent); a tampered ciphertext gives 200
  with another secret; a 768-byte ciphertext on an MLKEM768 key → 400;
  encapsulation to an MLDSA44 key → 400, to an unknown KID → 404.
- ML-DSA-65 in the five modes: each signature 3309 B and verifying in its
  mode (digests and mu computed locally with `node:crypto`); the `ML-DSA-mu`
  signature also verifies as a pure signature of the message, the
  HashML-DSA-SHA256 one does not; a signature with a context verifies only
  with the same context. ML-DSA-44 / -65 / -87: good true; bad, wrong
  message and another set's size 200 `verified: false`; unknown KID 404.
- X-Wing on an MLKEM768 key and a CURVE25519 key of mode `ECDH`: one login,
  one bearer whose `scope` claim is the two-value array, `alg` `X-Wing`,
  32 B / 1120 B, decapsulation the same secret; `keys.get` of both keys on
  that token (1184 + 32 = 1216 B). One changed byte of `ct_M` → 200 with
  another secret; `ct_X` of 32 zero bytes → 406; an ED25519 `ext_kid` →
  400; an `HPKE`-mode MLKEM768 key encapsulates (1120 B) but decapsulation
  → 400. The ML-DSA lock (409 / 404) is not reproducible on the virtual HEM
  (it has none); that is an M4B item.
