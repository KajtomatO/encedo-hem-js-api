---
id: REQ-SYS-040
title: Audit-log key proof over a caller challenge
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (standing approval; every non-DIAG operation bound — logger key nonce named); ref/api/hem-api-1.3.1.yaml (OAS 401-402 new route, 8047-8085 operation, 8051-8062 signed message, echo and access, 8075 400, 9050-9062 `LoggerKeyNonce`, 12790-12798 `nonce`); https://github.com/KajtomatO/encedo-hem-c-api (its logger key challenge, 2.0.0)
depends_on: ["REQ-SYS-009", "REQ-API-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Audit-log key proof over a caller challenge

The library SHALL provide a call for `GET /api/logger/key/{nonce}` that
takes a caller challenge of 32 to 64 bytes and returns the audit-log key
reply in which the device signed that challenge.

- **Challenge:** sent in the path as base64url without padding (43..86
  characters) [OAS] 9050-9062; a challenge outside 32..64 bytes raises
  `HemValidationError` before sending.
- **Reply:** as REQ-SYS-009; the device echoes the challenge as standard
  base64 in `nonce` [OAS] 8051-8057, 12790-12798. A reply whose decoded
  `nonce` is not the sent challenge raises `HemProtocolError`.
- **Access:** as REQ-SYS-009 (exactly `logger:get`, both builds, 409 when
  not initialised or busy) [OAS] 8058-8062.

**Rationale:** The device nonce of `GET /api/logger/key` is chosen by the
device and can be replayed; a verifier that wants proof that the device
holds the log key now sends its own challenge, with the same convention as
the attestation nonce (REQ-SYS-036) [OAS] 7996-7998, 8051-8057. The device
answers an invalid challenge with 400 after its token checks [OAS] 8058-8062,
8075, so the library validates first. The [C-SDK] binds the same route and
recorded 32- and 64-byte challenges echoed exactly on the virtual HEM.
Introduced in M4.

**Acceptance criteria:**
- [x] Unit (substituted `fetch`): 32- and 64-byte challenges are sent as
      43- and 86-character base64url segments without padding; 31 and 65
      bytes raise `HemValidationError` with no request — STEP-M4A-210 (2026-11-29):
      `logger.keyChallenge`, `tests/unit/logger.test.ts`,
      `tests/unit/conformance.test.ts`.
- [x] Unit: a reply echoing another nonce raises `HemProtocolError`; a
      matching reply returns `{ key, nonce, nonceSigned }` with the
      challenge as `nonce` — STEP-M4A-210 (2026-11-29): `tests/unit/logger.test.ts`.
- [x] The TSDoc states the purpose (challenge-response) and points at the
      local check of REQ-SYS-041 — STEP-M4A-210 (2026-11-29):
      `tests/unit/logger-storage-docs.node.test.ts`.
- [x] Live on the local virtual HEM: 32- and 64-byte challenges are echoed
      and their proofs verify with REQ-SYS-041 — STEP-M4A-210 (2026-11-29), run 20261129T170349Z, both legs: random
      challenges echoed exactly, proofs valid, the key that of
      `logger.key` (`tests/integration/config-logger.test.ts`).
- [x] (M4B) on the physical unit a challenge proof verifies with
      REQ-SYS-041. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/config-logger.test.ts`): 32- and 64-byte challenges
      echoed exactly; each proof verifies with REQ-SYS-041 with the challenge
      as the expected nonce; the same key as the plain call.
