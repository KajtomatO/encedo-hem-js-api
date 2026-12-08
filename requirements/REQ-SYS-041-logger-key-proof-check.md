---
id: REQ-SYS-041
title: Local check of the audit-log key proof
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 512-513 labelled proof, 7999-8003 signed message, 12779-12807 `LoggerKeyReply`); https://github.com/KajtomatO/encedo-hem-c-api (its logger key verification, 2.0.0)
depends_on: ["REQ-SYS-009", "REQ-SYS-040", "REQ-BUILD-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#2-context--constraints"]
---

# Local check of the audit-log key proof

The library SHALL provide a function, without any device request, that
reports whether a logger key reply's `nonce_signed` is a valid Ed25519
signature by `key` over the ASCII label `encedo-logger-key:v1:` followed by
the `nonce` bytes.

- **Label:** exported as a constant, 21 bytes, no terminator
  [OAS] 7999-8003.
- **Optional expected nonce:** when the caller passes the challenge it sent
  (REQ-SYS-040), a reply with another nonce is reported as not valid.
- **Platform:** the check uses Web Crypto Ed25519 (REQ-BUILD-003); where the
  runtime does not provide it the function raises `HemUnsupportedError`.

**Rationale:** Firmware 1.3.1 signs the label in front of the nonce so that
this proof cannot be confused with the log header certificate, where the
same key signs a raw 32-byte per-file key [OAS] 512-513, 12799-12807; a
verifier that checks the raw nonce, as 1.2.2 needed, fails on 1.3.1. The
check is small, has a fixed input and needs no new dependency, so the
library offers it; it is the trust anchor for verifying log files
(REQ-SYS-011), which itself stays the caller's job. The OAS example reply
[OAS] 8031-8033 is illustrative and is not a test vector (the [C-SDK]
found it does not verify). Wrong lengths (key not 32 bytes, signature not
64 bytes) report not valid rather than throwing. Introduced in M4.

**Acceptance criteria:**
- [x] Unit: a reply signed in the test with a fixed Ed25519 key over label
      and nonce is valid; the same signature checked over the raw nonce,
      a changed nonce, key or signature byte, and wrong lengths are not
      valid; with an expected nonce, a different echoed nonce is not valid —
      STEP-M4A-210 (2026-11-29): `verifyLoggerKeyProof`, the RFC 8032 TEST 1 key,
      `tests/unit/logger.test.ts`, `tests/unit/webcrypto.test.ts`.
- [x] Unit: the label constant is exported from the package root and equals
      the 21 ASCII bytes of `encedo-logger-key:v1:` — STEP-M4A-210 (2026-11-29):
      `LOGGER_KEY_PROOF_LABEL`, `tests/unit/logger.test.ts`.
- [x] The function runs in the Node and browser unit-test projects; a
      runtime without Web Crypto Ed25519 yields `HemUnsupportedError`
      (unit test with a stubbed `crypto.subtle`) — STEP-M4A-210 (2026-11-29):
      `tests/unit/logger.test.ts` in Node 24 and headless Chromium.
- [x] Live on the local virtual HEM: the proofs of `GET /api/logger/key`
      and of a challenge reply are valid — STEP-M4A-210 (2026-11-29), run 20261129T170349Z, both legs
      (`tests/integration/config-logger.test.ts`).
- [x] (M4B) the proofs of the physical unit are valid. — STEP-M4B-010,
      integration run 2026-12-05 (`tests/integration/config-logger.test.ts`):
      the labelled proof of the plain call, the 32- and 64-byte challenge
      proofs, a log file's v2 header and its 93 line signatures all verified.
