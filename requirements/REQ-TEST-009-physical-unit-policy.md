---
id: REQ-TEST-009
title: The physical 1.3.1 unit and what tests may do to it
status: verified
priority: must
revision: 4
source: user decision 2026-11-29 (standing approval; decisions 2-5 — firmware 1.3.x only, M3B cancelled, M4B validates the release candidate on a 1.3.1 device with the user, disruptive tests on physical modules stay attended); ref/api/hem-api-1.3.1.yaml (OAS 452-463 key storage unreadable after the upgrade, wipe and init again; 40-47 addresses and HTTPS start; 1337, 9974 paired keys carry descr EXTAID<pid>); https://github.com/KajtomatO/encedo-hem-c-api (the same unit, its physical validation of 2.0.0 pending)
depends_on: ["REQ-TEST-003", "REQ-TEST-004", "REQ-TEST-010"]
supersedes: REQ-TEST-005
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones", "ARCHITECTURE.md#1-decisions-fixed"]
---

# The physical 1.3.1 unit and what tests may do to it

In M4B, device tests against the physical unit SHALL do nothing to it
beyond the actions this requirement permits, and run only while it reports
firmware 1.3.x.

**The unit:** the development HEM of REQ-TEST-005 (a PPA, reached as
`https://my.ence.do` or by its address), to be upgraded to firmware 1.3.1
by the user at the start of M4B. The upgrade leaves the 1.2.2 key storage,
the TLS key and certificate included, unreadable; the device is then wiped
and initialised again ([OAS] 452-463). Its record after that is taken
live, not presumed (criteria below).

**Protected set**, never modified or deleted by a test: the device's TLS
key and certificate records, and every paired-authenticator record
(descr `EXTAID<pid>`, [OAS] 1337, 9974) that the run did not create itself.

**Permitted unattended** (the integration project): every operation of
the integration suite, which holds no disruptive test (REQ-TEST-004);
check-in and the approval broker at `api.encedo.com`; creating and
deleting keys under REQ-TEST-006. A test that writes configuration
restores the previous values in its teardown, pass or fail.

**Permitted only with the user present** (attended, `EHEM_ALLOW_DISRUPTIVE=1`
and the specific test started): the firmware upgrade, the wipe and the
initialisation that follow it, reboot, shutdown, USB mode,
defragmentation start, TLS import and recovery, writing the provisioning
certificate, mobile approval with the real phone and power-cycling.

**Never:** the disposable suite, whatever the environment says — its
guard refuses the unit's host before any request (REQ-TEST-012; the
unit's URL is one of the guard's refusal vectors, so this is shown
without aiming the suite at the unit); a change to the protected set.

**Rationale:** The virtual HEM is a test vehicle, not the contract; the
physical unit settles what the simulator cannot show (REQ-TEST-016) before
1.0.0 is released (user decision 2026-11-29). The unit is a device someone
depends on, so the attended rule of REQ-TEST-004 stays for everything that
restarts it or replaces its identity. The upgrade itself is a step the
user takes at M4B, not a test. Successor of REQ-TEST-005 for the physical
unit (the virtual HEM: REQ-TEST-007). Introduced in M4. Approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] (M4B) the live `version` and `status` replies after the upgrade,
      wipe and initialisation are recorded here: `hwv`, `fwv`, bootloader,
      whether the release CIDs are present, the host name, whether the
      clock was set and how. — STEP-M4B-010, integration run 2026-12-05; the
      upgrade and the provisioning were done by the user before the step, and
      the step made no wipe and no provisioning (user decision 2026-12-05)
      and did not change the policy: `hwv` `PPA rev 2.2`; `fwv` `Encedo nGINE FW
      v1.3.1-DIAG-DEBUG`, an R&D DIAG/DEBUG build, not a release image ([OAS]
      34-35); bootloader `Encedo Secure Bootloader v2.0.2`; `fwc` and `blc`
      present; host name `my.ence.do` (192.168.7.1 over USB, the configured
      name the same); status initialised, `storage` `["60817407:rw",
      "181936124:-"]`; policy `["pubkey_in_search", "pubkey_in_list"]`. The
      clock was set at the start of the run; after every power-up it was unset
      until the client's automatic check-in set it (attended runs 2026-12-05
      and 2026-12-07).
- [x] (M4B) the unit passes the firmware gate of REQ-TEST-010 with its own
      `fwv` (recorded). — STEP-M4B-010, every run with a surviving log,
      2026-12-05 to 2026-12-08, integration and attended (the USB-mode
      attempt of 2026-12-07 left no log): `[gate] target fwv "Encedo nGINE FW
      v1.3.1-DIAG-DEBUG"`, passed.
- [x] Integration tests use only operations permitted unattended; every
      other device test lives under `tests/attended/` or
      `tests/disposable/` (review at the M4B gate, list in the evidence). —
      STEP-M4B-020 (2026-12-09), every file of `tests/integration/` (26)
      and the integration global setup read; the operations called:
      reads — `system.status`, `version`, `config`, `health`,
      `checkFirmwareSupport`, `selftest` (runs the self-tests, changes
      nothing, [OAS] 1699-1712), `attestation` (with and without a nonce),
      `defragCheck` (the read-only report, [OAS] 3946-4015), `generateCsr`
      (`gen_csr` alone does not change the configuration, [OAS]
      2314-2316), `logger.key`, `keyChallenge`, `list`, `download`,
      `keys.list`, `listAll`, `get`, `search`, `findByDescription` (also
      raw search and list pages through the binding core); logins — the
      passphrase login, a wrong-passphrase login (401) and, in
      `scopes.test.ts`, raw challenges and proofs past the client checks
      (at most a token); raw requests past the client checks — an invalid
      bearer and a `keymgmt:list` token on `crypto/hmac/hash`
      (`errors.test.ts`), a `keymgmt:search` token on `keymgmt/list`
      (`scopes.test.ts`), each refused; `auth.pairingRequest` (`ext/init`) and
      `auth.identityProof` (`ext/mac`), which store nothing, and
      `auth.requestApproval` (`ext/request`, the request only: no broker
      push, no phone); check-in — `system.getCheckin`, `postCheckin`,
      `checkin` through `api.encedo.com`; keys — `keys.create`,
      `createWithRecord`, `import`, `derive`, `deriveWithRecord`,
      `update`, `delete`, only on `EHEMTEST` keys the run created
      (`tests/support/test-keys.ts`, the start-of-run sweep) or on an
      unknown key id (404), and through the binding core a raw key create
      (`keys-secp-mode.test.ts`, an `EHEMTEST` label, tracked) and raw key
      derives with unsupported targets (`keys-m2.test.ts`, 400, nothing
      created); every `crypto.*` call of the suite, a raw ML-DSA verify
      (`pqc.test.ts`) and `system.attestationToken` on those keys; one
      configuration test — `system.updateConfig` of `user` and
      `allowKeysearch` in `system.test.ts`, three writes: the change, the
      same value again, and the restore in `finally`, read back after it. None is a
      disruptive operation (ARCHITECTURE.md D14, §8) or on this
      requirement's attended list (no provisioning, wipe, reboot,
      shutdown, upgrade, USB mode, defragmentation start, TLS import or
      recovery, provisioning-certificate write, pairing, phone approval,
      power cycle); none changes the protected set; none reads
      `EHEM_ALLOW_DISRUPTIVE` or `EHEM_TEST_DISPOSABLE`. The integration
      project includes `tests/integration/**` only; every other device
      test is in `tests/attended/` (11 files) or `tests/disposable/` (12
      files) (`vitest.integration.config.ts`). Every operation is
      permitted.
- [x] (M4B) the protected set is listed before and after the full run and
      is unchanged; no `EHEMTEST` key remains. — STEP-M4B-010, snapshots
      2026-12-05 (before the integration run, after it, after the phone
      checks), 2026-12-07 (before and after the passphrase, storage and
      reclaim checks) and a final read-only snapshot 2026-12-08, compared
      with the one at the start of the step (2026-12-05) and the one before
      the 2026-12-07 checks: the three protected records `TLS PrivateKey`, `TLS
      Certificate` and `Samsung SM-S938B (Android)` kept their key ids,
      types, labels, descriptions and timestamps, also across the reclaim;
      no `EHEMTEST` key remained, and the final snapshot listed the same
      three keys and no leftover; so did a read-only snapshot at
      2026-12-08T14:51Z, after the attended runs of that afternoon.
- [x] (M4B) the configuration read after the run equals the one read
      before it, except for fields the user changed during the run. —
      STEP-M4B-010, the same snapshots: the configuration (policy, origin
      list, host name, address, `trusted_ts`, `trusted_backend`, storage
      fields), the storage modes and the version are unchanged; only
      `nonce`, the per-boot `spk` and `updatedAt` moved (besides the uptime,
      temperature and clock of the status) — `updatedAt` by the writes the
      runs made and undid: the integration run of 2026-12-05 writes `user`
      and `allowKeysearch` and restores both
      (`tests/integration/system.test.ts`), so `updatedAt` moved during the
      run while every member was the same afterwards; last
      2026-12-07T14:26:35Z, during the passphrase change and back of
      `tests/attended/passphrase-storage.test.ts`. No other field changed;
      the browser check made no configuration write. The attended runs of
      2026-12-08 (`tests/attended/open-items-m4.test.ts`) changed the
      passphrase and back and switched `trusted_ts` off and on again; the
      read-only snapshot at 14:51Z, compared with the final one of 12:52Z,
      had the same configuration (`trusted_ts` on, policy, origin, every
      member), keys and storage; only `updatedAt` (last set by the
      `trusted_ts` write back), `nonce`, temperature, clock and uptime moved.
