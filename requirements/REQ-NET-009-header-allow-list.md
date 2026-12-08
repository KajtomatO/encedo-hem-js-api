---
id: REQ-NET-009
title: Only headers the device's CORS policy allows
status: verified
priority: must
revision: 8
source: start_point §6 Q6; user decision 2026-11-29 (standing approval; optional caller-supplied X-Request-ID is in, the header allow-list grows — a decision taken by Claude under that approval); ref/api/hem-api-1.3.1.yaml (OAS 30-31 builds, 107 uploads, 111 X-Request-ID, 195-202 preflight, 418-420 CORS changes)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#7-transport"]
---

# Only headers the device's CORS policy allows

The library SHALL NOT set any request header on a device request other than
`Content-Type`, `Authorization`, `Content-Disposition` and `X-Request-ID`,
leaving aside the framing headers the HTTP layer writes itself (`Host`,
`Content-Length`, `Connection`).

**Rationale:** Firmware 1.3.1 answers every preflight with
`Access-Control-Allow-Headers: Content-Type, Authorization, X-Request-ID`,
and the PPA build adds `Content-Disposition` [OAS] 195-199; 1.3.1 dropped
`Cache-Control`, `Pragma` and `Expires` from the list [OAS] 418-420. Any
other custom header would make every browser request fail before it is
sent. `Content-Disposition` is only ever sent on uploads, which exist only
on the PPA build [OAS] 30-31, 107, so the EPA list does not matter for it.
`X-Request-ID` joins the list because the caller may now supply one for a
call (REQ-NET-014; user decision 2026-11-29). The framing headers are not
custom headers and are what REQ-NET-013 spells on Node.js. Revised in M4
for firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing
approval). Introduced in M1.

**Acceptance criteria:**
- [x] A unit test records the headers of every binding's request — every
      operation of the 1.3.1 surface — and finds only names from the list
      (and the framing headers on the Node.js transport). — STEP-M4A-260
      (2026-11-30): `tests/unit/conformance.test.ts` ("every operation",
      "request ID": every description of `ALL_OPERATIONS`, with and without
      a request ID, every request of the call including its logins);
      `tests/unit/node-transport.node.test.ts`: on the wire exactly
      `Host`, `Connection` (`close`), `Content-Length` with a body, and the
      listed names.
- [x] `Content-Type` is set only when there is a body, `Authorization` only
      on authenticated operations, `Content-Disposition` only on uploads,
      `X-Request-ID` only when the caller supplied one for the call. —
      STEP-M4A-260 (2026-11-30): `tests/unit/conformance.test.ts` (per
      operation, each rule asserted), `tests/unit/transport.test.ts`
      ("headers", "request ID").
- [x] (M1B) attended: a request from a browser page whose origin is on the
      device's allow-list passes preflight and succeeds — 2026-10-12,
      headless Chromium 153, allow-list `*`: from `https://app.example` and
      `http://localhost:8080` a login and `keys.list` (with `Authorization`,
      so preflighted) succeeded. The device answered the preflight with 204,
      echoing the origin and allowing `Authorization`. Chromium first
      requires the user's local-network-access permission for the site
      (tests/attended/browser.test.ts). Firmware 1.2.2 history.
- [x] (M4B) attended: from a browser page whose origin is on the allow-list
      of the 1.3.1 device, a login and a key list with a caller-supplied
      `X-Request-ID` pass the preflight and succeed; the preflight's
      `Access-Control-Allow-Headers` is recorded. — STEP-M4B-010, attended
      run 2026-12-07 (`tests/attended/browser-cors-m4.test.ts`, headless
      Chromium), device allow-list `*.ence.do *.encedo.com *.onchato.com
      encedo.github.io`: a page at `https://app.ence.do` logged in and
      listed the keys (3) with the caller-supplied `X-Request-ID`
      `m4b-cors.1`. The preflight from that origin: 204,
      `Access-Control-Allow-Origin` the origin echoed,
      `Access-Control-Allow-Methods` `GET, POST, DELETE, OPTIONS`,
      `Access-Control-Allow-Headers` `Content-Type, Authorization,
      X-Request-ID, Content-Disposition`, `Access-Control-Max-Age` 86400,
      `Vary: Origin`, `Access-Control-Allow-Private-Network: true`,
      `Private-Network-Access-Name: encedo-ppa`, `X-Request-ID` echoed — as
      [OAS] 195-202 describes for a PPA.
