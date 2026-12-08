---
id: REQ-KEY-006
title: Change a key's label or description
status: verified
priority: must
revision: 6
source: start_point §4; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 478-483 update per field, 4883-5007 update, 4898-4904 rewrite, 4906-4915 read-only and pairing records, 4959-4998 statuses, 11509-11538 request); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-002", "REQ-API-019", "REQ-KEY-014"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Change a key's label or description

The library SHALL provide a call for `POST /api/keymgmt/update` that
changes a key's label, its description, or both, each field on its own: a
field the caller leaves out keeps its stored value, and an empty
description removes the stored one.

**Rationale:** Firmware 1.3.1 updates field by field: an absent `label` or
`descr` is kept, `descr: ""` removes the description, a base64 string
replaces it, and a request with neither field is a 400 [OAS] 478-483,
4889-4894, 11515-11538. Under firmware 1.2.2 the device rewrote the whole
record (the label required, an absent description cleared), so the 0.2.1
call required both and *omitted* `descr` to clear it — on 1.3.1 that
omission silently keeps the description. The call therefore sends
`descr: ""` for an empty description and makes both fields optional; the
changed outcome is a migration-notes item (REQ-API-016). The C-SDK made the
same change (keep / set / remove).

Further 1.3.1 rules [OAS]:
- an unknown key id is 404 4977-4979; nothing is written when the record
  cannot be read 4895-4896;
- `GENERIC_DER` system records are read-only (409) 4906-4909; a pairing
  record (`EXTAID` description) takes a new label but any `descr`, also
  `""`, is a 409 — unpairing is the delete 4911-4915;
- the rewritten record moves to the end of the listing 4898-4899; the
  virtual HEM keeps its position (C-SDK difference log), so the library
  documents "do not rely on list order";
- 406 is a storage error, also when the new attributes are already
  applied but a cleanup of a leftover copy failed 4900-4904, 4981-4988.

The label limit and the description limit are REQ-API-005; the reserved
`EXTAID` prefix is REQ-KEY-014; this call is the stated exception of
REQ-API-019. Introduced in M2; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid}` plus `label` when given and `descr` when given —
      the base64 of the bytes, or `""` for an empty array; the scope used is
      `keymgmt:upd` — unit-tested for label only, description only, both,
      and an empty description. STEP-M4A-110 (2026-11-29):
      `tests/unit/keys-update-import-derive.test.ts`,
      `tests/unit/conformance.test.ts`.
- [x] A call with neither a label nor a description raises
      `HemValidationError` with zero `fetch` calls — STEP-M4A-110
      (2026-11-29): parameter `params`;
      `tests/unit/keys-update-import-derive.test.ts`.
- [x] A 404 raises the not-found class of REQ-API-002; a 409 raises
      `HemDeviceStateError` whose message names a read-only system record
      or a pairing record among the causes — STEP-M4A-110 (2026-11-29):
      `HemNotFoundError`; the 409 message names `GENERIC_DER`, a paired
      authenticator record given a `descr` (unpair with `keys.delete`),
      storage full and busy / not initialised; a 503 keeps its remote-lock
      message; `tests/unit/keys-update-import-derive.test.ts`.
- [x] The documentation states the per-field semantics, the read-only and
      pairing-record 409s (unpair with the delete), and that the record may
      move in the listing; the migration notes (REQ-API-016) state that an
      empty description now removes it explicitly and that the label is
      optional — STEP-M4A-110 (2026-11-29): TSDoc of `KeysApi.update` and
      `UpdateKeyParams`; `docs/MIGRATION-1.0.md` "Key update works field by
      field" (`UpdateKeyParams.label`, `UpdateKeyParams.descr`).
- [x] (M2B) a test key's label and description are changed and read back
      through list; clearing the description is confirmed — firmware 1.2.2
      record, kept as history. Live 2026-10-27 (STEP-M2B-010): the renamed
      key listed with the new label and a 19-byte description; after an
      update with an empty description the list entry has no `descr` at
      all; an unknown key id → 406.
- [x] Live on the local virtual HEM: an update with only a label keeps the
      description; one with only a description keeps the label; an empty
      description removes it; each is read back through get; an unknown key
      id → not-found class — STEP-M4A-110 (2026-11-29), run
      20261129T092347Z, both policy legs:
      `tests/integration/keys-m2.test.ts`; the updated key kept its list
      position on the virtual HEM (difference row D-19).
- [x] (M4B) the same on the physical 1.3.1 device, and whether an updated
      record moves to the end of the listing ([OAS] 4898-4899) is recorded
      in the difference log. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/keys-m2.test.ts`): a label-only update kept the
      17-byte description, a description-only update kept the label and its
      19 bytes were read back, an empty description removed it (in get and
      list); an unknown key id 404 `HemNotFoundError` for a rename and a
      removal. After the label-only update the key moved to the end of the
      listing, from fourth to fifth of five records, as the reference says;
      recorded in `docs/FW-1.3.1-DIFFERENCES.md`, row D-19.
