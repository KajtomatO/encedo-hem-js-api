---
id: STEP-M4B-010
title: "Physical validation of the release candidate on a 1.3.1 unit, attended, with the user"
milestone: M4B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones", "ARCHITECTURE.md#11-risks--open-questions", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-290"]
evidence:
  commits: ["25d4509", "d6d009a", "508d8cd", "db59083", "67529ad", "1d143f6", "4a8630f", "8ca1256", "de162f0", "cb5bde2", "c787f70", "06c3319", "1971ac8", "e79b1d2", "fabc3dd"]
  tests: ["verifies: REQ-API-004, REQ-AUTH-005, REQ-AUTH-030, REQ-SYS-036, REQ-SYS-037, REQ-TEST-014 (tests/integration/attestation-token.test.ts, physical unit 2026-12-05): 8/8", "verifies: REQ-SYS-003, REQ-SYS-004, REQ-SYS-005, REQ-SYS-006, REQ-SYS-007 (tests/integration/checkin-health.test.ts, physical unit 2026-12-05): 3/3", "verifies: REQ-OPS-008, REQ-OPS-009 (tests/integration/cipher.test.ts, physical unit 2026-12-05): 7/7", "verifies: REQ-API-004, REQ-API-011, REQ-SYS-008, REQ-SYS-009, REQ-SYS-010, REQ-SYS-011, REQ-SYS-040, REQ-SYS-041, REQ-TEST-011 (tests/integration/config-logger.test.ts, physical unit 2026-12-05): 7/7", "verifies: REQ-API-005, REQ-AUTH-005, REQ-OPS-001, REQ-OPS-002, REQ-OPS-003 (tests/integration/crypto.test.ts, physical unit 2026-12-05): 6/6", "verifies: REQ-API-004, REQ-AUTH-030, REQ-SYS-015, REQ-SYS-018 (tests/integration/csr-attestation.test.ts, physical unit 2026-12-05): 3/3", "verifies: REQ-SYS-038 (tests/integration/defrag-check.test.ts, physical unit 2026-12-05): 1/1", "verifies: REQ-TEST-006, REQ-TEST-009, REQ-TEST-011 (tests/integration/device-policy.test.ts, physical unit 2026-12-05): 1/1", "verifies: REQ-OPS-010, REQ-OPS-015, REQ-OPS-016, REQ-TEST-014 (tests/integration/ecdh.test.ts, physical unit 2026-12-05): 9/9", "verifies: REQ-API-002, REQ-API-003 (tests/integration/errors.test.ts, physical unit 2026-12-05): 4/4", "verifies: REQ-API-018, REQ-API-020, REQ-AUTH-014, REQ-AUTH-023, REQ-AUTH-025, REQ-AUTH-029 (tests/integration/ext-auth.test.ts, physical unit 2026-12-05): 4/4", "verifies: REQ-TEST-003 (tests/integration/harness.test.ts, physical unit 2026-12-05): 2/2", "verifies: REQ-AUTH-005, REQ-AUTH-030, REQ-OPS-023, REQ-OPS-024 (tests/integration/hpke.test.ts, physical unit 2026-12-05): 19/19", "verifies: REQ-API-002, REQ-KEY-009 (tests/integration/keys-derive.test.ts, physical unit 2026-12-05): 5/5", "verifies: REQ-KEY-010, REQ-KEY-011, REQ-KEY-012, REQ-KEY-013, REQ-TEST-014 (tests/integration/keys-extras.test.ts, physical unit 2026-12-05): 6/6", "verifies: REQ-API-002, REQ-KEY-006, REQ-KEY-008, REQ-KEY-009 (tests/integration/keys-m2.test.ts, physical unit 2026-12-05): 8/8", "verifies: REQ-KEY-001, REQ-KEY-005, REQ-KEY-008, REQ-KEY-009 (tests/integration/keys-secp-mode.test.ts, physical unit 2026-12-05): 8/8", "verifies: REQ-API-002, REQ-API-005, REQ-KEY-001, REQ-KEY-002, REQ-KEY-003, REQ-KEY-004, REQ-KEY-005, REQ-KEY-007, REQ-KEY-014 (tests/integration/keys.test.ts, physical unit 2026-12-05): 11/11", "verifies: REQ-AUTH-001, REQ-AUTH-006, REQ-AUTH-007, REQ-AUTH-010, REQ-AUTH-027 (tests/integration/login-session.test.ts, physical unit 2026-12-05): 7/7", "verifies: REQ-AUTH-005, REQ-OPS-004, REQ-OPS-011, REQ-OPS-012, REQ-OPS-013, REQ-OPS-014, REQ-OPS-021, REQ-OPS-022 (tests/integration/pqc.test.ts, physical unit 2026-12-05): 14/14", "verifies: REQ-API-002, REQ-AUTH-030, REQ-OPS-001, REQ-OPS-017, REQ-OPS-018, REQ-OPS-019, REQ-OPS-020 (tests/integration/random-kdf-otp.test.ts, physical unit 2026-12-05): 8/8", "verifies: REQ-NET-001, REQ-NET-002, REQ-NET-006, REQ-NET-012, REQ-SYS-001, REQ-SYS-002 (tests/integration/reach.test.ts, physical unit 2026-12-05): 5/5", "verifies: REQ-AUTH-004, REQ-AUTH-005, REQ-AUTH-006, REQ-AUTH-027, REQ-AUTH-029, REQ-AUTH-030, REQ-OPS-017, REQ-SYS-037 (tests/integration/scopes.test.ts, physical unit 2026-12-05): 4/5; the failed case is the REQ-AUTH-028 one, the raw storage:disk2 login, which this DEBUG build answered with a token (D-32, fix step STEP-M4B-050)", "verifies: REQ-OPS-004, REQ-OPS-005, REQ-OPS-006, REQ-OPS-007 (tests/integration/signatures.test.ts, physical unit 2026-12-05): 10/10", "verifies: REQ-AUTH-031, REQ-SYS-001, REQ-SYS-002, REQ-SYS-003, REQ-SYS-008, REQ-SYS-012, REQ-SYS-027, REQ-SYS-033, REQ-TEST-011, REQ-TEST-014 (tests/integration/system.test.ts, physical unit 2026-12-05): 6/6", "verifies: REQ-NET-009, REQ-NET-013, REQ-NET-014 (tests/integration/transport.test.ts, physical unit 2026-12-05): 3/3", "verifies: REQ-AUTH-014, REQ-AUTH-015, REQ-AUTH-017, REQ-AUTH-018, REQ-AUTH-019, REQ-AUTH-020 (tests/attended/mobile-approval.test.ts, physical unit 2026-12-05): 5/5", "verifies: REQ-AUTH-029, REQ-AUTH-015 (tests/attended/mobile-approval-m4.test.ts push 6, physical unit 2026-12-05): passed on its second run, after the user updated the Encedo app; the first timed out after 180 s", "verifies: REQ-AUTH-014 (tests/attended/mobile-approval-m4.test.ts push 7, physical unit 2026-12-05): passed, recording the 401 before and after the app update (D-33)", "verifies: REQ-AUTH-008, REQ-SYS-029, REQ-API-013, REQ-AUTH-009, REQ-SYS-003, REQ-NET-006 (tests/attended/power-cycle.test.ts, physical unit 2026-12-05): 3/3", "verifies: REQ-SYS-028, REQ-API-013 (tests/attended/restart-modes.test.ts -t shutdown, physical unit 2026-12-07): passed", "verifies: REQ-SYS-013, REQ-AUTH-011 (tests/attended/passphrase-storage.test.ts check-p, physical unit 2026-12-07): passed", "verifies: REQ-SYS-030, REQ-SYS-031, REQ-API-011 (tests/attended/passphrase-storage.test.ts check-l, physical unit 2026-12-07): passed", "verifies: REQ-SYS-039, REQ-SYS-038, REQ-API-013 (tests/attended/passphrase-storage.test.ts check-d, physical unit 2026-12-07): passed", "verifies: REQ-NET-009, REQ-NET-011 (tests/attended/browser-cors-m4.test.ts, physical unit 2026-12-07): 1/1", "verifies: REQ-OPS-013, REQ-OPS-014 (tests/attended/short-gaps-m4.test.ts gap-mldsa, physical unit 2026-12-07): passed", "verifies: REQ-OPS-019, REQ-OPS-020 (tests/attended/short-gaps-m4.test.ts gap-totp, physical unit 2026-12-07): passed", "verifies: REQ-SYS-027 (tests/attended/short-gaps-m4.test.ts gap-selftest, physical unit 2026-12-07): passed", "verifies: REQ-TEST-016, REQ-NET-013 (tests/attended/short-gaps-m4.test.ts gap-http, physical unit 2026-12-08): passed on the second run of 2026-12-08, after the fix 4a8630f. Two earlier runs failed: on 2026-12-07 only because the user's go for the oversized header did not come within 10 minutes (no oversized header was sent); on 2026-12-08 the first run failed the test's own check after the 12 KB header block, two uptime reads in the same whole second (80101 and 80101) with no restart, which 4a8630f fixed with a 1 s pause before that read", "verifies: REQ-AUTH-004, REQ-AUTH-005, REQ-AUTH-006, REQ-AUTH-027, REQ-AUTH-028, REQ-AUTH-029, REQ-AUTH-030, REQ-OPS-017, REQ-SYS-037 (tests/integration/scopes.test.ts after de162f0 of STEP-M4B-050, physical unit 2026-12-08): 5/5; DEBUG branch, fwv Encedo nGINE FW v1.3.1-DIAG-DEBUG, storage:disk2 issued a token (never used), the nine-value array refused with 400", "verifies: REQ-SYS-013, REQ-TEST-016 (tests/attended/open-items-m4.test.ts item-stale, physical unit 2026-12-08): passed; the stale proof refused with 400 (HemBadRequestError) and the body {\"updated\":false}, the temporary passphrase still logged in, changed back (D-17)", "verifies: REQ-SYS-012, REQ-TEST-016 (tests/attended/open-items-m4.test.ts item-tts, physical unit 2026-12-08): passed; trusted_ts written false and back true (updated true, no reboot_required, read back), one fresh login set the RTC to its iat: host − device 4.648-4.787 s before, −0.368 to −0.157 s after (D-02)", "verifies: REQ-AUTH-018 (tests/attended/open-items-m4.test.ts item-search, physical unit 2026-12-08): passed, the push ending in the typed error HemApprovalTimeoutError after 181 s; the push reached the app, whose history lists it as keymgmt:search (user statement 2026-12-08); nobody answered it, so whether the app lets it be approved or rejected was not observed; quirk 20 closed as resolved on this observation (user decision 2026-12-09)", "no REQ, ARCHITECTURE.md §2 'Connections and load' (tests/attended/open-items-m4.test.ts item-load, physical unit 2026-12-08): passed; one client 392 calls in 30.0 s, three at once 404 calls in 30.1 s, 0 errors, 0 new logins, no restart, fls 0", "no REQ tag, release candidate 1.0.0-rc.2 (tag v1.0.0-rc.2, annotated, on fabc3dd = origin/development; checked 2026-12-09 after the user's approval): npm dist-tags rc 1.0.0-rc.2, latest 0.2.1; @kajtomato/encedo-hem-sdk@rc installed into an empty Node 24 ESM project (lockfile integrity equal to the registry's sha512-Oskefytj...) imports the package and '@kajtomato/encedo-hem-sdk/package.json' with { type: 'json' }: version 1.0.0-rc.2, HEM_API_VERSION 1.3.1, HemClient a function; GitHub release v1.0.0-rc.2 a pre-release, not a draft, with the bold labels Changed, Added and Tests; tag runs Live 48293999624 success (both legs, hem-playground f475f49, integration 26 files / 172 tests, disposable 12 files / 42 passed, 2 skipped, policy read back as requested, leak check clean), CI 48293999621 success, Release 48293999595 success; development push CI 48293996903 success"]
  notes: >-
    Agreed with the user 2026-12-05, before the first device request: a
    physical PPA already upgraded to 1.3.1 and provisioned by the user (no
    wipe, no provisioning, no policy change; the unit's own policy is read
    back), reached over USB at https://192.168.7.1. Attended checks
    chosen: reboot and power (reboot, power cycle, USB mode, shutdown),
    passphrase and storage (passphrase change and back, storage lock and
    unlock, defrag reclaim), browser CORS, and approval with the already
    paired phone (no new pairing). Not chosen, carried by that decision:
    TLS import, factory wipe, provisioning-certificate write, EPA
    bootstrap, signed firmware or dashboard images. Each disruptive action
    is still confirmed individually. Unit record: PPA rev 2.2, bootloader
    v2.0.2, firmware `Encedo nGINE FW v1.3.1-DIAG-DEBUG` (an R&D build with
    DIAG and DEBUG, not a release image, [OAS] 34-35), `trusted_ts` on
    (configuration `trustedTime` true) and `trusted_backend` on, policy
    ["pubkey_in_search","pubkey_in_list"]; reached at https://my.ence.do
    (192.168.7.1) over USB from a test host that is a QEMU virtual machine
    with the unit on USB passthrough, its clock NTP-synchronised.
    Integration 2026-12-05, from a clean environment (env -i, only
    `EHEM_TEST_*` set): 26 files, 169 of 170 tests passed in 352.6 s; the
    one failure was the raw `storage:disk2` login of
    tests/integration/scopes.test.ts, which the unit answered with a
    token, as [OAS] 287 says for a DEBUG build (difference D-32; fix step
    STEP-M4B-050). TLSv1.3 with TLS_CHACHA20_POLY1305_SHA256, no ALPN;
    `X-Request-ID` echoed. The protected set (`TLS PrivateKey`, `TLS
    Certificate`, the paired phone's record `Samsung SM-S938B (Android)`)
    and the configuration's members were the same before and after (only
    nonce, updatedAt, the uptime, the temperature and the clock moved;
    updatedAt because tests/integration/system.test.ts writes `user` and
    `allowKeysearch` and restores them); no EHEMTEST key left. Attended 2026-12-05, each disruptive action
    confirmed individually:
    mobile-approval.test.ts 5/5 (approved, rejected, ignored, mobile login
    mode with one push per key). mobile-approval-m4.test.ts: push 6, the
    two-value set {keymgmt:list, keymgmt:use:<kid>}, timed out after 180 s
    on its first run; the user then updated the Encedo app (user statement
    2026-12-05: "I updated the phone app. Try again the 6th test"); on the
    rerun one approval was issued for both values and keys.list and an
    HMAC ran on it with one approval request; push 7, a request carrying
    `ctx`: redeeming the app's reply was refused with 401 at 20:40Z, before
    the app update, and again at 20:47Z, after it (the app versions were
    not recorded) — consistent with the app not echoing `ctx`; the 401
    does not show why (D-33). power-cycle.test.ts 3/3: the client's reboot acknowledged,
    the unit answering again 14 s after the request (uptime 7 s, clock
    unset), the first call ok with one new login and one check-in; after
    an unplug and plug-in the cold boot was seen after 57 s (uptime 8 s,
    clock unset), the first call again one login and one check-in, clock
    then set; unplugged, health reported unreachable (HemUnreachableError,
    ENETUNREACH) in 2.1 s. Clock, every restart of the step: with
    `trusted_ts` on, the clock was unset after each reboot or power cycle
    and logins got 403 until a check-in with api.encedo.com ([OAS]
    643-644, 687); the host
    clock cannot set it; the client's automatic check-in recovered each
    time with one check-in, so a consumer with clock recovery off would be
    locked out after a restart. Attended 2026-12-07, each disruptive
    action confirmed individually (a READY / GO in its run log; for USB
    mode the user's go in the session, its run log lost in the host
    crash): Shutdown (restart-modes.test.ts -t
    shutdown): acknowledged true; silent 10 s later (the probe got
    HemTimeoutError); the host lost `04d8:ec9c` CDC-ECM and saw nothing
    new; after an unplug and plug-in uptime 8 s, the clock unset, and the
    first call needed exactly one new login (REQ-SYS-028, REQ-API-013).
    USB mode (restart-modes.test.ts, the USB-mode case): the test host
    crashed during the unit's re-enumeration and the client's record was
    lost, so that the call reached the unit is inferred, not recorded.
    Seen only in the host's USB log: at the host's next boot the unit
    enumerated as `04d8:ec95` CDC-ACM instead of `04d8:ec9c` CDC-ECM with mass
    storage, and as the normal device at the boot after; a plain detach
    (the shutdown, an unplug) did not crash the host. Not repeated (user
    decision 2026-12-07). The acknowledgement, the restart about 2 s after
    the 200 and the end of HTTP traffic ([OAS] 3124) stay open, to be
    tested on a host that survives the re-enumeration, e.g. bare metal
    (user decision 2026-12-07); REQ-SYS-026 and D-34 stay open (see the
    user decision of 2026-12-09, below). check-p
    (passphrase-storage.test.ts): the user passphrase changed to a
    temporary one in 433 ms; the cached system:config token was dropped
    and the same client continued with the new credential; the new
    passphrase logged in, the old one was refused with 401; changed back
    in 1167 ms; the original logged in; the key list was unchanged (3
    keys); the unit ended on its original passphrase (REQ-SYS-013,
    REQ-AUTH-011). check-l: status and USB host view per step — at the
    start disk0 rw, disk1 '-' (host sdb 29G rw, sdc 0B); lock disk0 →
    '-', host sdb 0B; unlock disk0 ro → 'ro', host sdb 29G read-only;
    unlock disk0 rw on the plain path → 'rw', while the Linux host still
    showed sdb read-only (why was not checked); unlock disk1 ro → 'ro',
    host sdc 86.8G read-only; lock disk1 → '-', sdc 0B; the status ended
    in the starting modes, the host still showing sdb read-only
    (REQ-SYS-030, REQ-SYS-031, REQ-API-011 PPA-only storage operations). check-d: report before {used 67200, keys 3,
    deleted 177, deletedSize 64256, invalid 0, duplicates 0, reclaimable
    true, reclaimableSize 64256, broken 0, reserved idle}; after the go a
    test key was created; defragStart answered started true, acknowledged
    true (202 with the report, keys 4); the unit answered again 22 s after
    the request (uptime 14 s, clock unset, keyStorageLocked false,
    keyChainBroken false, disks back to rw / '-'); afterwards the test key
    gave the same HMAC, the same 4 keys kept id, label and type, and the
    report read {used 3040, deleted 0, deletedSize 0, reclaimable false};
    3 new logins, one per scope used after the restart (keymgmt:use,
    keymgmt:list, system:config), and the clock recovery ran (REQ-SYS-038,
    REQ-SYS-039, REQ-API-013). Browser CORS (browser-cors-m4.test.ts,
    headless Chromium, no configuration write): the unit's own allow-list
    `*.ence.do *.encedo.com *.onchato.com encedo.github.io` already
    refuses a foreign origin, so no narrowing write was made (accepted in
    its place, user decision 2026-12-07). Preflight from
    https://app.ence.do: 204, Access-Control-Allow-Origin echoed,
    Allow-Methods "GET, POST, DELETE, OPTIONS", Allow-Headers
    "Content-Type, Authorization, X-Request-ID, Content-Disposition",
    Max-Age 86400, Vary Origin, Access-Control-Allow-Private-Network true,
    Private-Network-Access-Name encedo-ppa, X-Request-ID echoed. Preflight
    from https://app.example: 412 with only X-Request-ID echoed. A page at
    app.ence.do read the status, logged in and listed the keys (3) with
    the caller-supplied X-Request-ID "m4b-cors.1"; a page at app.example
    got HemUnreachableError ("Failed to fetch") for the status and the
    login, as the README says (REQ-NET-009, REQ-NET-011). Before and after
    group 2 (2026-12-07, the passphrase, storage and reclaim checks of
    passphrase-storage.test.ts): the three protected records, the policy,
    the origin list, the storage modes and the configuration unchanged;
    only nonce, spk (per boot), updatedAt (the passphrase writes), the
    uptime, the temperature and the clock moved; no EHEMTEST key left.
    Short gaps (short-gaps-m4.test.ts), 2026-12-07: gap-mldsa — one
    ML-DSA-65 key, two clients signed at the same time, twice (pure and
    pure, 634 / 277 ms; pure and HashML-DSA-SHA256 over a SHA-256 digest,
    664 / 533 ms); every signature succeeded, no device-wide lock error
    (HemDeviceStateError) was seen, all four verified (REQ-OPS-013,
    REQ-OPS-014). gap-totp — clock set, host − device 1 s (rounded) at
    2026-12-07T16:14:21Z; a SHA1 key; TOTP without `time` gave step
    59888668, the step of the status time and of the host, and the same
    code as with `time` = step × 30; otpVerify without `time` verified
    (REQ-OPS-019, REQ-OPS-020). gap-selftest — three on-demand self-tests
    3 s apart took 1366, 1363 and 1361 ms; fls 0 throughout; no restart
    (uptime grew); storage unchanged; repoStats total 3, deleted 3,
    fragmented 43, freeslots 24414 (REQ-SYS-027). gap-http (D-13,
    REQ-TEST-016, REQ-NET-013), the same findings in the 2026-12-07 run
    and both 2026-12-08 runs: two requests on one keep-alive connection
    200, 200 with `Connection: keep-alive`; a request without a
    Connection header 200 with `Connection: close`, closed in about 14 ms;
    a 404 keeps the connection ([OAS] 300-319); mixed-case header names
    honoured; a POST with a lower-case content-length 404, not 411 ([OAS]
    51); an HTTP/1.0 request line answered `HTTP/1.1 200`; an `HTTP/2.0`
    request line, a line that is not HTTP and a header line without a
    colon got no byte and were closed in 7-19 ms ([OAS] 50, 52); an
    unknown method 405 with close and no X-Request-ID echo ([OAS]
    306-308); 32 headers
    200, 33 headers no byte, closed in about 48 ms ([OAS] 51-52); an idle
    connection closed by the device after about 2 s (2011-2026 ms) ([OAS]
    52); TLS
    1.2 only refused with alert protocol_version (70),
    TLS_AES_256_GCM_SHA384 and TLS_CHACHA20_POLY1305_SHA256 each TLSv1.3,
    TLS_AES_128_GCM_SHA256 only refused with handshake_failure (40), with
    http/1.1 offered no ALPN selected ([OAS] 46); 2026-12-08, after the
    go for it: a header block of about 8 KB, under the 11680-byte HTTPS
    buffer, 200, one of about 12 KB, over it, no byte, closed after 14 ms,
    no restart (uptime kept growing), fls 0 ([OAS] 46, 52, 100). Clock
    drift (REQ-AUTH-009, D-02): host − device 1 s at
    2026-12-07T16:14:21Z (rounded to the whole second, so between about
    −0.6 s and +1.5 s) and between 4.35 s and 4.43 s at
    2026-12-08T12:51:58Z (from the tick of the device's whole-second
    `time`, read-only status polls, 60 ms round trip); no restart between
    them (uptime 6122 → 80378 s), the clock last set by the client's
    automatic check-in after the 2026-12-07 reboot; over about 74,257 s
    the device clock runs slow by about 38-68 ppm (about 3.3-5.9 s a day),
    central estimate about 46 ppm (about 4 s a day). Final read-only snapshot
    2026-12-08, against the one at the start of the step (2026-12-05) and
    the one before group 2 (2026-12-07): the configuration (policy, origin
    list, every member), the key list (the 3 records `TLS PrivateKey`,
    `TLS Certificate`, `Samsung SM-S938B (Android)`) and the storage modes
    the same; only nonce, spk (per boot), updatedAt (2026-12-07T14:26:35Z,
    during the passphrase check), the uptime, the temperature and the
    clock moved; no EHEMTEST key left. User decisions 2026-12-07: (1)
    "Skip USB mode. It caused system crash." — the USB-mode run is not
    repeated. (2) The checks that need a unit that may be wiped —
    REQ-SYS-016 (wipe over HTTP), REQ-AUTH-021 (challenge with `genuine`),
    REQ-AUTH-022 (provision, then login), REQ-SYS-032 (TLS recovery;
    difference D-27), REQ-AUTH-024 and REQ-AUTH-026 (a new pairing) — are
    recorded as carried by the user decision of 2026-12-05 (no wipe, no
    provisioning, no new pairing), confirmed 2026-12-07 ("Carry them");
    they stay open for a future unit that may be wiped; 1.0.0 is not
    blocked by them. (3) DEBUG build: a fix step makes
    tests/integration/scopes.test.ts accept storage:disk2 when the
    firmware string carries -DEBUG, naming D-32 (STEP-M4B-050); the
    release-build refusal (400) is carried to a release image. (4) The
    short gaps are run now (gap-mldsa, gap-totp, gap-selftest, gap-http;
    above). (5) What the phone app displayed for the two-scope request
    (REQ-AUTH-029) was not recorded and the user does not remember it; the
    app display is carried. (6) REQ-NET-011: the unit's own origin
    allow-list is accepted in place of the narrowing configuration write.
    (7) USB mode: the unrecorded parts (the acknowledgement, the restart
    about 2 s after the 200, the end of HTTP traffic) are kept open, not
    carried, to be tested on a host that survives the re-enumeration,
    e.g. bare metal; the REQ-SYS-026 boxes for them stay unchecked and
    D-34 stays open (2026-12-07; see the user decision of 2026-12-09,
    below).
    (8) Carried: the `trusted_ts`-off challenge `exp`
    (REQ-AUTH-009, first box) and the status before initialisation
    (REQ-SYS-001). (9) The drift rate is measured in the TOTP check
    (above). User decisions 2026-12-08: "go E" (the oversized header
    block) and "Go, continue" (the gap-http rerun and the final read-only
    snapshot). Not chosen on 2026-12-05, so carried by the user decision
    of 2026-12-05 (see above; 1.0.0 is not blocked): TLS import
    (REQ-SYS-014), provisioning-certificate write (REQ-SYS-019), signed
    firmware or dashboard images (REQ-SYS-022, REQ-SYS-025), factory wipe
    (REQ-SYS-035), EPA bootstrap (REQ-SYS-042).
    User decisions, afternoon of 2026-12-08: the user selected all four
    remaining runs (the stale passphrase proof, D-17; the
    `trusted_ts`-off login; the `keymgmt:search` push; sustained load),
    then "Go and continue until you need my input", the go for each run,
    the scopes.test.ts run of STEP-M4B-050 included. D-05 (check-in cloud
    actions and `newcrt`, which only api.encedo.com can trigger) and a
    master-role login on the unit (no master passphrase for it;
    REQ-AUTH-010, ARCHITECTURE.md §11 risk 9): "Carry both", to a later
    session or unit; 1.0.0 is not blocked. STEP-M4B-030 approved,
    including OTP; STEP-M4B-040 to be recorded as a new requirement,
    REQ-API-021 (named REQ-API-020 in the question; that ID was taken). Runs after that go: tests/integration/scopes.test.ts
    (after de162f0) 5/5, the DEBUG branch (fwv `Encedo nGINE FW
    v1.3.1-DIAG-DEBUG`), `storage:disk2` issued a token (never used), the
    nine-value array refused with 400, so the one failure of the
    2026-12-05 integration run is resolved (STEP-M4B-050, done).
    open-items-m4.test.ts (cb5bde2), one item per run: item-stale (D-17,
    REQ-SYS-013) — another client changed the user passphrase to a
    temporary one; the session logged in before that tried a change and
    was refused with 400 (`HemBadRequestError`) and the body
    `{"updated":false}`, the reference's answer (the virtual HEM sends
    none); the temporary passphrase still logged in; changed back, the
    original logs in. item-tts (D-02, REQ-SYS-012) — host − device
    4.648-4.787 s at 14:46:36Z; `trusted_ts` written false: updated true,
    no reboot_required, read back false; status while off trustedTime
    false, clockSet true; one fresh login (host 2026-12-08T14:46:38.229Z,
    852 ms), then host − device −0.368 to −0.157 s: the RTC was set to the
    login's `iat` ([OAS] 741-743); `trusted_ts` written back true
    (updated true), status clockSet and trustedTime true, a new login
    works; the device clock is no longer about 4.7 s slow. Drift, third
    point: against 12:51:58Z, +0.22 to +0.43 s over about 6,878 s, 32-63
    ppm by the tick method alone, consistent with the 38-68 ppm of the
    long baseline; combined about 38-63 ppm (central about 46-48 ppm,
    about 4 s a day). item-search (quirk 20, REQ-AUTH-018) — one
    `keymgmt:search` push at 14:46:55Z, no answer,
    `HemApprovalTimeoutError` after 181 s; the user missed it at the
    time ("Didn't see / missed it") but later saw it in the app's history
    as `keymgmt:search` (user statement 2026-12-08), so the push reached
    the app; whether the app lets it be approved or rejected was not
    observed; quirk 20 is closed as resolved on this observation by the
    user decision of 2026-12-09 (below).
    item-load (ARCHITECTURE.md §2 'Connections and load') — one client, back-to-back `system.status()`
    / `keys.list()`: 392 calls in 30.0 s, 0 errors, 0 new logins, latency
    min 67 / median 72 / p95 126 / max 134 ms; three clients at once: 404
    calls in 30.1 s, 0 errors, latency 146 / 213 / 309 / 367 ms; uptime
    87461 → 87525 s, no restart, fls 0; about 13 calls/s either way with
    the latency about tripled, consistent with the unit serving the three
    one request after another; no stall. Read-only snapshot 14:51Z against the final
    one of 12:52Z: the configuration (trustedTime true, policy, origin
    list, every member), the keys (3) and the storage the same; only
    updatedAt (the two `trusted_ts` writes), nonce, the temperature, the
    clock and the uptime moved.
    Fix steps from the run: STEP-M4B-030 (key-type reading in the kdf /
    hmac / hmacVerify messages) and STEP-M4B-040 (package.json subpath
    export, HEM_API_VERSION wording), both reported by the first consumer
    from its run of 2026-12-05; STEP-M4B-050 (D-32), done 2026-12-08.
    Release candidate 1.0.0-rc.2, 2026-12-09: the user approved the staged
    package ("CI Green, package staged and published", user decision
    2026-12-09). Checked by Claude the same day: the tag `v1.0.0-rc.2` is
    annotated, on fabc3dd (= origin/development); npm dist-tags `rc`
    1.0.0-rc.2, `latest` 0.2.1; `@kajtomato/encedo-hem-sdk@rc` installed
    into an empty Node 24 ESM project (lockfile integrity equal to the
    registry's `sha512-Oskefytj...`) imports the package and
    `@kajtomato/encedo-hem-sdk/package.json` with `{ type: 'json' }`:
    version 1.0.0-rc.2, `HEM_API_VERSION` 1.3.1, `HemClient` a function;
    the GitHub release `v1.0.0-rc.2` is a pre-release, not a draft, with
    the bold labels **Changed**, **Added** and **Tests** (no library
    change); the tag's runs: Live 48293999624 success (both legs,
    hem-playground f475f49, integration 26 files / 172 tests, disposable
    12 files / 42 passed and 2 skipped, policy read back as requested,
    leak check clean), CI 48293999621 and Release 48293999595 success;
    CI 48293996903 of the `development` push success.
    User decisions 2026-12-09: (1) D-34: "For now lets leave D-34 (USB
    mode) as open point. It is not a priority right now." Asked how to
    record it against REQ-TEST-016, the user answered "Carry it, like
    D-05" (2026-12-09): a carry like D-05 — the row's state stays
    open, its Effect records the decision, 1.0.0 is not blocked, and the
    USB-mode test stays a to-do for a host that survives the
    re-enumeration (ARCHITECTURE.md §11 risk 21); the same applies to what
    was kept open with D-34 on 2026-12-07: the `usbmode` part of D-31 and
    the USB-mode parts of REQ-SYS-026 and REQ-API-013, whose boxes stay
    unchecked. The `(M4B)` box of REQ-TEST-016 and DoD box 3 are ticked on that answer. (2) Quirk 20: "close as
    resolved" — closed on the observation of 2026-12-08 (the push reached
    the app, whose history lists it as `keymgmt:search`, user statement
    2026-12-08; it timed out unanswered after 181 s); approving or
    rejecting such a push was not exercised and nothing more is required.
    (3) On whether rc.2 needs a physical run of its own: "'or accept
    rc.1's physical run plus rc.2's virtual-HEM run as enough' - this is
    ok". So the physical validation required before 1.0.0 (REQ-BUILD-006,
    the box "1.0.0 is tagged only after a 1.0.0-rc.N passed the physical
    validation...") is rc.1's attended run on the unit in this step
    together with rc.2's virtual-HEM runs (local 20261208T160622Z, CI Live
    48293999624); that box stays unchecked until 1.0.0 is tagged on a
    pinned commit (STEP-M4B-020).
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
- [x] The user agreed the sequence and the optional actions before the first device request; each disruptive action was confirmed individually. Agreed 2026-12-05 (no wipe, no provisioning, no policy change, in place of the upgrade-wipe-provisioning sequence above); each disruptive action has its own READY / GO in its run log, except USB mode, whose go the user gave in the session on 2026-12-07 and whose run log was lost in the host crash.
- [ ] Integration suite green on the unit after the upgrade, wipe and provisioning; attended checks performed; runs quoted in the evidence. Not ticked: the grounds below are Claude's reading and wait for the user's confirmation that they meet this box (decision (3) of 2026-12-09 answered the physical validation before 1.0.0, not this box). Grounds: the upgrade, wipe and provisioning sequence was replaced by the user decision of 2026-12-05 (box 1: a unit already upgraded and provisioned by the user, no wipe, no provisioning, no policy change). The integration run on the unit of 2026-12-05 (clean environment, only `EHEM_TEST_*` set) was 26 files, 169 of 170 tests; its one failure was a test defect, not a library or device defect: tests/integration/scopes.test.ts expected a release build's 400 for the raw `storage:disk2` login, which a DEBUG build answers with a token ([OAS] 287, D-32); STEP-M4B-050 fixed the test and the file re-ran on the unit 5/5 on 2026-12-08. So the suite is green on the unit as two runs (the 25 other files on 2026-12-05, scopes.test.ts after its fix on 2026-12-08), not as one run after the fix; the full suite at rc.2 ran green on the virtual HEM only (the user accepted rc.1's physical run plus rc.2's virtual-HEM runs as the physical validation before 1.0.0, user decision 2026-12-09). The attended checks chosen on 2026-12-05 were performed and are quoted in the evidence; USB mode only in part (the host crashed during the re-enumeration), its unrecorded part left an open point by the user decision of 2026-12-09.
- [x] Every `(M4B)` box listed above ticked with its finding or carried by a recorded user decision; every open difference-log row settled or carried. D-34 carried by the user's answer of 2026-12-09, "Carry it, like D-05" (notes, decisions 2026-12-09 (1)). Checked item by item against the list above on 2026-12-09: every `(M4B)` box of the listed REQs is ticked except these, each carried by a recorded user decision (carried boxes stay unchecked): by the decision of 2026-12-05 (checks not chosen) REQ-SYS-014, REQ-SYS-019, REQ-SYS-022, REQ-SYS-025, REQ-SYS-035, REQ-SYS-042; by that decision, confirmed 2026-12-07, REQ-SYS-016, REQ-AUTH-021, REQ-AUTH-022, REQ-SYS-032, REQ-AUTH-024, REQ-AUTH-026; by the decision of 2026-12-07, the parts left open of REQ-AUTH-009 (the `trusted_ts`-off challenge `exp`), REQ-SYS-001 (the status before initialisation) and REQ-AUTH-029 (the app display); the USB-mode parts of REQ-SYS-026 and REQ-API-013, left an open point with D-34 by the decision of 2026-12-09 (carried, the user's answer "Carry it, like D-05"). REQ-TEST-016's `(M4B)` box ticked on 2026-12-09. Rows whose state is open and their carrying decisions: D-03, D-11, D-15, D-25, D-26, D-28 (2026-12-05); D-22, D-27 (2026-12-05, confirmed 2026-12-07); D-31 (2026-12-05; its `usbmode` part with D-34); D-05 (2026-12-08); D-34 (2026-12-09). Settled 2026-12-08: D-17, D-02 (its challenge `exp` carried 2026-12-07); D-32 settled with the release-build 400 carried (2026-12-07). Also carried, with no box of their own in the list: a master-role login on the unit (REQ-AUTH-010, ARCHITECTURE.md §11 risk 9; decision of 2026-12-08). Quirk 20 (no row) closed as resolved by the user decision of 2026-12-09. REQ-TEST-009 is in the list above; its sub-items named there (version/status record, firmware gate, protected set, configuration unchanged) are ticked; its separate box "Integration tests use only operations permitted unattended ... (review at the M4B gate, list in the evidence)" is deferred to the M4B gate review in STEP-M4B-020.
- [x] Defects turned into fix steps; any further release candidate staged, approved and verified; `npm run check` green on its build. STEP-M4B-050, STEP-M4B-030 and STEP-M4B-040 done 2026-12-08. Candidate `1.0.0-rc.2` (user decision 2026-12-08) set in e79b1d2: `npm run check` green on that commit (2026-12-08, 183 files, 7331 passed, 2 skipped, Node 24 and headless Chromium) and `npm run live:local` run 20261208T160622Z PASSED on it (hem-playground f475f49, "Encedo nGINE FW v1.3.1-sim"; both legs: integration 26 files / 172 tests, disposable 12 files / 42 passed and 2 skipped, policy read back as requested, re-init refused, leak check clean). Staged under `rc` from the annotated tag `v1.0.0-rc.2` on fabc3dd of `development` (Release run 48293999595, CI 48293999621, Live 48293999624, all success), approved by the user on 2026-12-09 ("CI Green, package staged and published") and verified from the registry the same day (dist-tags, install and import, release page; see the notes).
- [ ] ARCHITECTURE.md §6.1 / §11 updated where the unit differed; CHANGELOG `Unreleased` lists any fixes; trace matrix regenerated. ARCHITECTURE.md: §6 quirks 17, 20 (closed, 2026-12-09) and 21, §6.1 (the unit's TLS, idle-close and clock findings), §5.3 (quirk 20), §10 M4B progress (2026-12-09) and §11 risks 4, 18, 21 (D-34 left an open point, 2026-12-09) and 22 (STEP-M4B-050 done). CHANGELOG: there is no `Unreleased` section; the fixes are listed under "Fixes from the physical run (milestone M4B)" in the 1.0.0 entry, which carries the release candidates. Trace matrix: not yet regenerated; to be regenerated at the done move of this step (REQUIREMENTS-MANAGEMENT.md §4.3, §5.4), when this box is ticked.
