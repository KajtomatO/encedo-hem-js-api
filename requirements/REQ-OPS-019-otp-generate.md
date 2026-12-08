---
id: REQ-OPS-019
title: HOTP and TOTP code computed on the device
status: verified
priority: must
revision: 5
source: user decision 2026-11-29 (every non-DIAG 1.3.1 operation bound); ref/api/hem-api-1.3.1.yaml (OAS 441, 5572-5733, 5578-5583, 5682-5713, 11808-11886); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-009", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# HOTP and TOTP code computed on the device

The library SHALL provide a call for `POST /api/crypto/hmac/otp` without
`code` that returns a HOTP or TOTP code computed from a stored `SHA1` key,
together with the step the device used.

- **Inputs** [OAS] 11808-11866: `mode` `TOTP` or `HOTP`; `digits` 6 or 8
  (default 6); for TOTP `period` 15..300 seconds (default 30) and `time`
  0..2^53-1 (absent: the device clock, which must be set, else 409); for
  HOTP `counter` 0..2^53-1, required.
- **Reply:** `{code, step}` — the code with leading zeros and the TOTP step
  or HOTP counter used [OAS] 11868-11886.

**Rationale:** HOTP (RFC 4226) and TOTP (RFC 6238) with a seed that never
leaves the device [OAS] 5578-5583; new in 1.3.1 with the key type `SHA1`
[OAS] 441 (the key comes from key creation, KEY area). The library sends
`time` and `counter` as integers: the reference truncates a fraction, the
virtual HEM refuses it [C-SDK]. The reply is checked — the code must be
exactly `digits` decimal digits, and `step` must equal the counter (HOTP)
or floor(time / period) (TOTP with `time`) — because [C-SDK] found that the
1.3.1 firmware may print a step above 2^31-1 wrongly; this check is
Claude's proposal, on the STEP-M4A-290 review list for the user. A 409 for
TOTP without `time` gets a message naming the unset device clock and the
remedies (check-in, or pass `time`). Statuses: 400 for field errors and a
key that is not `SHA1`, 404 for an unknown key, 406 for an HMAC failure,
409 for a device state or the unset clock [OAS] 5682-5713. A code is a
credential (REQ-API-009). Introduced in M4. Approved: user decision 2026-11-29 (standing approval).
Revision 4 (M4B, STEP-M4B-030): a new criterion — the message of the route's
400 names the key-type reading, since every field cause is refused before
sending; class, status and body are unchanged. Re-approved: user decision
2026-12-08 (impact analysis of STEP-M4B-030, approved with OTP).

**Acceptance criteria:**
- [x] The body is `{kid, mode}` plus `digits`, `period` and `time` (TOTP) or
      `counter` (HOTP) as given; the scope used is `keymgmt:use:<kid>`; the
      result is `{ code: string, step: number }`. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (RFC 4226 counters 0..9 and the six RFC 6238 SHA-1 vectors computed by a fake device from the fields sent; TOTP on the device clock sends `{kid, mode}`) and `tests/unit/conformance.test.ts`.
- [x] A mode other than `TOTP` / `HOTP`; `digits` other than 6 / 8; a
      `period` outside 15..300 or with HOTP; a `time` or `counter` that is
      not an integer in 0..2^53-1; `time` with HOTP; `counter` with TOTP; or
      HOTP without `counter` raises `HemValidationError` with zero `fetch`
      calls. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (21 refusals with zero requests; boundaries in `tests/unit/conformance.test.ts`).
- [x] A reply whose code is not exactly `digits` decimal digits, or whose
      step differs from the counter (HOTP) or from floor(time / period)
      (TOTP with `time`), raises `HemProtocolError` that does not carry the
      code. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (11 HOTP reply cases incl. the step 2^31 - 1 for the counter 2^31; TOTP with `time` checked, on the device clock not).
- [x] A 409 to a TOTP request without `time` raises `HemDeviceStateError`
      whose message names the unset device clock. — STEP-M4A-170 (2026-11-29): `tests/unit/crypto-random-kdf-otp.test.ts` (the message names the device clock, `system.checkin()` and `time`; not for TOTP with `time`, HOTP or a 409 of the login).
- [x] Live on the local virtual HEM with a created `SHA1` key: HOTP codes
      for counters 0, 1 and 2 are 6 digits, equal for equal counters and
      returned with their counter as step; TOTP with `time` T and T + 30
      gives steps that differ by 1; 8-digit codes have 8 digits; an HMAC
      `SHA2-256` key raises `HemBadRequestError`. (No known-answer vector:
      the seed never leaves the device.) — STEP-M4A-170 (2026-11-29): `tests/integration/random-kdf-otp.test.ts` (HOTP 0 / 1 / 2 six digits, stable, step = counter; TOTP T and T + 30 one step apart; 8 digits; SHA2-256 key 400; also RFC 4226 / 6238 byte-exact on a derived SHA1 key), run 20261129T133248Z, hem-playground f475f49, both policy legs.
- [x] (M4B) a TOTP code computed without `time` on the physical 1.3.1
      device after a check-in, verified through REQ-OPS-020. — STEP-M4B-010,
      attended run 2026-12-07 (`tests/attended/short-gaps-m4.test.ts`,
      gap-totp): the clock set by the client's automatic check-in after the
      restart earlier that day, host − device 1 s (rounded) at
      2026-12-07T16:14:21Z; on a created `SHA1` key, TOTP without `time`
      (the device clock, [OAS] 11845-11847) gave step 59888668, equal to the
      step bracketed by the status reads and to the host's step, and the
      same code as the call with `time` = step × 30; verified without `time`
      through REQ-OPS-020.
- [x] A 400 of the OTP route keeps `HemBadRequestError` with its status,
      operation and body, and its message names a stored key that is not a
      `SHA1` key; a 400 of the login keeps its own message; the message
      carries no code [OAS] 5682-5690. — closed by STEP-M4B-030 (2026-12-08): unit `tests/unit/crypto-random-kdf-otp.test.ts`, `tests/unit/random-kdf-otp-docs.node.test.ts`; live `tests/integration/random-kdf-otp.test.ts`, a SHA2-256 key gives 400 (local virtual HEM run 20261208T153054Z, both policy legs).
