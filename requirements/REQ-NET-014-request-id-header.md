---
id: REQ-NET-014
title: Caller-supplied request ID sent as X-Request-ID
status: approved
priority: should
revision: 1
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
operation's request and on its retry after a re-login (REQ-AUTH-008), but
not on a token acquisition, which several calls may share
(REQ-AUTH-013), and never to the cloud relays. Without an ID no header is
sent (REQ-NET-009). The library does not return the echo: a browser cannot
read it, since the device sends no `Access-Control-Expose-Headers`
[OAS] 194, and a 414 or 405 carries none [OAS] 135. The header is in the
preflight list on both builds [OAS] 197. Introduced in M4 (user decision
2026-11-29).

**Acceptance criteria:**
- [ ] `CallOptions` has an optional `requestId`; with a valid value the
      operation's request carries `X-Request-ID` with exactly that value
      (unit test, recorded headers).
- [ ] The retry after a 401 and re-login carries the same value; the token
      acquisition requests and requests to the cloud relays carry none.
- [ ] An empty value, one of 65 characters and one with a character outside
      `[A-Za-z0-9._-]` (a space, `/`, a non-ASCII letter) each raise
      `HemValidationError` with zero `fetch` calls; 1 and 64 characters are
      sent.
- [ ] Without `requestId` no request carries `X-Request-ID`.
- [ ] Live on the local virtual HEM: a call with a request ID succeeds, and
      whether the reply echoes it is recorded in
      `docs/FW-1.3.1-DIFFERENCES.md`.
- [ ] The TSDoc of `requestId` states the format, that the value is sent
      in clear and must carry no secret, and that browsers cannot read the
      echo.
