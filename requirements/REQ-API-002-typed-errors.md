---
id: REQ-API-002
title: Typed errors that identify the cause of a failure
status: verified
priority: must
revision: 11
source: start_point G14; ARCHITECTURE.md §4; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 334-358 status table, 434-435 status clean-up, 157-166 busy, 4627-4630, 5114-5118, 6541-6546)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions"]
---

# Typed errors that identify the cause of a failure

Every failure of a public operation SHALL be reported as an instance of an
exported error class that identifies its cause, with distinct classes for at
least: bad request (400), unauthenticated (401), forbidden (403), not found
(404), operation failed (406), device state conflict (409), origin rejected
(412), payload too large (413), TLS required (418), device remotely locked
(503), device error (500 and any other unexpected status), timeout, and
device unreachable.

**Rationale:** A consumer such as a key provider has to react differently to
a wrong credential, a missing key, a busy device and a dead network; it can
only do that if the library tells them apart. Firmware 1.3.1 cleaned up its
status codes — "not found -> 404, device state -> 409, wrong JSON type of a
known field -> 400" [OAS] 434-435 — and gives each code one meaning
[OAS] 334-358:

- 404 is now "path not found" *and* "object (KID / key / log file) not
  found" [OAS] 346; under 1.2.2 a missing key was 406 and a 404 fell into
  the device-error class. 404 therefore gets its own class.
- 406 is narrowed to "operation failed" (flash write, crypto failure,
  upload ended early, `ext/token` verification, CBC padding) [OAS] 348.
- 409 is every state conflict: not / already initialised, busy (a software
  install or the post-init disk format makes every `/api/` endpoint except
  `GET /api/system/status` and `GET /api/system/version` answer 409,
  [OAS] 157-166), FLS, key already exists, read-only record, repository
  not ready or full [OAS] 349. One class with these meanings in its
  documentation; no separate busy class.
- 403 also covers policy-gated features and the RTC-not-set case of the
  `/api/auth/*` endpoints [OAS] 345 (the RTC handling itself belongs to
  the AUTH requirements).
- 503 is new: a remotely soft-bricked device (FLS 0x80, check-in action
  `B`) refuses every call except `/api/system/checkin`; `defrag/*` also
  answer 503 when the reclaim buffers cannot be allocated [OAS] 357.
- 405, 411, 414, 501 and the other codes stay in the device-error class
  with the raw status [OAS] 347, 350, 353, 356.

The not-found class extends the device-error class and the remote-lock class
extends the device-state class, so an `instanceof` check written against
0.2.1 still catches them; their new `code` values are a changed outcome that
the migration notes list (REQ-API-016). This design was chosen by Claude
under the standing approval of 2026-11-29. A 503 cannot be provoked on the
local virtual HEM or by a normal check-in, so it stays unit-tested.

Introduced in M1; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] A table-driven unit test with a substituted `fetch` shows each status
      in the list (400, 401, 403, 404, 406, 409, 412, 413, 418, 500, 503)
      mapping to its own class — STEP-M4A-020 (2026-11-29):
      `tests/unit/errors.test.ts` (eleven statuses, eleven classes).
- [x] All classes extend one exported base class that carries a stable
      `code`, the HTTP `status` when a response exists, and the name of the
      operation.
- [x] A status outside the list (for example 405, 410, 411, 414, 501) maps
      to the device-error class with the raw status preserved — STEP-M4A-020
      (2026-11-29): 405, 410, 411, 414, 501, 402, 502, 504, 302 in
      `tests/unit/errors.test.ts`.
- [x] The classes are exported from the package root and work with
      `instanceof`.
- [x] The not-found class (code `NOT_FOUND`) is a subclass of the
      device-error class and the remote-lock class a subclass of the
      device-state class; both are exported from the package root —
      STEP-M4A-020 (2026-11-29): `HemNotFoundError` (`NOT_FOUND`) and
      `HemRemoteLockError` (`REMOTE_LOCK`), `tests/unit/errors.test.ts`,
      `tests/unit/status-mapping.test.ts`.
- [x] The documentation of the 403, 404, 406, 409 and 503 classes states the
      1.3.1 meanings above ([OAS] 345-349, 357, 157-166); no TSDoc in `src/`
      still says that a device 406 means "not found" or "already exists"
      (grep recorded at STEP-M4A-270). Partial: the class documentation is
      rewritten and held by `tests/unit/error-docs.node.test.ts`
      (STEP-M4A-020, 2026-11-29); binding TSDoc of keymgmt, crypto, auth and
      storage still names 406 for those cases until their steps. STEP-M4A-100
      (2026-11-29): the TSDoc of `keys.create`, `get`, `delete`, `import`,
      `list` and `search` states the 1.3.1 meanings; `keys.update` and
      `keys.derive` follow in STEP-M4A-110 and STEP-M4A-120. STEP-M4A-110
      (2026-11-29): `keys.update` states 404, 406 and 409 for 1.3.1.
      STEP-M4A-120 (2026-11-29): `keys.derive` states 406 (an unknown or
      unsuitable parent or peer, an HKDF or storage failure) and 409 (a key
      already derived among the causes) for 1.3.1, and re-messages both.
      STEP-M4A-270 (2026-11-30): grep of `src/` for a 406 next to "not found",
      "already", "exist", "missing" or "unknown": the remaining hits are the
      1.3.1 meanings the reference gives those calls — `crypto.hmac` (every
      failure 406, OAS 5348-5351), the attestation-certificate write
      (certificate already stored, OAS 2990, 3056), `auth.redeemApproval`
      (unknown pairing, OAS 1515-1525) — and "was 406 on 1.2.2" history
      notes; none says that a device 406 means "not found" or "already
      exists" in general. The README's error section states the same
      meanings (`tests/unit/readme.node.test.ts`).
- [x] (M1B) 401, 403 and 406 are each provoked on the real device and map as
      specified — firmware 1.2.2 record, kept as history; the 1.3.1 checks
      are the two criteria below. 2026-10-09: a wrong passphrase and a
      present but invalid bearer → 401 `HemUnauthenticatedError`; an HMAC
      call with a valid `keymgmt:list` token → 403 `HemForbiddenError`; get
      and delete of a missing key, and unwrap of an altered blob → 406
      `HemOperationFailedError` (tests/integration/errors.test.ts,
      crypto.test.ts).
- [x] Live on the local virtual HEM: a wrong passphrase → 401
      `HemUnauthenticatedError` ([OAS] 818); a call with a token of another
      scope → 403 `HemForbiddenError` ([OAS] 4622-4626); get of an unknown
      KID → 404 not-found class ([OAS] 4627-4630); importing the same public
      key twice → 409 `HemDeviceStateError` ([OAS] 5114-5118); unwrap of an
      altered blob → 406 `HemOperationFailedError` ([OAS] 6541-6546).
      Partial: 401, 403 and 404 in `tests/integration/errors.test.ts`
      (STEP-M4A-020); the duplicate import 409 in
      `tests/integration/keys-m2.test.ts` (STEP-M4A-100, 2026-11-29); the
      unwrap 406 follows in STEP-M4A-150. All five — STEP-M4A-270 (2026-11-30),
      run 20261130T001006Z (hem-playground f475f49f0d85c915977a7e0544720f994b75ea17, both policy legs: integration 26 files / 170 tests, disposable 12 files / 42 passed, 2 skipped): wrong passphrase 401 `HemUnauthenticatedError`, HMAC with a
      `keymgmt:list` token 403 `HemForbiddenError`, get and delete of a
      missing key 404 `HemNotFoundError` (`tests/integration/errors.test.ts`),
      import twice 409 `HemDeviceStateError` (`keys-m2.test.ts`), unwrap of
      an altered blob 406 `HemOperationFailedError` (`crypto.test.ts`).
- [x] (M4B) the same five cases on the physical 1.3.1 device map as
      specified, and each error response is recorded with its status. —
      STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/errors.test.ts`, `keys-m2.test.ts`,
      `crypto.test.ts`): a wrong passphrase and an invalid bearer 401
      `HemUnauthenticatedError`, an HMAC with a `keymgmt:list` token 403
      `HemForbiddenError`, get and delete of a missing key 404
      `HemNotFoundError`, importing the same key twice 409
      `HemDeviceStateError`, unwrap of an altered blob 406
      `HemOperationFailedError`; the 401, 403 and 404 responses were recorded
      with their status, each with a 0-byte body.
