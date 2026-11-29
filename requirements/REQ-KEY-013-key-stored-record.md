---
id: REQ-KEY-013
title: Stored record returned by key create and key derive
status: approved
priority: must
revision: 2
source: user decision 2026-11-29 (standing approval; bind every non-DIAG 1.3.1 operation); ref/api/hem-api-1.3.1.yaml (OAS 4823-4838 create reply, 5225-5239 derive reply, 11388-11395 KeymgmtCreateReply, 11504-11507 and 11637-11640 return_pubkey); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-KEY-001", "REQ-KEY-009", "REQ-KEY-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#6-protocol-bindings"]
---

# Stored record returned by key create and key derive

The library SHALL provide record-returning forms of key create and key
derive that return the new key id together with the stored record the
device reports, including the public key when the caller asks for it.

**Rationale:** Firmware 1.3.1 answers create and derive with the key id and,
when the read-back from flash succeeds, the stored record (`created`,
`type`, `label`, `descr`, `updated`); `return_pubkey: true` adds the public
key of an asymmetric key [OAS] 4823-4838, 5225-5239, 11388-11395. A caller
that creates a key pair and needs its public key saves the get. The record
shape is that of get (REQ-KEY-002) plus `kid`. The existing calls keep
returning the bare key id: the forms are separate calls, so no consumer of
create or derive has to change (decision by Claude under the standing
approval of 2026-11-29; the C-SDK adds an optional output to its call).
When the read-back fails the reply is `kid` only [OAS] 4824-4826; that is
a success with no record, not an error. Introduced in M4.

**Acceptance criteria:**
- [x] Each form takes the parameters of its base call plus an optional
      public-key flag, applies the same validation, and sends
      `return_pubkey: true` only when the flag is set — unit-tested. — STEP-M4A-130 (2026-11-29): `keys.createWithRecord(CreateKeyWithRecordParams)` / `keys.deriveWithRecord(DeriveKeyWithRecordParams)` share the validation and error mapping of create / derive and send `return_pubkey: true` last only with `returnPubkey` (unit).
- [x] The result holds the key id and, when the reply has more than `kid`,
      the record parsed as get parses it (REQ-KEY-002), `pubkey` included;
      a `kid`-only reply gives a result without a record. — STEP-M4A-130 (2026-11-29): `CreatedKey { kid, record? }`; the record parsed by the get parser (`readDetails`); a `kid`-only reply gives no record; a record without `updated` is `HemProtocolError` naming the stored key (unit).
- [x] `keys.create` and `keys.derive` still return the key id string; the
      surface snapshot shows only additions for these calls. — STEP-M4A-130 (2026-11-29): the surface snapshot shows only additions for create / derive (`KeysApi.createWithRecord`, `KeysApi.deriveWithRecord`, `CreatedKey`, the two params types).
- [x] Live on the local virtual HEM: a `SECP256R1` key created with the
      flag returns a record whose type, label and description equal its
      list entry and whose public key equals get's; a derived `AES256` key
      returns its record without a public key. — STEP-M4A-130 (2026-11-29): run 20261129T103553Z, both legs: the SECP256R1 record's type, label, description and times equal its list entry and its 33-byte public key equals get's; a derived AES256 key returns its record `AES256` without a public key (a derived CURVE25519 key returns its public key, equal to get's).
