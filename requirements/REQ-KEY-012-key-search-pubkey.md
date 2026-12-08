---
id: REQ-KEY-012
title: Key search returning public keys on request
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (standing approval; virtual HEM policy matrix 0x0 / 0x7); ref/api/hem-api-1.3.1.yaml (OAS 4456-4460 public keys, 11467-11473 return_pubkey, 380-384 device policy, 11296-11308 pubkey formats); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-KEY-003", "REQ-AUTH-031"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Key search returning public keys on request

The key search SHALL accept an optional request for public keys, send it
as `return_pubkey: true`, and return each match's public key when the
device sends one.

**Rationale:** Firmware 1.3.1 adds `pubkey` to asymmetric matches with a
public part when `return_pubkey` is `true`, but only with the device policy
`pubkey_in_search` (REQ-AUTH-031) and a token; otherwise it is silently
ignored. `GENERIC_DER` records never get one, and with public keys a page
ends after 3 ML-KEM / ML-DSA keys [OAS] 4456-4460, 11467-11473. The library
always authenticates (REQ-KEY-003), so the policy alone decides. It does not
probe the policy. The exact-description helper of REQ-KEY-003 already
stops only on an empty page, so a short page does not end it. Introduced in
M4.

**Acceptance criteria:**
- [x] `return_pubkey: true` is sent only when the caller asks; nothing is
      sent otherwise — unit-tested. — STEP-M4A-130 (2026-11-29): `SearchKeysParams.returnPubkey` sends `return_pubkey: true` last; false / undefined send nothing; a non-boolean is `HemValidationError` (unit).
- [x] Each match carries `pubkey` (bytes) when the reply has one; a reply
      without public keys is a normal page. — STEP-M4A-130 (2026-11-29): read into `KeyEntry.pubkey`; a reply without public keys is a normal page; `findByDescription` continues past a short (3-PQC) page (unit).
- [x] The TSDoc states the policy, the record kinds and the page cut. — STEP-M4A-130 (2026-11-29): `keys.search` and `SearchKeysParams.returnPubkey` TSDoc.
- [x] Live on the local virtual HEM, policy 0x7 leg: a search for an
      `ED25519` key with the option returns the public key get returns. — STEP-M4A-130 (2026-11-29): run 20261129T103553Z: the ED25519 match carries the 32-byte public key get returns.
- [x] Live on the local virtual HEM, policy 0x0 leg: the same search
      succeeds without a public key. — STEP-M4A-130 (2026-11-29): run 20261129T103553Z: the same search succeeds without a public key.
- [x] (M4B) on the physical 1.3.1 device the reply matches the policy it was
      provisioned with. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/keys-extras.test.ts`), policy with
      `pubkey_in_search`: the `ED25519` match carries the 32-byte public key
      get returns.
