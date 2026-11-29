---
id: REQ-AUTH-011
title: Credentials held in memory and discarded on logout
status: verified
priority: must
revision: 5
source: start_point G13; user decision 2026-11-29 (firmware 1.3.x only); OAS 9402-9406 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-API-009"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour"]
---

# Credentials held in memory and discarded on logout

The session SHALL hold credentials and tokens only in memory and discard all
of them when the caller logs out.

**Rationale:** Nothing that unlocks the device should outlive the client
object or the caller's decision to end the session. Introduced in M1.
Revision 5 (M4, record-only): the behaviour is client-side; the challenge
`eid` the derived key is bound to is the device's EncedoID, constant per
device on firmware 1.3.1 (OAS 9402-9406).

**Acceptance criteria:**
- [x] After logout, an authenticated call raises `HemUnauthenticatedError`
      without any request, and the token cache is empty.
- [x] The passphrase is not retained after the private key has been derived;
      the derived key is kept bound to the `eid` it was derived for.
- [x] A challenge carrying a different `eid` than the one the key was
      derived for raises `HemUnauthenticatedError` stating that the device
      identity changed.
- [x] The private key is held as a non-extractable `CryptoKey` where the
      runtime allows it.
