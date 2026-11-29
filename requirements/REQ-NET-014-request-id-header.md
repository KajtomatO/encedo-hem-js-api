---
id: REQ-NET-014
title: Caller-supplied request ID sent as X-Request-ID
status: approved
priority: should
revision: 2
source: user decision 2026-11-29 (standing approval; optional caller-supplied X-Request-ID is in — a decision taken by Claude under that approval); ref/api/hem-api-1.3.1.yaml (OAS 111 X-Request-ID, 135 not on 414 / 405, 194 no Expose-Headers, 197 preflight, 331 echo)
depends_on: ["REQ-NET-009", "REQ-API-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#7-transport", "ARCHITECTURE.md#4-public-api--conventions"]
---

# Caller-supplied request ID sent as X-Request-ID

When a call is given a request ID that is 1 to 64 characters of
`[A-Za-z0-9._-]`, the client SHOULD send it as the `X-Request-ID` header on
that call's own device requests, and refuse any other value with
`HemValidationError` before sending.

**Rationale:** Firmware 1.3.1 accepts an optional `X-Request-ID` of 1..64
characters of `[A-Za-z0-9._-]` and echoes it in the reply; an invalid value
is ignored, not echoed [OAS] 111, 331. A caller that correlates its own
logs, or a proxy's, with device calls needs a way to set it. A value the
device would silently ignore is refused on the client side instead, so a
typo is not lost without trace. The ID belongs to one call: it goes on the
operation's request and on its retry after a re-login (REQ-AUTH-008), and
on the device requests of a mobile approval (`ext/request`, `ext/token`),
which belong to that one call, but not on a login, which several
concurrent calls may share (REQ-AUTH-013), and never to the cloud relays. Without an ID no header is
sent (REQ-NET-009). The library does not return the echo: a browser cannot
read it, since the device sends no `Access-Control-Expose-Headers`
[OAS] 194, and a 414 or 405 carries none [OAS] 135. The header is in the
preflight list on both builds [OAS] 197. Introduced in M4 (user decision
2026-11-29).

**Acceptance criteria:**
- [x] `CallOptions` has an optional `requestId`; with a valid value the
      operation's request carries `X-Request-ID` with exactly that value
      (unit test, recorded headers). — STEP-M4A-260 (2026-11-30):
      `tests/unit/conformance.test.ts` ("request ID", every operation of
      `ALL_OPERATIONS`), `tests/unit/transport.test.ts`,
      `tests/unit/node-transport.node.test.ts` (on the wire).
- [x] The retry after a 401 and re-login carries the same value; the token
      acquisition requests (the logins, which calls share) and requests to
      the cloud relays carry none. — STEP-M4A-260 (2026-11-30):
      `tests/unit/request-id.test.ts` (the repeat after a 401, the logins,
      the check-in of a clock recovery, the check-in and approval relays
      receive only `signal`; `auth.login` sends none; the approval calls'
      `ext/request` and `ext/token`, requests of that call alone, carry
      it); `tests/unit/conformance.test.ts` (no login of any operation
      carries it).
- [x] An empty value, one of 65 characters and one with a character outside
      `[A-Za-z0-9._-]` (a space, `/`, a non-ASCII letter) each raise
      `HemValidationError` with zero `fetch` calls; 1 and 64 characters are
      sent. — STEP-M4A-260 (2026-11-30): `tests/unit/transport.test.ts`
      (also a line break, a number, `null`), `tests/unit/request-id.test.ts`
      (before the login an operation needs; before any relay or device
      request of `auth.beginApproval`, `auth.pollApproval` and
      `auth.beginPairing`; `system.health` and the uploads raise it rather
      than report it), `tests/unit/conformance.test.ts` (every operation,
      zero requests).
- [x] Without `requestId` no request carries `X-Request-ID`. —
      STEP-M4A-260 (2026-11-30): `tests/unit/conformance.test.ts` ("every
      operation", every request of each call), `tests/unit/transport.test.ts`.
- [x] Live on the local virtual HEM: a call with a request ID succeeds, and
      whether the reply echoes it is recorded in
      `docs/FW-1.3.1-DIFFERENCES.md`. — STEP-M4A-260 (2026-11-30):
      `tests/integration/transport.test.ts`, run 20261129T231410Z,
      hem-playground f475f49, both policy legs: three calls with IDs of 13,
      11 and 64 characters succeeded and each reply echoed its ID; the
      logins and a call without an ID sent and got none; recorded under
      "Run of STEP-M4A-260" (the echo matches OAS 331, so no new row).
- [x] The TSDoc of `requestId` states the format, that the value is sent
      in clear and must carry no secret, and that browsers cannot read the
      echo. — STEP-M4A-260 (2026-11-30): `CallOptions.requestId`
      (`src/transport/transport.ts`); `tests/unit/transport-docs.node.test.ts`
      reads it from the emitted declarations.
