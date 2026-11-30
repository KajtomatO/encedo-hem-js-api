---
id: STEP-M4A-260
title: "Transport 1.3.1: node:https kept, X-Request-ID, header allow-list, TLS and keep-alive/DoS idle documentation"
milestone: M4A
implements: ["REQ-NET-001", "REQ-NET-003", "REQ-NET-006", "REQ-NET-009", "REQ-NET-011", "REQ-NET-013", "REQ-NET-014", "REQ-BUILD-003"]
traces:
  architecture: ["ARCHITECTURE.md#7-transport", "ARCHITECTURE.md#3-component-overview", "ARCHITECTURE.md#1-decisions-fixed"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: ["a678ade", "27eb8fa", "467aefb", "dfb5882", "806f0a9", "fceb4b0"]
  tests: ["verifies: REQ-NET-014 (tests/unit/transport.test.ts, tests/unit/request-id.test.ts (also the relay-first calls, health and the uploads), tests/unit/conformance.test.ts, tests/unit/node-transport.node.test.ts, tests/unit/transport-docs.node.test.ts, tests/unit/readme.node.test.ts, tests/integration/transport.test.ts)", "verifies: REQ-NET-009 (tests/unit/conformance.test.ts, tests/unit/transport.test.ts, tests/unit/node-transport.node.test.ts, tests/unit/readme.node.test.ts, tests/integration/transport.test.ts)", "verifies: REQ-NET-006 (tests/unit/node-transport.node.test.ts expired certificate, tests/unit/transport-docs.node.test.ts, tests/unit/readme.node.test.ts)", "verifies: REQ-NET-003 (tests/unit/conformance.test.ts plain HTTP, tests/unit/transport.test.ts)", "verifies: REQ-NET-011 (tests/unit/readme.node.test.ts)", "verifies: REQ-NET-013 (tests/unit/node-transport.node.test.ts, tests/unit/transport-docs.node.test.ts, tests/unit/readme.node.test.ts, tests/integration/transport.test.ts)", "verifies: REQ-NET-001, REQ-BUILD-003 (tests/unit/node-transport.node.test.ts, tests/unit/node-transport.test.ts; unchanged)", "npm run check: 180 files, 7227 passed, 2 skipped (Node 24 and Chromium), 2026-11-30", "live: npm run live:local -- --policy both, run 20261129T231410Z, PASSED (both legs: integration 26 files / 170 tests, disposable 12 files / 42 passed, 2 skipped)", "after the review fixes: npm run check: 180 files, 7235 passed, 2 skipped (Node 24 and Chromium), 2026-11-30", "after the review fixes: live run 20261129T235028Z, PASSED (both legs: integration 26 files / 170 tests, disposable 12 files / 42 passed, 2 skipped; leak check clean)"]
  notes: "Implementation: CallOptions.requestId (src/transport/transport.ts, TSDoc: format, refusal, where it goes, sent in clear / no secret, echo not returned and unreadable in a browser, OAS 111, 194, 331); validateRequestId checks 1..64 of [A-Za-z0-9._-] in Transport.send, at the start of invokeRaw (before the TLS guard and any login), in auth.login and in auth.changePassphrase (both log in before their first operation request); X-Request-ID is set only when given, on the operation request and its repeat after a 401 (the invokeRaw send closure); the session acquires tokens with the time limit only, so no login, clock-recovery check-in or relay ever carries it; the composite system calls that rebuilt their options (uploads, the check polls, wipe) pass it on. node:https kept, agent: false: module and createNodeFetch TSDoc rewritten for 1.3.1 (OAS 45-52, 298-308, 425-428; TLS 1.3 only, the two suites, failed handshake = HemUnreachableError, OAS 46, 48); client.ts fetch option docs name the header set. README: Quick start names requestId; the browser section rewritten for 1.3.1 (match rules OAS 173-182, 412 unreadable in a browser -> HemUnreachableError, the allowed headers and the unreadable echo, PNA on a PPA only, no credentials, the 2 s idle close OAS 52, 424); the TLS section gives the 1.3.1 transport reasons and the TLS 1.3 facts. Tests: conformance samples take call options; every operation of ALL_OPERATIONS is run without an ID (no request carries X-Request-ID, Content-Disposition only on uploads), with one (on the operation request, never on a login, only allowed header names) and with an invalid one (HemValidationError, zero requests); transport unit tests for the header and the refusals (empty, 65, space, slash, non-ASCII, line break, number, null; 1 and 64 and the whole alphabet sent); request-id.test.ts for the 401 repeat, per-call values, logins, clock recovery, check-in and approval relays (only signal); node-transport: on the wire exactly Host, Connection: close, Content-Length with a body and the listed names; the expired certificate under a trusted CA (tests/support/x509.ts builds ECDSA P-256 certificates in the test, no openssl) -> HemUnreachableError, requestSent false, cause CERT_HAS_EXPIRED, while a valid leaf of the same CA is reached. Surface: + CallOptions.requestId only; nothing removed, retyped or with a changed outcome, so no migration-notes item. Live (2026-11-30, run 20261129T231410Z, hem-playground f475f49f0d85c915977a7e0544720f994b75ea17, manager 171dde8, manager/sdk 612d14c, both legs PASSED, leak check clean): tests/integration/transport.test.ts — three calls with IDs of 13, 11 and 64 characters each got their ID echoed; the logins and a call without an ID sent and got none; an invalid ID refused before any request; TLS TLSv1.3 with TLS_AES_128_GCM_SHA256 and no ALPN (the proxy's, D-13 updated, run recorded in docs/FW-1.3.1-DIFFERENCES.md). Decisions (standing approval, on the STEP-M4A-290 review list): the request ID is not sent on the fresh-device status probe nor on auth.login (a token acquisition), and auth.login refuses a bad value synchronously like its scope check. Open: REQ-NET-003 box 5 (live over plain HTTP) stays open — the harness publishes no plain-HTTP port (D-15); REQ-NET-011 box 4 (live CORS on a disposable module from headless Chromium) stays open — no M4A step covers it and this step's notes put the browser cases at M4B; REQ-NET-009/011 (M4B) boxes open. REQ-NET-012 box 4 (TLS 1.3 facts in the README) is now true and tested (readme.node.test.ts) but REQ-NET-012 belongs to STEP-M4A-270, which can tick it. Trace matrix regenerated at the finalisation.\n\nFinalisation (review fixes, 2026-11-30, fceb4b0): (a) an invalid requestId reached the cloud relay first in auth.beginApproval (relay.getKey before the device request) and auth.pollApproval (relay.check; an approved reply was fetched and then dropped, a pending one resolved without error): ApprovalEngine.begin/poll and PairingEngine.begin/poll now call validateRequestId before any relay or device request. The audit of the other public calls with CallOptions found system.health folding the HemValidationError into its report (now raised up front) and the two uploads reading the body first (now checked before); every other call reaches invokeRaw first. New tests in tests/unit/request-id.test.ts: invalid IDs on beginApproval, pollApproval, beginPairing, health, uploadFirmware, uploadDashboard -> HemValidationError, zero relay calls, zero device requests. (b) The rule for the approval calls is now stated: the ID goes on every device request of that one call (ext/request and ext/token included, test added for the pollApproval redeem), not on a login, which concurrent calls share (REQ-AUTH-013); TSDoc of CallOptions.requestId, CHANGELOG, REQ-NET-014 rationale and box 2/3 evidence updated; on the STEP-M4A-290 review list (the alternative is to strip it from both approval requests). (c) D-13: \"no ALPN\" removed from the reference column, the OAS says nothing about ALPN (open for M4B); the observed ALPN stays in the observation column. Surface unchanged. Unit: npm run check 180 files, 7235 passed, 2 skipped. Live: run 20261129T235028Z, same command and pin (hem-playground f475f49f0d85c915977a7e0544720f994b75ea17, manager 171dde8, manager/sdk 612d14c), PASSED on both legs (none, all): integration 26 files, 170 passed; disposable 12 files, 42 passed, 2 skipped; leak check clean."
reopened: []
cancelled: null
---

**Goal:** The Node transport stays on `node:https` with one connection per request, with its rationale rewritten for 1.3.1; a caller can send a validated `X-Request-ID`; the header allow-list, CORS, TLS and idle-limit facts of 1.3.1 are documented; the expired-certificate case is a unit test.

**Notes:**
- Decision taken under the standing approval (user decision 2026-11-29;
  decided by Claude): keep `node:https`, `agent: false`, although header
  names are case-insensitive and keep-alive is honoured on 1.3.1
  ([OAS] 51, 298-319, 425-428 — quirks 18/19 become history): it reports
  `requestSent` (REQ-API-013) and is the custom-CA path
  (`createNodeFetch({ ca })`). Rationale of REQ-NET-013 and REQ-NET-001
  rewritten.
- `X-Request-ID` (REQ-NET-014, [OAS] 111, 197): optional
  `CallOptions.requestId`, 1..64 `[A-Za-z0-9._-]`, validated locally, sent
  only when given; the header allow-list (REQ-NET-009) grows to
  `Content-Type`, `Authorization`, `X-Request-ID` (+ `Content-Disposition`
  on PPA uploads), within the device's preflight [OAS] 168-202, 418-420;
  a 412 no longer echoes the origin, so a browser cannot read it
  [OAS] 180-183 (REQ-NET-011 docs). REQ-NET-003: the HTTPS guard of key,
  crypto and key-attestation calls ([OAS] 289-296). DoS / idle limits
  [OAS] 52, 424 documented.
- `src/transport/node-https.ts` (comments), `src/transport/transport.ts`
  (allow-list, header), `src/client.ts` (options docs); REQ-BUILD-003: no
  API outside both platforms.
- REQ-NET-006: a local HTTPS server with an expired certificate whose
  issuer is trusted (generated in the test) → the documented class (the
  carried M1B case, now a unit test).
- Unit: header set per call, request-id validation, expired-certificate
  classification. Live (integration): the request id is echoed by the
  module; the negotiated TLS version is recorded.
- `(M4B)`: the browser preflight and allow-list cases (REQ-NET-009, 011),
  the unit's TLS details (REQ-NET-012). Size M.

**Definition of done**
- [x] Transport rationale rewritten; `X-Request-ID` supported and validated; allow-list and CORS docs updated; expired-certificate unit test.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
