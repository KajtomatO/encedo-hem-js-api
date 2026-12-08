---
id: REQ-OPS-020
title: HOTP and TOTP code checked on the device
status: verified
priority: must
revision: 5
source: user decision 2026-11-29 (every non-DIAG 1.3.1 operation bound); ref/api/hem-api-1.3.1.yaml (OAS 5572-5733, 5578-5583, 5682-5690, 11856-11886); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-OPS-019", "REQ-OPS-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# HOTP and TOTP code checked on the device

The library SHALL provide a call for `POST /api/crypto/hmac/otp` with `code`
that reports whether a HOTP or TOTP code matches inside a window and, when
it does, the matching step.

- **Inputs:** those of REQ-OPS-019, plus `code` (exactly `digits` decimal
  digits) and `window` 0..10 (default 1): TOTP checks steps T - window
  (not below 0) to T + window, HOTP counters `counter` to
  `counter + window` [OAS] 11856-11866.
- **Reply:** `verified`, and `step` only when `verified` is `true`
  [OAS] 11868-11886.

**Rationale:** The device keeps no replay state: the host must store the
returned step and refuse a step not larger than the last accepted one, and
resynchronise the HOTP counter [OAS] 5578-5583, 11880-11886. The library
stores nothing (REQ-API-009), so this is the caller's duty and the TSDoc
says so. The result is `{ verified, step? }`: a bare boolean would lose the
step the caller has to store. `verified` is read as REQ-OPS-004 defines; a
`true` without a step, or with a step outside the window, is a protocol
error ([C-SDK] checks the same) — Claude's proposal, on the STEP-M4A-290
review list for the user. `window` is sent only when given. Introduced in
M4. Approved: user decision 2026-11-29 (standing approval).
Revision 4 (M4B, STEP-M4B-030): a new criterion — the 400 message of
REQ-OPS-019 holds for a check too; class, status and body are unchanged.
Re-approved: user decision 2026-12-08 (impact analysis of STEP-M4B-030,
approved with OTP).

**Acceptance criteria:**
- [x] The body is REQ-OPS-019's plus `code` and `window` when given; the
      result is `{ verified: boolean, step?: number }` with `step` present
      exactly when `verified` is `true`. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (`window` sent only when given; `{ verified: false }` carries no `step`) and `tests/unit/conformance.test.ts`.
- [x] REQ-OPS-019's input rules apply, and a code that is not exactly
      `digits` decimal digits or a `window` that is not an integer in
      0..10 raises `HemValidationError` with zero `fetch` calls. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (15 refusals with zero requests) and the `window` / `code` boundaries in `tests/unit/conformance.test.ts`.
- [x] `verified` follows REQ-OPS-004; a `true` without a step, or with a
      step outside the window, raises `HemProtocolError`. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (8 malformed replies, window edges for TOTP and HOTP, step 0 clamp, 400 / 404 / 406 / 409 never false) and the verify-operations block of `tests/unit/conformance.test.ts`.
- [x] The TSDoc states that the caller must keep the last accepted step and
      refuse replays. — STEP-M4A-170 (2026-11-29): `tests/unit/random-kdf-otp-docs.node.test.ts`.
- [x] Live on the local virtual HEM: a HOTP code from REQ-OPS-019 for
      counter c verifies as `true` with step c; the code for c + 1 checked
      at c verifies as `false` with `window: 0` and as `true` with step
      c + 1 with `window: 1`; a wrong code gives `false`. — STEP-M4A-170 (2026-11-29): `tests/integration/random-kdf-otp.test.ts` (c true / c; c + 1 at c false with window 0, true / c + 1 with window 1; a wrong code false; the same code verifies again — no replay state), run 20261129T133248Z, hem-playground f475f49, both policy legs.
- [x] (M4B) a TOTP code verifies as `true` on the physical 1.3.1 device. —
      STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/random-kdf-otp.test.ts`): TOTP codes for the times
      59, 1111111109 and 1234567890 on a derived `SHA1` key, equal to RFC 6238
      computed locally, verified `true`. Attended run 2026-12-07
      (`tests/attended/short-gaps-m4.test.ts`, gap-totp): a code computed on
      the device clock (REQ-OPS-019) verified without `time`, `verified:
      true` with step 59888668.
- [x] A 400 of the OTP route keeps `HemBadRequestError` with its status,
      operation and body, and its message names a stored key that is not a
      `SHA1` key; a 400 of the login keeps its own message; the message
      carries no code [OAS] 5682-5690. — closed by STEP-M4B-030 (2026-12-08): unit `tests/unit/crypto-random-kdf-otp.test.ts`; live `tests/integration/random-kdf-otp.test.ts` (local virtual HEM run 20261208T153054Z, both policy legs).
