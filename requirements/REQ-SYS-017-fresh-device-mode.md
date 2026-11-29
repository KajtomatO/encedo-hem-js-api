---
id: REQ-SYS-017
title: Operations that work with and without a token
status: needs-reverify
priority: must
revision: 6
source: start_point M3.1; user decision 2026-11-29 (standing approval; M3B cancelled; disposable virtual HEM policy); ref/api/hem-api-1.3.1.yaml (OAS 258-261 uploads, 1723 selftest, 2170-2173 bootstrap, 2048-2049 config read, 2599-2600 and 2897 attestation GET, 2708-2710 attestation POST, 3100-3103 upgrade GET routes, 3489-3491 uploads, 3872-3874 reboot, 3923-3925 shutdown, 3970-3973 defrag, 6886-6889 random)
depends_on: ["REQ-SYS-001", "REQ-AUTH-005", "REQ-AUTH-030"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Operations that work with and without a token

An operation that the reference marks as unauthenticated on a device that
is not initialised and authenticated afterwards SHALL work in both states.

These are, on firmware 1.3.1: the configuration write (as the
not-initialised bootstrap) [OAS] 2170-2173, self-test [OAS] 1723,
attestation with and without a nonce [OAS] 2599-2600, 2897, the signed
attestation token without `kid` [OAS] 2708-2710, reboot [OAS] 3872-3874,
USB mode and the firmware and dashboard check and install [OAS] 3100-3103,
firmware and dashboard upload [OAS] 258-261, 3489-3491, and random bytes
[OAS] 6886-6889. Not among them: shutdown and the configuration read always
need a token [OAS] 2048-2049, 3923-3925; key-storage reclaim, audit log and
storage answer 409 on a device that is not initialised [OAS] 3970-3973.

**Rationale:** Before provisioning there is no key to log in with, so asking
for a token would make these operations unusable exactly when a fresh device
needs them. Firmware 1.3.1 adds attestation with a nonce, the signed
attestation token and random bytes to the 1.2.2 list. Once the device is
initialised, the attestation operations and random bytes accept any valid
token (REQ-AUTH-030); the others need their scope. A module the test run
created on the local virtual HEM is not initialised until the harness
initialises it, and a disposable module is again after a wipe (user
decision 2026-11-29), so both states are live-testable without attended
steps. Introduced in M3; revised in M4 for firmware 1.3.1 — re-approved:
user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] When the device reports itself as not initialised, these operations
      are sent without an `Authorization` header and no login is attempted.
- [x] On an initialised device they are sent with a token of their scope.
- [x] Shutdown always uses a token.
- [x] The list above is the set of operations marked for this behaviour; a
      unit test fails if an operation outside it (configuration read,
      reclaim, logger, storage) is marked, or one inside it is not. The
      operations bound so far are checked by `tests/unit/conformance.test.ts`
      ("factory-fresh device"; attestation any-token since STEP-M4A-220 (2026-11-29));
      closed by STEP-M4A-230 (2026-11-29): the attestation nonce and the signed
      token without `kid` are marked, the `kid` form is checked not to be
      (it answers 403 on such a device, OAS 2709-2710); the test enumerates
      every bound description, so the reclaim of STEP-M4A-240 falls under it.
- [x] Live on the local virtual HEM (rewritten from the open M3B box —
      user decision 2026-11-29: the virtual HEM settles it): on a module that
      is not initialised (fresh, or a disposable one after its wipe)
      self-test, attestation and random bytes succeed without a token; after
      initialisation the same operations succeed with a token. — STEP-M4A-170 (2026-11-29): `tests/disposable/10-wipe-reinit.test.ts` (after the classic wipe: self-test, attestation and random bytes without an `Authorization` header and without a login, also from a client with a passphrase; after the re-initialisation the same three with a token), run 20261129T133248Z, hem-playground f475f49, both policy legs.
