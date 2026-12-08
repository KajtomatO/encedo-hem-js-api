---
id: REQ-KEY-002
title: Read one key
status: verified
priority: must
revision: 7
source: start_point §3; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 4546-4648 get, 11218-11308 KeyObject, 286 and 4563-4566 scopes, 377-378 KIDs); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-006", "REQ-API-002", "REQ-KEY-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Read one key

The library SHALL provide a call for `GET /api/keymgmt/get/{kid}` that
returns the stored record of one key — its creation and update times, type,
label, description and public part — as far as the device provides them.

**Rationale:** A consumer reads a key to learn its type and, for asymmetric
keys, its public key. Private material is never returned [OAS] 4132, 437.
Firmware 1.3.1 returns the same record as the listing, without `kid`:
`created`, `type` (the flag form, as in the list), `label`, `descr`,
`updated` and the public part [OAS] 4552-4561, 11218-11226:
- asymmetric keys and imported public keys: `pubkey`;
- `PKEY,GENERIC_DER` records (TLS private key, EPA attestation key): only
  `pubkey`, the compressed SEC1 point of the EC key — the DER is never
  returned;
- `CERT,GENERIC_DER` records: `der`, the certificate DER;
- symmetric keys (HMAC, `SHA1`, AES): metadata only.

Under firmware 1.2.2 the reply had neither the label nor, in practice, the
description (the M1B record below); that limitation is gone. An unknown key
id is now 404 [OAS] 4627-4630; 406 means a storage read error — and, when
the key storage is full to its last chunk or the walk meets a corrupted
record length, also for a key id that does not exist [OAS] 4631-4637. The
scope `keymgmt:use:<kid>` is compared case-sensitively with the path text
[OAS] 286, 4563-4566; the library sends the key id in lower case in both
places. Only `updated` stays required in the reply; the other fields are
read when present (REQ-API-006). Introduced in M1; revised in M4 for
firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The scope used is `keymgmt:use:<kid>`, with the key id in lower case in
      the path and in the scope, also when the caller gives upper case —
      STEP-M4A-100 (2026-11-29): `tests/unit/keys-create-get.test.ts`.
- [x] The result contains `updated`, and `created`, `type`, `label`, `descr`
      (bytes), `pubkey` (bytes) and `der` (bytes) when present — unit-tested
      with the [OAS] examples 4587-4612 (P-256 pair, TLS certificate, AES key)
      — STEP-M4A-100 (2026-11-29): `tests/unit/keys-create-get.test.ts` (the
      three examples, `KeyDetails.created` and `label` added).
- [x] A 404 raises the not-found class of REQ-API-002; a 406 raises
      `HemOperationFailedError` whose message names a storage read error —
      STEP-M4A-100 (2026-11-29): `tests/unit/keys-create-get.test.ts`.
- [x] The documentation states the public part per record kind (list above),
      the public-key formats ([OAS] 11296-11308), and the 404 / 406 meanings;
      no TSDoc still says that label or description come only from list or
      search — STEP-M4A-100 (2026-11-29): TSDoc of `keys.get` and
      `KeyDetails`.
- [x] (M1B) a created key is read back; which fields the test device returns
      is recorded — firmware 1.2.2 record, kept as history. 2026-10-09: for
      `AES256` and `SHA2-256` keys created with a description, `get`
      returned only `updated` and `type`; no label and no description, no
      `pubkey` for these symmetric keys.
- [x] Live on the local virtual HEM: a key created with a label and a
      description is read back with both, its `type` equal to the list
      entry's; an `ED25519` key returns a 32-byte `pubkey`; the TLS key record
      (`PKEY,GENERIC_DER`) returns a 33-byte compressed point and no `der`;
      the TLS certificate record returns `der`; an unknown key id → not-found
      class — STEP-M4A-100 (2026-11-29), run 20261129T084519Z, both policy
      legs: `tests/integration/keys.test.ts` (the TLS key record
      `ATT,PKEY,GENERIC_DER`, its point starting 0x02 or 0x03; the certificate
      DER).
- [x] (M4B) the same on the physical 1.3.1 device. — STEP-M4B-010, integration
      run 2026-12-05 (`tests/integration/keys.test.ts`): label and description
      read back, the `type` equal to the list entry's; an `ED25519` key a
      32-byte `pubkey`; the TLS key record (listed `PKEY,GENERIC_DER`, without
      `ATT`) a 33-byte compressed point starting 0x03 and no `der`; the TLS
      certificate 2565 bytes of `der`; an unknown key id 404
      `HemNotFoundError`.
