---
id: STEP-M4A-220
title: "TLS import, CSR, wipe (classic and factory), provisioning-certificate write, attestation GET on all builds, TLS recovery with raw r||s genuine"
milestone: M4A
implements: ["REQ-API-004", "REQ-API-011", "REQ-API-012", "REQ-API-013", "REQ-AUTH-030", "REQ-SYS-014", "REQ-SYS-015", "REQ-SYS-016", "REQ-SYS-017", "REQ-SYS-018", "REQ-SYS-019", "REQ-SYS-032", "REQ-SYS-035", "REQ-SYS-042", "REQ-TEST-004"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours", "ARCHITECTURE.md#8-testing-policy"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** The configuration-write administration calls and attestation follow 1.3.1: TLS import, CSR as bytes with its `genuine`, classic and factory wipe, the EPA bootstrap, the provisioning-certificate write, attestation on every build with any valid token, and TLS recovery carrying the raw `r || s` genuine token.

**Notes:**
- `POST /api/system/config` [OAS] 2155-2556: `tls` import (initialised;
  the `emp` rule PPA-only; bootstrap once per power-up, 409), `gen_csr`
  (`csr` base64 DER and `genuine`), `wipeout: true` and `wipeout:
  "factory"` (PPA only, [OAS] 2235; refusals 400), the not-initialised
  bootstrap incl. EPA `att` (REQ-SYS-042). `POST
  /api/system/config/provisioning` [OAS] 2968-3081 (409 when provisioned;
  field sizes in the schema 11133-11156). `GET /api/system/config/attestation`
  [OAS] 2561-2689 (all builds; reply 10707-10743; 500 tags `atecc_1..5`;
  any valid token [OAS] 252-257). `genuine` is raw `r || s` [OAS] 436. An
  upgrade from 1.2.2 leaves keys and TLS unreadable; the way back is a wipe
  over plain HTTP and a new init [OAS] 452-463.
- `src/api/system.ts`: CSR fields as `Uint8Array` (REQ-API-004, migration
  note), `importTls`, `wipe({ mode: 'classic' | 'factory' })` (REQ-SYS-035,
  dedicated call REQ-API-012, restart handling REQ-API-013), the bootstrap
  call, the provisioning-certificate write, attestation without `mscOnly`
  (REQ-API-011) on the any-token posture (REQ-AUTH-030), wipe usable on an
  `http:` client; `src/relay/tls-recovery.ts` (`genuine` format, EPA rule).
- Unit: bodies and statuses for each mode; CSR decoding; the recovery bundle
  still sent verbatim. Live (integration): CSR returned (simulator: no
  `genuine` — row), attestation `crt` from the generated attestation pair.
  Live (disposable, REQ-TEST-004): classic wipe → not initialised → status
  over `http:` → check-in → re-provision → second provision 409; factory
  wipe (the `https` member printed, not asserted — the proxy keeps HTTPS).
  TLS import (simulator answers 400), provisioning write (always 406) and
  recovery cannot be shown — difference-log rows, tests skipped on the
  simulator naming them; REQ-SYS-017 fresh-device calls probed after the
  wipe.
- `(M4B)`: REQ-SYS-014, 015, 016, 018, 019, 032, 035, 042 on the physical
  unit. Size L.

**Definition of done**
- [ ] TLS import, CSR, both wipes, bootstrap, provisioning write, attestation and recovery on 1.3.1; skips name their difference-log rows.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
