---
id: REQ-KEY-010
title: Key listing with public keys
status: approved
priority: must
revision: 1
source: user decision 2026-11-29 (standing approval; bind every non-DIAG 1.3.1 operation; virtual HEM policy matrix 0x0 / 0x7); ref/api/hem-api-1.3.1.yaml (OAS 4331-4409 list with public keys, 380-384 device policy, 11296-11308 pubkey formats, 403-404 changes); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-KEY-004", "REQ-AUTH-031"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Key listing with public keys

The paged key listing SHALL offer a public-key form that requests
`GET /api/keymgmt/list/{offset}/{limit}/pubkey` and returns each entry's
public key when the device sends one.

**Rationale:** Firmware 1.3.1 adds this route: every asymmetric record with
a stored public part (generated pairs and imported public keys) also
carries `pubkey`; `GENERIC_DER` and symmetric records never do
[OAS] 4337-4341, 11296-11308. A consumer that needs many public keys
reads them in one walk instead of one get per key. The route is honoured
only with the device policy `pubkey_in_list`, set once at provisioning
(REQ-AUTH-031); without it the segment is accepted and ignored and the
reply has no public keys [OAS] 380-384, 4343-4347. The library does not
probe the policy (the C-SDK does the same); a caller that needs to know
reads the device configuration. With public keys a page ends after 3
ML-KEM / ML-DSA public keys, so `listed` is then smaller than the limit and
the walk continues from `offset + listed` [OAS] 4349-4351 — the walk rule
of REQ-KEY-004 already covers it. Introduced in M4.

**Acceptance criteria:**
- [ ] With the public-key option the request path is
      `/api/keymgmt/list/{offset}/{limit}/pubkey`, the limit being the
      caller's count or 15; the scope is `keymgmt:list`; without the option
      the paths of REQ-KEY-004 are unchanged.
- [ ] Each entry carries `pubkey` (bytes) when the reply has one; a reply
      without public keys is a normal page, not an error.
- [ ] The iteration helper of REQ-KEY-004 takes the same option and returns
      every record once across a page cut by the 3-PQC-key limit — unit
      test with a short page followed by further pages.
- [ ] The operation is in the conformance and coverage lists (REQ-API-017);
      its TSDoc states the policy, the record kinds that get a public key
      and the page cut.
- [ ] Live on the local virtual HEM, policy 0x7 leg: the public keys of an
      `ED25519`, a `SECP256R1` and an imported X25519 key equal the ones get
      returns; with four `MLKEM768` keys the helper returns all of them.
- [ ] Live on the local virtual HEM, policy 0x0 leg: the same call succeeds
      and no entry carries a public key.
- [ ] (M4B) on the physical 1.3.1 device the reply matches the policy it was
      provisioned with.
