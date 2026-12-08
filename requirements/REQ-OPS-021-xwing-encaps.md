---
id: REQ-OPS-021
title: X-Wing encapsulation
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (every non-DIAG 1.3.1 operation bound); ref/api/hem-api-1.3.1.yaml (OAS 264-268, 7171-7254, 7232-7245, 12493-12515); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-AUTH-029", "REQ-API-002", "REQ-API-009", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour"]
---

# X-Wing encapsulation

The library SHALL provide a call for `POST /api/crypto/pqc/xwing/encaps`
that returns an X-Wing shared secret and its 1120-byte ciphertext for a
stored ML-KEM-768 key and a stored X25519 key.

- **Keys** [OAS] 7190-7195: `kid` an `MLKEM768` key with a public part
  (created or imported; other ML-KEM sizes are 400); `ext_kid` a
  `CURVE25519` key with the `ECDH` flag (also of mode `ECDH_RAW`);
  `ED25519` keys and `HPKE`-mode X25519 keys are 400. Both may be
  public-only.
- **Token:** one token holding both `keymgmt:use:<kid>` and
  `keymgmt:use:<ext_kid>`; role `M` is refused [OAS] 7197-7199.
- **Reply:** `alg` `X-Wing`, a 32-byte secret and a 1120-byte ciphertext
  (`ct_M || ct_X`) [OAS] 7176-7188, 12504-12515.

**Rationale:** X-Wing (draft-connolly-cfrg-xwing-kem) combines ML-KEM-768
and X25519 so that the secret stays safe if either breaks; new in 1.3.1.
The two-value token is a scope set (REQ-AUTH-029, REQ-AUTH-005); a token
request with duplicate values is refused [OAS] 264-268, so equal key ids
are refused locally. The X-Wing public key is `pk_M || pk_X`
(1184 + 32 = 1216 bytes), assembled by the host from key get of the two
keys [OAS] 7176-7178. The result has the shape of ML-KEM encapsulation,
`{ alg, sharedSecret, ciphertext }`, and the constants
`XWING_CIPHERTEXT_BYTES` (1120) and `XWING_PUBLIC_KEY_BYTES` (1216) are
exported — Claude's proposal, on the STEP-M4A-290 review list for the user.
Statuses: 400 for field and key-type errors, 403 for a missing scope or role
`M`, 404 for either key unknown, 406 for a KEM, X25519 or combiner failure,
409 for a device state [OAS] 7232-7245. The secret is secret material
(REQ-API-009). Introduced in M4. Approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid, ext_kid}`; the call obtains one token for the set
      {`keymgmt:use:<kid>`, `keymgmt:use:<ext_kid>`}, `kid` first; the
      result is `{ alg, sharedSecret, ciphertext }` as bytes — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts` (the proof's and the bearer's `scope` claim is the two-value array), `tests/unit/conformance.test.ts`.
- [x] Equal key ids (compared case-insensitively) or a key id that is not
      32 hex characters raise `HemValidationError` with zero `fetch` calls — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts`.
- [x] A reply whose `alg` is not `X-Wing`, whose secret is not 32 bytes or
      whose ciphertext is not 1120 bytes raises `HemProtocolError` that
      carries neither the secret nor its base64 text — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts`.
- [x] Live on the local virtual HEM, for a created `MLKEM768` key and a
      created `CURVE25519` key of mode `ECDH`: encapsulation returns 32 and
      1120 bytes after one login for both scopes, and REQ-OPS-022 recovers
      the same secret; an `ED25519` key as `ext_kid` raises
      `HemBadRequestError` — STEP-M4A-180 (2026-11-29): `tests/integration/pqc.test.ts`, run 20261129T142602Z, both policy legs, hem-playground f475f49f (one login, one bearer with the two-value scope; 32 / 1120 B; decaps the same secret; ED25519 ext_kid 400; HPKE-mode MLKEM768 encapsulates).
- [x] (M4B) the round trip with REQ-OPS-022 on the physical 1.3.1 device. —
      STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/pqc.test.ts`): encapsulation gave a 32-byte secret
      and a 1120-byte ciphertext after one login for both scopes;
      decapsulation on the same token recovered the secret.
