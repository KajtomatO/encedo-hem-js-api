---
id: REQ-OPS-022
title: X-Wing decapsulation
status: approved
priority: must
revision: 1
source: user decision 2026-11-29 (every non-DIAG 1.3.1 operation bound); ref/api/hem-api-1.3.1.yaml (OAS 7256-7331, 7267-7281, 7308-7322, 12517-12539); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-OPS-021", "REQ-AUTH-005", "REQ-AUTH-029", "REQ-API-002", "REQ-API-009", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour"]
---

# X-Wing decapsulation

The library SHALL provide a call for `POST /api/crypto/pqc/xwing/decaps`
that returns the X-Wing shared secret for a 1120-byte ciphertext and a
stored ML-KEM-768 private key together with a stored X25519 private key.

- **Keys** [OAS] 7267-7270: `kid` an `MLKEM768` private key made in the
  device without the `HPKE` flag; `ext_kid` a `CURVE25519` private key with
  the `ECDH` flag; public-only keys, other types and `HPKE`-mode keys are
  400.
- **Token:** as REQ-OPS-021, both scopes in one token [OAS] 7275-7276.
- **Reply:** `alg` `X-Wing` and a 32-byte secret [OAS] 12532-12539.

**Rationale:** The counterpart of REQ-OPS-021. The ciphertext must be
exactly 1120 bytes, checked by the device before the key lookups
[OAS] 7278-7281. As with ML-KEM, a correctly sized but changed `ct_M` gives
200 with an unrelated secret (implicit rejection) [OAS] 7272-7273, while a
low-order `ct_X` is 406 [OAS] 7319-7320. The result is `{ alg,
sharedSecret }`, the shape of ML-KEM decapsulation (REQ-OPS-012) — Claude's
proposal, on the STEP-M4A-290 review list for the user. Statuses: 400, 403,
404 for either key, 406, 409 [OAS] 7308-7322. Introduced in M4. Approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [ ] The body is `{kid, ext_kid, ct}`; the token is obtained for the set of
      both scopes as in REQ-OPS-021; the result is `{ alg, sharedSecret }`.
- [ ] A ciphertext that is not exactly 1120 bytes, equal key ids, or a key
      id that is not 32 hex characters raises `HemValidationError` with zero
      `fetch` calls.
- [ ] A reply whose `alg` is not `X-Wing` or whose secret is not 32 bytes
      raises `HemProtocolError` that carries neither the secret nor its
      base64 text.
- [ ] Live on the local virtual HEM: decapsulating REQ-OPS-021's ciphertext
      gives the same secret; one changed byte in `ct_M` gives 200 with a
      different secret; a `ct_X` of 32 zero bytes raises
      `HemOperationFailedError`; an `HPKE`-mode `MLKEM768` key raises
      `HemBadRequestError`.
- [ ] (M4B) the round trip with REQ-OPS-021 on the physical 1.3.1 device.
