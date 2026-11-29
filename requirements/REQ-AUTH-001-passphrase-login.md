---
id: REQ-AUTH-001
title: Unattended passphrase login
status: verified
priority: must
revision: 5
source: start_point M1.1; start_point G9; start_point §6 Q1; https://github.com/KajtomatO/encedo-hem-c-api; user decision 2026-11-29 (firmware 1.3.x only); OAS 632-850, 9382-9406, 9452-9502 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-002", "REQ-AUTH-003", "REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#51-passphrase-login"]
---

# Unattended passphrase login

Given a passphrase and a scope, the library SHALL obtain a bearer token from
the device without further caller involvement, by performing the challenge
request, key derivation, key agreement, proof construction and proof
submission itself.

The steps, as proven against firmware 1.2.2 by [C-SDK] and unchanged in
firmware 1.3.1 [OAS]:

1. `GET /api/auth/token` returns the challenge `{eid, spk, jti, exp, lbl}`
   (OAS 632-700, 9382-9406).
2. The private key is derived from the passphrase (REQ-AUTH-003).
3. Shared secret = X25519(private key, `spk`), where `spk` is standard
   base64 of exactly 32 bytes (OAS 655-660, 9390-9394).
4. The proof is built from the challenge and the scope (REQ-AUTH-002).
5. `POST /api/auth/token` with body `{"auth": "<proof>"}` returns
   `{token}` (OAS 702-850).

**Rationale:** The first consumer is a headless server; nobody is there to
complete a login. The 1.2.2 reference did not describe how the proof is
built [YAML]; the flow above was the answer to open question Q1. Introduced
in M1. Revision 5 (M4, record-only): the 1.3.1 contract describes the same
two-step flow, now in full (OAS 632-850): the challenge reply has the same
required fields (OAS 9384), the login claims `iss`, `jti` and `scope` are
required and unknown claims such as `aud` are ignored (OAS 9454-9456). What
1.3.1 adds around the flow is specified elsewhere: the requested scope is
validated (REQ-AUTH-028) and may be a set (REQ-AUTH-029); a 409 can also
mean "busy" (software install or post-init disk format, OAS 157-166,
716-717) and stays `HemDeviceStateError`; a 401 can also mean that the user
key is locked by a remote lock until power-up (OAS 709-711). The M1B
evidence below is from firmware 1.2.2; the M4A baseline live run on the
virtual HEM (STEP-M4A-060) and the M4B physical validation repeat it on
1.3.1.

**Acceptance criteria:**
- [x] With a substituted `fetch` replaying a challenge, the requests are one
      GET then one POST, neither carries an `Authorization` header, and the
      POST body is exactly the expected proof for the vector of
      REQ-AUTH-002.
- [x] A challenge missing `eid`, `spk` or `jti`, an `spk` that does not
      decode to 32 bytes, or a reply without `token`, raises
      `HemProtocolError`.
- [x] A 401 on the proof raises `HemUnauthenticatedError` (after the
      recovery of REQ-AUTH-009 where it applies); a 409 raises
      `HemDeviceStateError`.
- [x] (M1B) an unattended login against the device succeeds; the token's
      `sub` is `U` and its `scope` equals the requested scope — 2026-10-09,
      fw 1.2.2-DIAG: the proof was accepted in 722 ms; the token's claims are
      `scope` (the requested `keymgmt:list`), `sub` `U`, `iat`, `exp`, `jti`
      (tests/integration/login-session.test.ts).
- [x] (M1B) a wrong passphrase raises `HemUnauthenticatedError`; the
      observed response delay is recorded — 2026-10-09: two attempts, 401
      after 718 ms and 729 ms (the device's ≥ 500 ms delay plus the round
      trip; no escalation after two failures); a correct login right after
      took 721 ms.
