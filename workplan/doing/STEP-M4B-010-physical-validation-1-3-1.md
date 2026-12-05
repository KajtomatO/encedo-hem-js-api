---
id: STEP-M4B-010
title: "Physical validation of the release candidate on a 1.3.1 unit, attended, with the user"
milestone: M4B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones", "ARCHITECTURE.md#11-risks--open-questions", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-290"]
evidence:
  commits: []
  tests: []
  notes: >-
    Agreed with the user 2026-12-05, before the first device request: a
    physical PPA already upgraded to 1.3.1 and provisioned by the user
    (no wipe, no provisioning, no policy change; the unit's own policy is
    read back), reached over USB at https://192.168.7.1. Attended checks
    chosen: reboot and power (reboot, power cycle, USB mode, shutdown),
    passphrase and storage (passphrase change and back, storage lock and
    unlock, defrag reclaim), browser CORS, and approval with the already
    paired phone (no new pairing). Not chosen, carried by that decision:
    TLS import, factory wipe, provisioning-certificate write, EPA
    bootstrap, signed firmware or dashboard images. Each disruptive action
    is still confirmed individually.
reopened: []
cancelled: null
---

**Goal:** The release candidate has been run on the physical unit after its upgrade to firmware 1.3.1, with the user: every `(M4B)` acceptance criterion is ticked with its finding or carried by a recorded user decision, every open row of `docs/FW-1.3.1-DIFFERENCES.md` is settled, and every defect found has become a fix step and, where needed, a further release candidate.

**Notes:**
- `implements` is empty on purpose: M4B has no REQs of its own; it settles
  the `(M4B)` criteria of the M4A REQs, which stay assigned to their M4A
  steps so that they can reach `implemented` and `verified` in the A part
  (REQUIREMENTS-MANAGEMENT.md §5.5; as STEP-M2B-000 and the M3B steps did).
  REQ-TEST-009 governs what the tests may do to the unit.
- **Before starting, Claude states what the step does to the unit and what
  the user has to do, then stops until the user says go** (CLAUDE.md,
  §5.5). Each disruptive action below is attended and individually
  triggered (`EHEM_ALLOW_DISRUPTIVE=1`); the disposable suite never runs
  against the unit (its guard refuses the host, REQ-TEST-012).
- Sequence (proposal, agreed with the user first): the user upgrades the
  unit to 1.3.1 — its 1.2.2 key storage and TLS material become
  unreadable [OAS] 452-463; wipe over plain HTTP; check-in; provisioning
  with the policy the user chooses; TLS recovery and a reboot to serve
  HTTPS again; the firmware gate; the integration suite from a clean
  environment with only `EHEM_TEST_*` set (no source edit, REQ-TEST-011);
  the attended suite; the protected set and the configuration compared
  before and after (REQ-TEST-009).
- `(M4B)` criteria to settle (from the REQ files, 2026-11-29):
  - Unit record and policy: REQ-TEST-009 (version/status record, firmware
    gate, protected set, configuration unchanged), REQ-TEST-010,
    REQ-TEST-011, REQ-TEST-014 (the unit's own policy), REQ-TEST-016
    (every open difference row), REQ-SYS-001, 002, 033 (status, version,
    `fwc`/`blc`, compatibility check), REQ-SYS-008 (config and `policy`),
    REQ-AUTH-031 (policy read back).
  - Upgrade, wipe, provisioning, TLS: REQ-SYS-016 (wipe over HTTP, HTTPS
    afterwards), REQ-AUTH-021 (challenge with `genuine`), REQ-AUTH-022
    (provision, then login), REQ-SYS-032 (TLS recovery with the 1.3.1
    `genuine`, HTTPS after a reboot), REQ-NET-012 (certificate, TLS
    version and suite), REQ-SYS-014 (TLS import, if the user chooses),
    REQ-SYS-015 (CSR and `genuine`), REQ-SYS-018 (attestation `genuine`
    verifies with `crt`), REQ-SYS-019 (provisioning-certificate write only
    on a factory-state PPA, if provided), REQ-SYS-035 (factory wipe only
    if the user decides), REQ-SYS-042 (EPA bootstrap only if an
    uninitialised EPA is provided), REQ-API-011 (PPA or EPA, PPA-only
    operations).
  - Session and clock: REQ-AUTH-006 (default lifetime in the token),
    REQ-AUTH-009 (recovery after a power cycle; uptime-clock challenge with
    `trusted_ts` off; drift rate on 1.3.1), REQ-SYS-003 (healthy, and
    unreachable when unplugged), REQ-SYS-005 (check-in sets the clock;
    `newcrt`), REQ-SYS-013 (passphrase change and back).
  - Real phone and broker: REQ-AUTH-014 (does the app echo `ctx`),
    REQ-AUTH-015 (token via approval; a two-value set), REQ-AUTH-024 and
    026 (a real phone paired, then approves), REQ-AUTH-029 (one approval
    for a set).
  - Keys: REQ-KEY-001 (`SECP256R1` no mode / `ECDH_RAW`, `SHA1`), 002, 003
    (unaligned substring), 004, 005 (unknown type tokens), 006 (does an
    updated record move to the end), 007, 008 (X25519 duplicate, P-256
    peer), 009 (`SECP256R1` derive without mode, byte-exact `SHA2-256`;
    carried from M2B), 010, 012 (public keys per the unit's policy).
  - Crypto: REQ-OPS-002, 003, 005, 006 (Web Crypto verifies without
    conversion; `det` equal), 007, 008, 009, 010 (403 or `Z` per policy;
    `ECDH_RAW` equality), 011, 012 (`alg`), 013 (ML-DSA lock and timings),
    014, 015, 016, 017, 018, 019 (TOTP from the device clock), 020, 021,
    022, 023, 024; REQ-API-002 (the five error cases), REQ-API-005.
  - Logs, storage, attestation, defrag: REQ-SYS-009, 040, 041 (logger-key
    proofs), 010, 011 (v2 header, line terminators), 030, 031 (USB host
    view, if the user decides), 036, 037 (attestation nonce and token),
    027 (self-test duration), 038, 039 (defrag report; a reclaim, if the
    user decides).
  - Power and upgrade (each only if the user decides): REQ-SYS-029
    (reboot, time to answer), 026 (USB mode), 028 (shutdown, last action),
    022 and 025 (a signed firmware image / dashboard archive, if
    provided), REQ-API-013 (how the transport reports each restart).
  - Browser: REQ-NET-009 (preflight with `X-Request-ID`), REQ-NET-011
    (allowed and disallowed origin, allow-list narrowed and restored;
    carried from M3B).
- A finding that differs from [OAS] or from the virtual HEM goes next to
  the box, into the difference log and, if it is a library defect, into a
  fix step `STEP-M4B-0xx` (in `todo/`, with its own DoD); a fix that changes
  the frozen surface needs a migration item and a further release
  candidate `1.0.0-rc.N` through the release workflow (REQ-API-015). Size L.

**Definition of done**
- [ ] The user agreed the sequence and the optional actions before the first device request; each disruptive action was confirmed individually.
- [ ] Integration suite green on the unit after the upgrade, wipe and provisioning; attended checks performed; runs quoted in the evidence.
- [ ] Every `(M4B)` box listed above ticked with its finding or carried by a recorded user decision; every open difference-log row settled or carried.
- [ ] Defects turned into fix steps; any further release candidate staged, approved and verified; `npm run check` green on its build.
- [ ] ARCHITECTURE.md §6.1 / §11 updated where the unit differed; CHANGELOG `Unreleased` lists any fixes; trace matrix regenerated.
