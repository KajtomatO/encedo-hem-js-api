---
id: REQ-TEST-013
title: A simulated authenticator makes pairing and mobile approval testable unattended
status: approved
priority: must
revision: 2
source: user decision 2026-11-29 (standing approval; decision 4 — unattended live runs in M4A); ref/api/hem-api-1.3.1.yaml (OAS 1058-1132 ext/init, 1133-1232 ext/validate, 1233-1297 ext/mac, 1298-1403 ext/request, 1404-1543 ext/token, 1318-1323 and 1432-1438 the `ctx` binding, 1328-1342 lifetime and per-app sealing, 9970-9988 the sealed authreply scope); https://github.com/encedo/hem-playground (implements pairing and the sealed scopes device-side); https://github.com/KajtomatO/encedo-hem-c-api (its simulated authenticator, verified on the virtual HEM for 2.0.0)
depends_on: ["REQ-TEST-006", "REQ-AUTH-014", "REQ-AUTH-015", "REQ-AUTH-016", "REQ-AUTH-023", "REQ-AUTH-024", "REQ-AUTH-025", "REQ-AUTH-026"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#53-mobile-approval"]
---

# A simulated authenticator makes pairing and mobile approval testable unattended

The integration suite SHALL run the complete external-authenticator
pairing and approval cycle against the device through a simulated
authenticator in the test support, plugged in as the pairing and approval
relays, with no phone and no broker traffic.

- **What it does** (Web Crypto only, in `tests/support/`): it holds its
  own X25519 keys, made new for every run; it builds the pairing `reply`
  that `ext/validate` checks and verifies the confirmation the device
  returns ([OAS] 1058-1297); it reads the `authreq` of `ext/request`,
  verifies its MAC and decrypts its own sealed entry — K = HMAC-SHA256 over
  the `jti` keyed with X25519(EID, app key), AES-128-CBC with K[0..15] and
  IV K[16..31], the trailing HMAC over the unpadded scope ([OAS]
  1337-1342); and it builds the `authreply` for `ext/token`, echoing the
  request's `ctx`, which firmware 1.3.x binds into the `jti` MAC ([OAS]
  1318-1323, 1432-1438) and sealing the approved scope as the device
  expects it ([OAS] 9970-9988). A reject path answers as a declining app
  would.
- **How it plugs in:** as an implementation of the library's pairing relay
  and approval relay interfaces (REQ-AUTH-026, REQ-AUTH-016), so that the
  library's own pairing and approval code runs unchanged.
- **Hygiene:** a pairing it makes carries an `EHEMTEST` label and its
  pairing record is deleted in teardown, pass or fail (REQ-TEST-006).
- **Real phone:** approval with the user's real phone and the Encedo
  broker stays an attended test (REQ-TEST-009).

**Rationale:** The device checks cryptography, not phones: anything that
holds the paired private key is an authenticator. A simulated one turns
the pairing and approval surface — everything except the push itself —
into ordinary unattended coverage on every live run, local and in CI,
and keeps the user's phone out of automated runs. The virtual HEM
implements pairing and the sealed scopes device-side
(https://github.com/encedo/hem-playground), so these tests are meaningful
there. The C client of the same API verified the same construction on the
virtual HEM for firmware 1.3.1 [C-SDK]. Introduced in M4. Approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] Unit: the simulated authenticator's sealing and opening round-trip,
      with tamper cases (a flipped ciphertext byte, a wrong scheme letter,
      a truncated value, a wrong key) refused; its reply and authreply
      tokens verify with the library's own codec. — STEP-M4A-200 (2026-11-29): `tests/unit/sim-authenticator.test.ts`.
- [x] Unit: an `authreq` captured from the virtual HEM (with a `ctx`, a
      `note` and a two-value scope) is committed as a fixture, verified and
      decrypted offline to the space-joined scope set. — STEP-M4A-200 (2026-11-29): `tests/fixtures/ext-auth/authreq-1.3.1-sim.ts`, `tests/unit/sim-authenticator-fixture.test.ts` (`keymgmt:list keymgmt:gen`).
- [x] Live on the local virtual HEM: pairing through the library's pairing
      call with the simulated relay, then a mobile-approval login with a
      `ctx`, then one authenticated call with the issued token — unattended,
      with no request to `api.encedo.com`'s broker paths (request log). — STEP-M4A-200 (2026-11-29): `tests/disposable/40-ext-authenticator.test.ts`, run 20261129T160017Z, hem-playground f475f49, both policy legs: no request through the global `fetch` during the file.
- [x] Live: a rejected approval surfaces as the library's rejected outcome. — STEP-M4A-200 (2026-11-29): `HemApprovalRejectedError`, nothing redeemed; run 20261129T160017Z, hem-playground f475f49, both policy legs.
- [x] Live: no `EHEMTEST` pairing record remains after the run. — STEP-M4A-200 (2026-11-29): asserted in the file's teardown after the delete; run 20261129T160017Z, hem-playground f475f49, both policy legs.
