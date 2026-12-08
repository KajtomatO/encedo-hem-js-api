---
id: REQ-OPS-012
title: ML-KEM decapsulation
status: verified
priority: must
revision: 6
source: start_point §4; start_point G16; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 7093-7169, 7103-7111, 7145-7158, 12446-12491); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-002", "REQ-API-009", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# ML-KEM decapsulation

The library SHALL provide a call for `POST /api/crypto/pqc/mlkem/decaps`
that returns the parameter-set name and the shared secret for a ciphertext
and a stored ML-KEM key.

**Rationale:** Revision 3 hid the reply's `alg` because firmware 1.2.2 put
an unrelated string there (quirk 2: the token scope, device record
2026-10-27). Firmware 1.3.1 requires `alg` as the real parameter set
[OAS] 12486-12491, and [C-SDK] reports the leak gone. The call now returns
`{ alg, sharedSecret }`, the encapsulation's shape without the ciphertext,
because the 1.0.0 surface re-freezes (REQ-API-015) and adding the name
later would need a second method; the return type changes from bytes to an
object (migration item, REQ-API-016). Claude's proposal, on the
STEP-M4A-290 review list for the user. The name is checked against the ciphertext length
sent, so a regression of the leak fails closed. The key must be an ML-KEM
private key made in the device without the `HPKE` flag; imported public
keys, other families and `HPKE`-mode keys are 400 [OAS] 7103-7106. The
ciphertext must be exactly the key's size, otherwise 400 (1.2.2: 406);
a right-sized but tampered ciphertext gives 200 with an unrelated secret
(implicit rejection, FIPS 203) [OAS] 7108-7111. An unknown key is 404, and
406 is left for the decapsulation call itself [OAS] 7155-7158. Introduced in
M2; revised in M4 for firmware 1.3.1 — re-approved: user decision
2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid, ct}`; the scope used is `keymgmt:use:<kid>`; the
      result is `{ alg, sharedSecret }` with a 32-byte secret (rewritten
      2026-11-29: the 0.2.1 result was the bare secret) — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts`, `tests/unit/conformance.test.ts`; migration note in docs/MIGRATION-1.0.md.
- [x] A ciphertext whose length is none of 768, 1088 or 1568 bytes raises
      `HemValidationError`.
- [x] The reply's `alg` is required and must be `MLKEM512`, `MLKEM768` or
      `MLKEM1024` and match the ciphertext length sent, and the secret must
      be 32 bytes; otherwise `HemProtocolError` that carries neither the
      secret nor its base64 text (rewritten 2026-11-29 from "the result has
      no algorithm field") — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts` (no `alg`, the 1.2.2 scope string, another set, a 31-byte secret).
- [x] The TSDoc states implicit rejection, the refused key kinds (400) and
      that a valid length that is not the key's gives `HemBadRequestError` — STEP-M4A-180 (2026-11-29): `tests/unit/pqc-docs.node.test.ts`.
- [x] (M2B) on the test device the secret from decapsulation equals the one
      from REQ-OPS-011; the content of the `alg` field is recorded —
      firmware 1.2.2 record, kept as history. Live 2026-10-27
      (STEP-M2B-050): equal, 32 bytes; the reply's `alg` holds the token
      scope string `keymgmt:use:<kid>` (quirk 2 confirmed). A tampered
      ciphertext decapsulates without error to a different secret (implicit
      rejection, as FIPS 203 specifies).
- [x] Live on the local virtual HEM: for `MLKEM512`, `MLKEM768` and
      `MLKEM1024` keys the secret from decapsulation equals REQ-OPS-011's
      and `alg` names the key's set; a 768-byte ciphertext on an `MLKEM768`
      key raises `HemBadRequestError`; a tampered ciphertext gives a
      different secret without error — STEP-M4A-180 (2026-11-29): `tests/integration/pqc.test.ts`, run 20261129T142602Z, both policy legs, hem-playground f475f49f (decaps `alg` = the key's set, equal secrets; 768 B on MLKEM768 400; tampered: 200, another secret).
- [x] (M4B) on the physical 1.3.1 device the reply's `alg` names the key's
      parameter set (quirk 2 fixed) and the secret equals the
      encapsulation's. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/pqc.test.ts`): decapsulation's `alg` is `MLKEM512`,
      `MLKEM768` and `MLKEM1024` (quirk 2 fixed) and each secret equals the
      encapsulation's; a tampered ciphertext decapsulates to another secret.
