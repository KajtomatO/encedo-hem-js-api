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
- Findings only: no credentials, tokens, key ids or wire logs. The raw run
  logs stay in the git-ignored `tmp/playground/logs/`.

**Simulator** is hem-playground at the pinned commit
`f475f49f0d85c915977a7e0544720f994b75ea17` (`scripts/hem-playground.pin`),
which reports `Encedo nGINE FW v1.3.1-sim` and `hwv` `PPA rev 2.2`, run by
`scripts/playground.sh` (Compose project `hem-js`, Caddy on loopback port
18443). "Observed" means seen in the baseline run of STEP-M4A-060 on
2026-11-29 (section *Runs*); "expected" means taken from the playground's
documentation and not yet exercised by a test, with the step that will.

## Differences

| ID | Operation | OAS | Reference says | Virtual HEM (f475f49) | Effect on the tests | State |
|---|---|---|---|---|---|---|
| D-01 | TLS on the HTTPS port; TLS import, the provisioning certificate, TLS recovery | 46, 452-463 | The device terminates TLS 1.3 itself (two suites) with the certificate of its keystore record `DNS:<hostname>`; a TLS import, the check-in `newcrt` and the TLS recovery replace that certificate. | Observed: Caddy 2.10 terminates TLS with its local CA (a new root with every fresh volume; leaf issuer `Caddy Local Authority - ECC Intermediate`, 12 h); the module is chosen by the TLS server name. The init creates `TLS PrivateKey` / `TLS Certificate` records that are not the served certificate. Expected (hem-playground README): a TLS import is refused and the provisioning-certificate write answers 406, so TLS import, provisioning certificate and recovery cannot be shown. | adapted: `tests/integration/reach.test.ts` — trust is `EHEM_TEST_CACERT` (the exported Caddy root) as the only anchor; the recorded certificate is Caddy's. The TLS import and recovery live tests (STEP-M4A-220) skip on the simulator. | open |
| D-02 | The device clock (RTC) and the uptime clock | 741-749, 9387-9390 | Before the first RTC set the device time is the uptime, the challenge `exp` is uptime + 60; with `trusted_ts` off every login `iat` sets the RTC; the clock drifts. | Observed: a fresh module and a module after an API reboot report `clockSet` false until a check-in. Expected (C SDK log of the same commit, https://github.com/KajtomatO/encedo-hem-c-api): the simulator keeps the host's clock and only hides it until the RTC flag is set; the challenge `exp` is host time + 60; a login `iat` sets the flag the first time only; no drift. | none — the uptime-clock and drift rules are unit-tested (REQ-AUTH-009); `tests/attended/broker-drift.test.ts` stays attended. | open |
| D-03 | `GET /api/auth/token` (login challenge) on a module that is not initialised | 643-646 | Check order: 403 when `trusted_ts` is on and the RTC is not set, then 409 not initialised, then 409 busy. | Observed: after a classic wipe, before the check-in, the challenge answers 409. Expected (C SDK log): the simulator checks "not initialised / busy" (409) before its `trusted_ts` 403. Whether the wiped module has `trusted_ts` on is not reported. | adapted: `tests/disposable/10-wipe-reinit.test.ts` — the login before the check-in accepts 403 or 409 and records which. | open |
| D-04 | Reboot, shutdown and power | 544-547, 3858-3865, 3908-3915 | An API reboot restarts the device (seconds unreachable); after a shutdown the device needs a power cycle and gives no reply. | Observed: an API reboot is an instant new boot (status answers again within 1 s with uptime 0 and the clock unset); after a shutdown the module's connection is dropped and the proxy answers **502**. A container restart is not a power cycle (the boot state lives in Redis); a shut-down module stays down until it is reset (`scripts/playground.sh reset`) or the stack is torn down. | adapted: `tests/disposable/90-shutdown.test.ts` — after the shutdown the simulator's 502 is accepted beside "no reply"; it runs last. `tests/disposable/30-reboot.test.ts` asserts nothing about the unreachable window. Power-cycle tests stay attended. | open |
| D-05 | `POST /api/system/checkin` cloud actions and `newcrt` | 540-543, 1914-1933 | With `trusted_backend` the backend's reply may carry an action (lock, wipe, reboot, brick, upgrade) that the device runs, and a `newcrt` that replaces the TLS certificate. | Observed: the check-in through `api.encedo.com` answers `OK` (once with a `newuis`). Expected (hem-playground README): actions are reported but never run; `newcrt` is reported as `ERROR`. | none — actions and `newcrt` are unit-tested only (STEP-M4A-080). | open |
| D-06 | `GET /api/system/version` release CIDs | 1644-1647 | `fwc` / `blc` are present when the footer carries a CID (release builds). | Observed: the reply has no `fwc` / `blc`; it carries the bootloader group (`blv` `Encedo Secure Bootloader v2.0.2`, `blk`, `bls`). | none — the CIDs are optional and asserted only when present (STEP-M4A-080, REQ-TEST-011). | open |
| D-07 | `GET /api/system/selftest` `repo_stats` | 10232-10243 | `fragmented` and `freeslots` are computed from the key store. | Observed: the reply has the 1.3.1 fields (`repoStats` among them). Expected (C SDK log): `fragmented` is always 0 and `freeslots` constant. | none — presence and types only (STEP-M4A-080). | open |
| D-08 | `POST /api/auth/init` `storage_mode` | 9626-9633 | One of 80, 81, 83, 160, 161, 163; anything else is 400. | Expected (C SDK log): any number is accepted. | none — the library refuses a value outside the list before any request (REQ-AUTH-022), so no live test sends one. | simulator only |
| D-09 | Request rate, key count, module lifetime | 52, 424, 10232-10243 | No request-rate limit (the DoS protection bounds the header time only); the key count is bounded by the key store. | Expected (hem-playground README): at most 3000 requests per minute per module (then 429), 512 keys per module, idle modules dropped after 30 days, 3 modules per owner e-mail. | none — the suites stay far below the limits (pacing 150 ms); a 429 would be a simulator artefact, not a device answer. | simulator only |
| D-10 | `POST /api/crypto/hmac/verify` in stored-key mode with an asymmetric KID | 5491-5494 | An asymmetric key gives `verified: false`. | Observed: 404 (`HemNotFoundError`). | adapted: `tests/integration/signatures.test.ts` — either outcome is accepted and recorded. | open |
| D-11 | The busy window after `auth/init` (PPA disk format) | 157-166, 966-967 | An OAS-internal conflict: 157-166 says every `/api/` endpoint except status and version answers 409 until `format` is `done`; 966-967 says the non-`/api/system/*` endpoints. | Observed: `GET /api/system/config` answers 409 during the format (`status1`); `format` reads `done` about 4.1 s after the init reply. The simulator follows 157-166. | none — the init helper and the re-initialisation wait for `format` before any other call (157-166). | open |
| D-12 | `GET /api/system/config/attestation` | 2571-2597 | A provisioned PPA answers `crt` (the certificate stored in the secure element, issued by the Encedo custody CA) and `genuine`. | Observed: `genuine` and `crt`; the certificate is the self-signed pair `scripts/playground.sh` generates for the module (`PG_ATT_KEY` / `PG_ATT_CERT`), not an Encedo chain. | none — the shape is asserted, the chain is not. | simulator only |
| D-13 | The HTTP layer: header names, keep-alive, ALPN, malformed requests | 50-52, 298-319, 425-428 | The firmware parses HTTP itself: at most 32 headers, names case-insensitive, keep-alive honoured, no reply for a malformed request. | Expected (hem-playground README): Caddy fronts the module, so header handling, keep-alive and the answers to malformed requests are Caddy's. | none — transport behaviour of the device is checked on hardware (STEP-M4A-260, M4B). | open |
| D-14 | `GET /api/system/config` HSTS and DoS-protection settings | 330, 423-424 | Factory defaults: HSTS off, DoS protection on with 2 s. | Observed: a module initialised by the harness reports `http_option_hsts` true and `http_option_dosprot_mode` 0. | none — the configuration read reports what the device sends (`tests/integration/config-logger.test.ts` logs it). | open |
| D-15 | Factory wipe and plain HTTP | 452-463, 2228-2235 | After a factory wipe the device has no HTTPS until it is initialised again; over plain HTTP `status` reports `https: false`. | Expected (hem-playground README): `https: false` is reported over HTTP while Caddy keeps serving HTTPS. The harness publishes no plain-HTTP port. | none — the factory wipe test (STEP-M4A-220) records it. | open |

## Runs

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
