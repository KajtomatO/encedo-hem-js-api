---
id: STEP-M4A-260
title: "Transport 1.3.1: node:https kept, X-Request-ID, header allow-list, TLS and keep-alive/DoS idle documentation"
milestone: M4A
implements: ["REQ-NET-001", "REQ-NET-003", "REQ-NET-006", "REQ-NET-009", "REQ-NET-011", "REQ-NET-013", "REQ-NET-014", "REQ-BUILD-003"]
traces:
  architecture: ["ARCHITECTURE.md#7-transport", "ARCHITECTURE.md#3-component-overview", "ARCHITECTURE.md#1-decisions-fixed"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: []
  tests: []
  notes: null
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
- [ ] Transport rationale rewritten; `X-Request-ID` supported and validated; allow-list and CORS docs updated; expired-certificate unit test.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
