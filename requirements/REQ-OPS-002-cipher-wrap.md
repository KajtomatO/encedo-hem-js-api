---
id: REQ-OPS-002
title: AES key wrap
status: verified
priority: must
revision: 8
source: start_point §3; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 497-501, 6293-6433, 6306-6309, 6381-6413, 11711-11722, 12151-12198); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-002", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# AES key wrap

The library SHALL provide a call for `POST /api/crypto/cipher/wrap` that
wraps key material with a stored AES key.

**Rationale:** Envelope encryption: the consumer generates a data key, has
the device wrap it, and stores only the wrapped form. The device implements
RFC 3394 key wrap; the output is 8 bytes longer than the input
[OAS] 12190-12198. Firmware 1.3.1 changes the stored-key mode: the stored
AES key size must equal the KEK size of `alg` (default `AES256`), so an
`AES128` or `AES192` key needs `alg` sent; otherwise 400 after the key
lookup [OAS] 497-499, 6306-6309, 11718-11722 (1.2.2 used the first bytes of
a larger key). The input rules are 1..2048 bytes, a multiple of 8 (400 after
the key lookup) and at least 16 bytes (8 bytes → 406); `iv` is exactly
8 bytes [OAS] 12163-12180. An unknown key is 404 [OAS] 6398-6400, which the
library raises as the not-found class (REQ-API-002); 406 is left for wrap
and derivation failures [OAS] 6401-6407. The local checks of 0.2.1 stand;
they now spare the device a 400 or a 406 rather than a 406. The agreed-key
modes and their HKDF inputs are REQ-OPS-015. Introduced in M1; revised in M4
for firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing
approval).

**Acceptance criteria:**
- [x] The body is `{kid, msg}` plus `alg` (`AES128`, `AES192` or `AES256`)
      and `iv` when given; the scope used is `keymgmt:use:<kid>`; the result
      is the wrapped bytes.
- [x] Input that is not a multiple of 8 bytes, shorter than 16 bytes or
      longer than 2048 bytes, or an `iv` that is not 8 bytes, raises
      `HemValidationError` with zero `fetch` calls (the device answers 400
      or 406 for these, [OAS] 12163-12180) — rewritten 2026-11-29: the
      0.2.1 note "the device answers 406" no longer holds. — STEP-M4A-150 (2026-11-29):
      `tests/unit/crypto.test.ts`, `tests/unit/conformance.test.ts`.
- [x] A 404 raises the not-found class and a 400 `HemBadRequestError`
      (unit test with a substituted `fetch`) — STEP-M4A-020 (2026-11-29):
      `tests/unit/status-mapping.test.ts`.
- [x] The TSDoc states that with a stored key the key size must equal the
      KEK size of `alg` (an `AES128` / `AES192` key needs `alg`), and that
      the device answers 400 otherwise. — STEP-M4A-150 (2026-11-29):
      `tests/unit/cipher-docs.node.test.ts`.
- [x] (M1B) a 32-byte key is wrapped by the test device and the result is 40
      bytes — firmware 1.2.2 record, kept as history. 2026-10-09: 32 → 40
      bytes with a stored `AES256` key.
- [x] Live on the local virtual HEM: a 32-byte key wrapped with a stored
      `AES256` key gives 40 bytes; wrapping with a stored `AES128` key
      without `alg` raises `HemBadRequestError` and with `alg: 'AES128'`
      succeeds. — STEP-M4A-150 (2026-11-29), run 20261129T115101Z, both policy legs: 32 → 40 bytes; `AES128` key 400 without
      `alg`, 16 → 24 bytes with it; `tests/integration/crypto.test.ts`.
- [x] (M4B) the same three cases on the physical 1.3.1 device. — STEP-M4B-010,
      integration run 2026-12-05 (`tests/integration/crypto.test.ts`): 32 → 40
      bytes with a stored `AES256` key; a stored `AES128` key 400
      `HemBadRequestError` without `alg` and 16 → 24 bytes with `alg:
      'AES128'`; also 2048 → 2056 bytes.
