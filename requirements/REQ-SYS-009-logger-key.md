---
id: REQ-SYS-009
title: Audit-log verification key
status: verified
priority: must
revision: 6
source: start_point §4; start_point M2.3; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 512-513 labelled proof, 7988-8045 operation, 7994-8003 key and signed message, 8004-8017 build, route, access and key derivation, 8042 409, 12779-12807 `LoggerKeyReply`)
depends_on: ["REQ-AUTH-005", "REQ-API-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Audit-log verification key

The library SHALL provide a call for `GET /api/logger/key` that returns the
audit-log verification key and the signed nonce.

**Rationale:** A caller that wants to verify the integrity of downloaded
audit logs needs this key material. On firmware 1.3.1 `key` is the Ed25519
public key of the device log key, which certifies the per-file signing keys
in the log headers (REQ-SYS-011); `nonce_signed` is its Ed25519 signature
over the ASCII label `encedo-logger-key:v1:` (21 bytes) followed by the raw
32-byte nonce — on 1.2.2 it was the raw nonce alone [OAS] 512-513,
7994-8003, 12799-12807. The nonce is chosen by the device and can be
replayed; a challenge-response proof is REQ-SYS-040, the local check of the
proof REQ-SYS-041. The operation exists on both builds, needs exactly
`logger:get`, and answers 409 on a device that is not initialised or busy
[OAS] 8004-8014, 8042. Log files written before the key derivation changed
(DEV-501) verify only against the previous key [OAS] 8015-8017.
Introduced in M2; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The scope used is `logger:get` — `logger.key()`, STEP-M2A-070
      (2026-10-27).
- [x] The result contains `key` (32 bytes), `nonce` (32 bytes) and
      `nonce_signed` (64 bytes) as bytes — `{ key, nonce, nonceSigned }`;
      the lengths are not enforced by the library and are recorded at M2B.
- [x] The TSDoc states the 1.3.1 signed message (label followed by the
      nonce), that the device nonce is replayable, the 409 and that the
      operation exists on both builds — STEP-M4A-210 (2026-11-29): TSDoc of `logger.key`,
      `tests/unit/logger-storage-docs.node.test.ts`.
- [x] (M2B) the device returns key material of those lengths — firmware
      1.2.2 record, kept as history. Live 2026-10-27 (STEP-M2B-060): 32, 32
      and 64 bytes; two calls within a second returned the same nonce (it
      is time-based, per the reference).
- [x] Live on the local virtual HEM: the reply has those lengths and its
      proof verifies with REQ-SYS-041 — STEP-M4A-210 (2026-11-29), run 20261129T170349Z, both legs:
      32 / 32 / 64 bytes, the labelled proof valid and the raw-nonce check
      not (`tests/integration/config-logger.test.ts`).
- [x] (M4B) on the physical unit the reply's proof verifies with
      REQ-SYS-041. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/config-logger.test.ts`): a 32-byte key and nonce, a
      64-byte signed nonce; the labelled proof verifies with REQ-SYS-041, the
      older raw-nonce proof does not.
