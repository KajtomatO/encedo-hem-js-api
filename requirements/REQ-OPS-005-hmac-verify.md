---
id: REQ-OPS-005
title: Verify an HMAC
status: verified
priority: must
revision: 9
source: start_point §4; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 5437-5570, 5491-5494, 5542-5550, 11761-11806); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-OPS-004", "REQ-AUTH-005", "REQ-API-005", "REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Verify an HMAC

The library SHALL provide a call for `POST /api/crypto/hmac/verify` that
checks a MAC over a message with a stored key.

**Rationale:** Letting the device compare the MAC avoids exposing the
expected value to the caller. On firmware 1.3.1 the result is the
`verified` field (REQ-OPS-004) [OAS] 5443-5447. The device takes a MAC of up
to 68 bytes and answers `false` for any length other than the digest size
[OAS] 11781-11788; the library keeps its 64-byte cap, the largest digest,
since a longer MAC can never match. In stored-key mode an unknown key, a
repository that is not ready or a symmetric key that is not an HMAC key
(AES, `SHA1`) is 404, an asymmetric key `verified: false`; in the agreed-key
modes every key or ECDH failure is `false` [OAS] 5491-5494, 5542-5546; 409 is
a device state [OAS] 5547-5550; the route has no 406. The local virtual HEM
answers 404 for the asymmetric key in stored-key mode where the reference
says `false`, a difference [C-SDK] recorded; the physical device settles it.
The agreed-key modes are REQ-OPS-015. Introduced in M2; revised in M4 for
firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing approval).
Revision 8 (M4B, STEP-M4B-030): a new criterion — in stored-key mode the
message of the route's 404 names the key readings, which a bare "not found"
misstates for an AES key; class, status and body are unchanged. Re-approved:
user decision 2026-12-08 (impact analysis of STEP-M4B-030, approved with
OTP).

**Acceptance criteria:**
- [x] The body is `{kid, msg, mac}` with no `alg` in stored-key mode
      (quirk 10); the scope used is `keymgmt:use:<kid>` — `crypto.hmacVerify`,
      STEP-M2A-020 (2026-10-27).
- [x] The result follows REQ-OPS-004 (split off 2026-11-29 from the box
      above, whose 1.2.2 result rule no longer holds) — STEP-M4A-030 (2026-11-29).
- [x] A MAC longer than 64 bytes raises `HemValidationError` (so does an
      empty one).
- [x] A 404 (stored-key mode: unknown key, or an AES or `SHA1` key) raises
      the not-found class, not `false` — STEP-M4A-030 (2026-11-29): unit test
      (`HemNotFoundError`); the live case is in
      `tests/integration/signatures.test.ts`.
- [x] (M2B) on the test device a MAC from REQ-OPS-001 verifies as `true`,
      and an altered one as `false` — firmware 1.2.2 record, kept as
      history. Live 2026-10-27 (STEP-M2B-020); so does the right MAC over
      another message.
- [x] Live on the local virtual HEM: a MAC from REQ-OPS-001 verifies as
      `true`; an altered MAC and the right MAC over another message give
      `false`; an unknown KID in stored-key mode raises the not-found class. — STEP-M4A-060 (2026-11-29): `tests/integration/signatures.test.ts` (baseline run 20261129T045940Z, hem-playground f475f49, both policy legs): own MAC true, altered MAC and other message false, unknown KID HemNotFoundError.
- [x] Live on the local virtual HEM: stored-key verify with an asymmetric
      key — the outcome (reference: `false`; virtual HEM: 404) is recorded
      in `docs/FW-1.3.1-DIFFERENCES.md`, and the test accepts either. — STEP-M4A-060 (2026-11-29): outcome on the virtual HEM: HemNotFoundError 404 (reference: verified false, OAS 5491-5494), row D-10 of `docs/FW-1.3.1-DIFFERENCES.md`; `tests/integration/signatures.test.ts` accepts either (baseline run 20261129T045940Z, hem-playground f475f49, both policy legs).
- [x] (M4B) on the physical 1.3.1 device the `true` / `false` cases above,
      and which of the two outcomes the asymmetric key gives. — STEP-M4B-010,
      integration run 2026-12-05 (`tests/integration/signatures.test.ts`): own
      MAC `true`, an altered MAC and another message `false`; stored-key
      verify with an asymmetric key gave `verified: false`, the reference's
      outcome (the virtual HEM's 404 is row D-10).
- [x] In stored-key mode, a 404 of the `crypto.hmacVerify` route keeps
      `HemNotFoundError` with its status, operation and body, and its message
      names an unknown key, a key repository that is not ready or unreadable,
      and a symmetric key that is not an HMAC key (AES, `SHA1`); with a peer,
      and for a 404 of the login the call ran, the message is unchanged [OAS]
      5491-5494, 5542-5546. — closed by STEP-M4B-030 (2026-12-08): unit `tests/unit/crypto-sign-verify.test.ts`, `tests/unit/crypto-ecdh.test.ts` (with a peer, unchanged), `tests/unit/cipher-docs.node.test.ts`; live `tests/integration/signatures.test.ts`, an AES key gives 404 with the stored-key reading (local virtual HEM run 20261208T153054Z, both policy legs).
