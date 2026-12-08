---
id: REQ-KEY-010
title: Key listing with public keys
status: verified
priority: must
revision: 3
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
- [x] With the public-key option the request path is
      `/api/keymgmt/list/{offset}/{limit}/pubkey`, the limit being the
      caller's count or 15; the scope is `keymgmt:list`; without the option
      the paths of REQ-KEY-004 are unchanged. — STEP-M4A-130 (2026-11-29): `keys.list({ withPubkey: true })` sends `/list/{offset ?? 0}/{count ?? 15}/pubkey` (spec `KEY_LIST_PUBKEY`, scope `keymgmt:list`, HTTPS only); without the option the paths are unchanged (tests/unit/keys-extras.test.ts).
- [x] Each entry carries `pubkey` (bytes) when the reply has one; a reply
      without public keys is a normal page, not an error. — STEP-M4A-130 (2026-11-29): `KeyEntry.pubkey` read when sent; a page without public keys is a normal page; a non-base64 `pubkey` is `HemProtocolError` (unit).
- [x] The iteration helper of REQ-KEY-004 takes the same option and returns
      every record once across a page cut by the 3-PQC-key limit — unit
      test with a short page followed by further pages. — STEP-M4A-130 (2026-11-29): `keys.listAll({ withPubkey: true })` (`ListAllKeysOptions`); unit test with a page cut after 3 ML-KEM keys followed by a further page: 7 records once each.
- [x] The operation is in the conformance and coverage lists (REQ-API-017);
      its TSDoc states the policy, the record kinds that get a public key
      and the page cut. — STEP-M4A-130 (2026-11-29): `KEY_LIST_PUBKEY` in `KEYMGMT_OPERATIONS` with its conformance sample; `docs/COVERAGE.md` row bound to `keys.list` / `keys.listAll`; the TSDoc of `keys.list`, `keys.listAll` and `KeyEntry.pubkey` states the policy, the record kinds and the page cut.
- [x] Live on the local virtual HEM, policy 0x7 leg: the public keys of an
      `ED25519`, a `SECP256R1` and an imported X25519 key equal the ones get
      returns; with four `MLKEM768` keys the helper returns all of them. — STEP-M4A-130 (2026-11-29): run 20261129T103553Z (`tests/integration/keys-extras.test.ts`): ED25519 32 B, SECP256R1 33 B, imported X25519 32 B equal get's; four MLKEM768 1184 B all returned by the walk; a page from the first ML-KEM key lists 3.
- [x] Live on the local virtual HEM, policy 0x0 leg: the same call succeeds
      and no entry carries a public key. — STEP-M4A-130 (2026-11-29): run 20261129T103553Z: the walk and the page succeed, no entry carries a public key.
- [x] (M4B) on the physical 1.3.1 device the reply matches the policy it was
      provisioned with. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/keys-extras.test.ts`), policy with `pubkey_in_list`:
      the public keys of an `ED25519` (32 B), a `SECP256R1` (33 B) and an
      imported X25519 key (32 B) equal get's; four `MLKEM768` keys (1184 B)
      all returned by the walk; a page from the first ML-KEM key lists 3.
