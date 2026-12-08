---
id: REQ-OPS-003
title: AES key unwrap
status: verified
priority: must
revision: 8
source: start_point §3; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 497-501, 6435-6573, 6521-6553, 12200-12248); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-002", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# AES key unwrap

The library SHALL provide a call for `POST /api/crypto/cipher/unwrap` that
unwraps key material with a stored AES key.

**Rationale:** The counterpart of wrap: the consumer gets its data key back
from the stored wrapped form. Firmware 1.3.1: the wrapped input is
1..2064 bytes and a multiple of 8 (400 before the key lookup), and shorter
than 24 bytes gives 406 [OAS] 12212-12219; the KEK size rule of
REQ-OPS-002 applies [OAS] 497-499; an unknown key is 404 [OAS] 6538-6540;
406 is an integrity failure (wrong KEK, `alg`, `iv` or HKDF inputs, tampered
data), a too short input or a derivation failure [OAS] 6541-6547. The
2064-byte cap is REQ-API-005's. Input shorter than 24 bytes — the shortest
RFC 3394 output, a 16-byte key plus 8 — is refused locally, matching wrap's
16-byte lower bound; this is Claude's proposal, on the STEP-M4A-290 review
list for the user. Introduced in M1; revised in M4 for firmware 1.3.1 — re-approved:
user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid, msg}` plus `alg` and `iv` when given; the scope
      used is `keymgmt:use:<kid>`; the result is the unwrapped bytes.
- [x] Input that is not a multiple of 8 bytes, shorter than 24 bytes or
      longer than 2064 bytes, or an `iv` that is not 8 bytes, raises
      `HemValidationError` with zero `fetch` calls (rewritten 2026-11-29:
      the 0.2.1 check covered the multiple of 8 only). — STEP-M4A-150 (2026-11-29):
      `tests/unit/crypto.test.ts`, `tests/unit/conformance.test.ts`.
- [x] A 406 (integrity check failed or wrong key, `alg`, `iv` or HKDF
      inputs) raises `HemOperationFailedError`, and a 404 (unknown key) the
      not-found class (rewritten 2026-11-29: on 1.2.2 a missing key was
      406 too) — STEP-M4A-020 (2026-11-29): `tests/unit/status-mapping.test.ts`.
- [x] (M1B) unwrapping the output of REQ-OPS-002 on the test device returns
      the original 32 bytes; unwrapping altered input fails — firmware 1.2.2
      record, kept as history. 2026-10-09: round trip exact; one flipped
      bit → 406, `HemOperationFailedError`.
- [x] Live on the local virtual HEM: unwrapping REQ-OPS-002's output returns
      the original 32 bytes; one flipped bit raises
      `HemOperationFailedError`; a 2048-byte input wraps to 2056 bytes and
      unwraps back; an unknown KID raises the not-found class. — STEP-M4A-150 (2026-11-29), run 20261129T115101Z, both policy legs:
      all four as stated (flipped bit 406, unknown KID 404);
      `tests/integration/crypto.test.ts`.
- [x] (M4B) the round trip and the flipped bit on the physical 1.3.1 device. —
      STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/crypto.test.ts`): the 32 bytes and a 2048-byte input
      unwrap back; one flipped bit 406 `HemOperationFailedError`; an unknown
      KID 404 `HemNotFoundError`.
