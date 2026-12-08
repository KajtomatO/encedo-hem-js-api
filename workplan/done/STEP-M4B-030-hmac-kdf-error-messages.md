---
id: STEP-M4B-030
title: "crypto.kdf, crypto.hmac and crypto.hmacVerify: the key-type reading named in the error message"
milestone: M4B
implements: ["REQ-OPS-018", "REQ-OPS-001", "REQ-OPS-015", "REQ-OPS-005", "REQ-OPS-019", "REQ-OPS-020", "REQ-API-002"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#6-protocol-bindings"]
depends_on: ["STEP-M4A-290"]
evidence:
  commits: ["8e71b03", "77d5985"]
  tests: ["verifies: REQ-OPS-018, REQ-OPS-019, REQ-OPS-020 (tests/unit/crypto-random-kdf-otp.test.ts: kdf 400 message, class, status, operation, no body and no field; the login's 400 and the route's 404 / 406 / 409 keep their messages; OTP 400 of generate and verify, no code; the login's 400 keeps its message)", "verifies: REQ-OPS-001 (tests/unit/crypto.test.ts: hmac 406 without a peer names the stored-key readings, body kept; the login's 406 and the route's 409 keep their messages)", "verifies: REQ-OPS-015, REQ-OPS-005 (tests/unit/crypto-ecdh.test.ts: hmac 406 with an extKid or pubkey peer names the agreed-key readings, not the stored-key one; hmacVerify 404 with a peer keeps the plain message)", "verifies: REQ-OPS-005 (tests/unit/crypto-sign-verify.test.ts: stored-key hmacVerify 404 names the readings, body kept; the login's 404 keeps its message)", "verifies: REQ-OPS-018, REQ-OPS-019 (tests/unit/random-kdf-otp-docs.node.test.ts) and REQ-OPS-001, REQ-OPS-005, REQ-OPS-015 (tests/unit/cipher-docs.node.test.ts): the TSDoc sentence of kdf, otpGenerate, hmac and hmacVerify", "live: tests/integration/random-kdf-otp.test.ts, tests/integration/crypto.test.ts, tests/integration/signatures.test.ts (local virtual HEM run 20261208T153054Z, both policy legs: integration 172/172 and disposable 42 passed, 2 skipped, per leg; the hmac 406 and hmacVerify 404 on an AES key and the kdf and OTP 400 carry the new messages)"]
  notes: >-
    Implemented as the approved impact analysis (2026-12-08, with OTP):
    module-private KDF_400, HMAC_406, HMAC_406_AGREED, HMAC_VERIFY_404 and
    OTP_400 in src/api/crypto.ts; a guard in kdf, hmac (constant chosen by
    `peer`), hmacVerify (stored-key mode only) and invokeOtp re-messages only
    the expected class and status whose `operation` is the call's own spec
    name, through `copyError` (class, status, operation, body, cause kept;
    the old message stays as the prefix). src/api/verify.ts unchanged. TSDoc
    of hmac, hmacVerify, kdf and otpGenerate gains one sentence each.
    Six REQs edited (OPS-018 r4, OPS-001 r6, OPS-015 r7, OPS-005 r8, OPS-019
    r4, OPS-020 r4): the approved criterion, status needs-reverify,
    "Re-approved: user decision 2026-12-08 (impact analysis of
    STEP-M4B-030, approved with OTP)" in the Rationale; the new boxes stay
    open until the live run. Unit: the four crypto files 550 → 567 tests
    (17 new cases), plus 2 new cases in cipher-docs and 2 strings in
    random-kdf-otp-docs; `npm run build` then `npm run check` green on
    2026-12-08 (183 files, 7327 passed, 2 skipped), surface snapshot
    unchanged. Live assertions, passed on the local virtual HEM (run
    20261208T153054Z, both legs): random-kdf-otp.test.ts
    (the SHA3-256 kdf 400 and the SHA2-256 OTP 400 also assert the message),
    crypto.test.ts (hmac on the AES key: 406 and the stored-key message),
    signatures.test.ts (the unknown-KID 404 message; a new EHEMTEST AES key,
    cleaned up by TestKeys: hmacVerify 404 and the key-type message).
    CHANGELOG bullet appended to `### Fixes from the physical run (milestone
    M4B)` of the 1.0.0 entry. The six new criteria ticked with that run
    and the unit tests; the six REQs back to verified (§4.3), revisions
    OPS-018 r5, OPS-001 r7, OPS-015 r8, OPS-005 r9, OPS-019 r5, OPS-020 r5.
reopened: []
cancelled: null
---

**Goal:** A caller who runs `crypto.kdf`, `crypto.hmac` or `crypto.hmacVerify` with a stored key of the wrong type gets an error whose message says so, instead of a bare status: the class, status and body stay as they are, only the message names the readings the contract gives that status for that call.

**Notes:**
- Reported by the first consumer (the Open Mercato key-provider driver,
  from its run of 2026-12-05) during STEP-M4B-010: `crypto.kdf` on a key
  that is not an HMAC `SHA2-*` key raised `HemBadRequestError` with the message
  `crypto.kdf: HTTP 400 (bad request)` and nothing else. The 400 is per
  contract — "From the operation (audit FAILED): the key is not an HMAC
  `SHA2-256` / `SHA2-384` / `SHA2-512` key" [OAS] 6822-6829 — so this is
  not a behaviour defect, but the message does not identify the cause the
  way the re-messaged statuses of `crypto.ecdh` (403), `hpkeSeal` (403),
  `hpkeOpen` (403 / 406) and TOTP (409) do (REQ-API-002: an error that
  identifies its cause). Not blocking; no behaviour changes.
- The same gap, with the status the contract gives each route:
  - `crypto.kdf` — **400**. Every field cause in the 400 list is already
    refused before sending (`HemValidationError`, REQ-OPS-018 second
    criterion), so after the library's checks the device's 400 is the key
    type: not an HMAC `SHA2-256` / `SHA2-384` / `SHA2-512` key — a `SHA3-*`,
    `SHA1`, AES or asymmetric key — or a request the dispatcher refused
    (JSON over 128 structural tokens, an `Origin` over 256 characters)
    [OAS] 6822-6829.
  - `crypto.hmac` — **406**, not 400: every failure of `hmac/hash` is 406
    [OAS] 5405-5410 (REQ-OPS-001 rationale, [OAS] 5348-5351). Without a
    `peer` (stored-key mode, REQ-OPS-001) the message names an unknown key
    or a repository that is not ready, and a stored key that is not an HMAC
    key (`SHA1`, AES, asymmetric). With a `peer` (agreed-key mode,
    REQ-OPS-015) it names a `kid` that is not an ECDH private key, an
    `ext_kid` that is not found, has no ECDH or is on another curve, a peer
    key of the wrong length or not a valid point, and an ECDH failure.
  - `crypto.hmacVerify` — **404** in the stored-key mode: an unknown key, a
    repository that is not ready or read error, or a symmetric key that is
    not an HMAC key (AES, `SHA1`) [OAS] 5542-5546; a message reading only
    "not found" misleads for an AES key. An asymmetric key is
    `verified: false` per the contract (difference D-10, settled on the
    unit in STEP-M4B-010), so the message does not name it.
  - Not included: the OTP calls' 400 for a key that is not `SHA1`
    ([OAS] 5682-5690, the key-type reading at 5689) has the same shape;
    it is offered to the user in the impact analysis below and added only
    if the user agrees.
- Place: `src/api/crypto.ts`, the bindings `kdf` (`CRYPTO_KDF`), `hmac`
  (`CRYPTO_HMAC`) and `hmacVerify` (`CRYPTO_HMAC_VERIFY`, through
  `invokeVerify`). Each wraps its `invoke` in the pattern the file already
  uses for `ecdh` and `hpkeSeal`: re-message only when the error is the
  expected class with the expected status **and** `error.operation` is the
  call's own spec name, so a 400 / 404 / 406 of the login the call ran
  keeps its own message;
  ``copyError(error, {}, `${error.message}: ${MEANING}`)`` keeps class,
  status, operation, body and cause. One constant per message
  (`KDF_400`, `HMAC_406`, `HMAC_406_AGREED`, `HMAC_VERIFY_404`) next to
  `RAW_ECDH_403`, each citing its OAS lines. `crypto.kdf` is `sensitive`:
  the re-message adds text only, never the request or reply body
  (REQ-API-009). The TSDoc of the three calls already states these meanings
  ([OAS] lines as above); it gains one sentence: the message names them.
- Pattern considered and not chosen: the `explainStatus` table of
  `src/api/auth.ts` (used by storage, logger and the approval calls); the
  `copyError` pattern is chosen to match the other re-messaged crypto
  statuses (`ecdh` 403, `hpkeSeal` 403, `hpkeOpen` 403 / 406, TOTP 409) in
  the same file.
- REQs (§6.1 change, so **first** a §6.2 impact analysis, then **stop**
  for the user's approval before any REQ edit or code): a new criterion on
  REQ-OPS-018 ("a device 400 of `crypto.kdf`, not of the login it ran,
  keeps `HemBadRequestError`, its status and body, and its message names
  the key-type reading [OAS] 6822-6829"), on REQ-OPS-001 (the stored-key
  406 message of `crypto.hmac` names the stored-key readings,
  [OAS] 5405-5410), on REQ-OPS-015 (the agreed-key 406 message of
  `crypto.hmac`, with a `peer`, names the agreed-key readings,
  [OAS] 5405-5410) and on REQ-OPS-005 (the stored-key 404 message names
  the key-type reading, [OAS] 5542-5546), as REQ-OPS-010, REQ-OPS-019 and
  REQ-OPS-023 already carry for their re-messaged statuses. The four REQs
  go to `needs-reverify` with a revision bump. REQ-API-002 is unchanged:
  its class per status already holds, the wording is carried by the new
  criteria, and it is listed here for the code tag only. No done step
  that implements them is reopened (among them STEP-M1A-180,
  STEP-M2A-020, STEP-M2A-040, STEP-M4A-140, STEP-M4A-150, STEP-M4A-170);
  this step carries the rework.
- Public surface: unchanged. Messages are not part of the frozen snapshot
  `tests/surface/public-api-1.0.0.txt` (exported declarations only); no
  class, status or field changes, so no migration-notes item (REQ-API-015,
  REQ-API-016). Release: the surface rule does not by itself require a
  further candidate; whether these fixes reach 1.0.0 through a
  `1.0.0-rc.2` is the user's decision at STEP-M4B-020 (proposal: yes, with
  STEP-M4B-040, so that 1.0.0 is not the first build carrying them —
  REQ-BUILD-006, user rules 2026-10-28).
- CHANGELOG target: `CHANGELOG.md` has no `Unreleased` heading; the 1.0.0
  entry (`## 1.0.0 — release candidate 1.0.0-rc.1 (2026-11-30)`) is the
  unreleased one, so it is the `Unreleased` list STEP-M4B-010's DoD names.
  This fix is one bullet ("**Changed — the key-type reading in the
  messages of `crypto.kdf`, `crypto.hmac` and `crypto.hmacVerify`**") in a
  subsection `### Fixes from the physical run (milestone M4B)` of that
  entry, after the `### Firmware 1.3.1 (milestone M4)` list and before
  `### Milestone M3, the full specification`; whichever of STEP-M4B-030,
  STEP-M4B-040 and STEP-M4B-050 lands first creates the subsection.
- Tests (unit, no device):
  - `tests/unit/crypto-random-kdf-otp.test.ts` (REQ-OPS-018) — a 400 of
    the kdf route keeps `HemBadRequestError`, status 400 and operation
    `crypto.kdf`, and its message names the key type; a 400 of the login
    the call ran keeps its own message; a 404 / 406 / 409 keep theirs; the
    message carries no `okm`.
  - `tests/unit/crypto.test.ts` (REQ-OPS-001) — a 406 of `crypto.hmac`
    without `peer` names the stored-key readings; a 406 of the login keeps
    its own.
  - `tests/unit/crypto-ecdh.test.ts` (REQ-OPS-015) — a 406 of
    `crypto.hmac` with a `peer` (`extKid` and `pubkey`) names the
    agreed-key readings and not the stored-key ones.
  - `tests/unit/crypto-sign-verify.test.ts` (REQ-OPS-005) — a 404 of
    `crypto.hmacVerify` names the key-type reading; a 404 of the login
    keeps its own.
  - The TSDoc sentence is held by `tests/unit/operation-docs.node.test.ts`
    where that test covers crypto.
- Live (local virtual HEM only, `npm run live:local`, both policy legs; never
  the physical unit or a hosted playground module): the existing
  `SHA3-256` key 400 in `tests/integration/random-kdf-otp.test.ts` also
  asserts the message; `tests/integration/crypto.test.ts` adds an `hmac`
  on an AES key (406, stored-key message); `tests/integration/signatures.test.ts`
  adds an `hmacVerify` on an AES key (404, message). Size S.

**Definition of done**
- [x] Impact analysis presented and approved by the user (including the OTP choice); the approved criteria added to REQ-OPS-018, REQ-OPS-001, REQ-OPS-015 and REQ-OPS-005 with their revisions bumped. — approved 2026-12-08 with OTP; REQ-OPS-019 and REQ-OPS-020 edited as well.
- [x] `crypto.kdf` 400, `crypto.hmac` 406 (stored-key and agreed-key readings) and `crypto.hmacVerify` 404 of the call's own route carry the contract's readings in the message; class, status, operation and body unchanged; a login's error keeps its message; unit tests tagged `verifies:` pass. — plus the OTP 400 (approved option); see the evidence.
- [x] The live assertions pass on a fresh local virtual HEM, both policy legs, run quoted in the evidence.
- [x] `npm run check` green with the surface unchanged; TSDoc updated; the CHANGELOG bullet in `### Fixes from the physical run (milestone M4B)` of the 1.0.0 entry, as named in the notes. — 2026-12-08: 183 files, 7327 passed, 2 skipped.
- [x] The new criteria ticked with their evidence; trace matrix regenerated.
