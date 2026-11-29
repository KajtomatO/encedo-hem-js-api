---
id: REQ-KEY-014
title: Reserved EXTAID description prefix refused
status: approved
priority: must
revision: 2
source: user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 478-483 changes, 4767-4768 create, 4915 update, 5038-5040 import, 5170-5172 derive, 11406-11415 KeymgmtDescr, 11285-11295 pairing descriptions); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-API-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Reserved EXTAID description prefix refused

Key create, import, derive and update SHALL refuse, before sending, a
description whose first six bytes are the ASCII text `EXTAID`.

**Rationale:** A paired authenticator app is stored as a key record whose
description is `EXTAID` followed by the pairing id [OAS] 11285-11295.
Firmware 1.3.1 reserves the prefix: a description that starts with it is a
400 in create, import, derive and update [OAS] 478-483, 4767-4768, 4915,
5038-5040, 5170-5172, 11406-11415 (an imported X25519 key with it used to
be taken as a paired authenticator). Refusing it locally gives the caller
a precise error, as for the other description limits of REQ-API-005; the
C-SDK refuses it client-side too. The rule is about the prefix only: five
bytes `EXTAI`, or `EXTAID` later in the description, are ordinary. A search
pattern is not a description: `^EXTAID` stays the way to find pairing
records (REQ-KEY-003). Introduced in M4.

**Acceptance criteria:**
- [x] For each of the four calls a description starting with `EXTAID` raises
      `HemValidationError` naming `descr`, with zero `fetch` calls —
      STEP-M4A-100 (2026-11-29): `validateKeyDescription` /
      `validateDescription`; `tests/unit/keys-create-get.test.ts`,
      `tests/unit/keys-update-import-derive.test.ts`,
      `tests/unit/validate.test.ts`.
- [x] A description `EXTAI`, one with `EXTAID` at byte 1, and a search pattern
      `EXTAID` are sent — STEP-M4A-100 (2026-11-29):
      `tests/unit/keys-create-get.test.ts`,
      `tests/unit/keys-list-search.test.ts`, `tests/unit/validate.test.ts`.
- [x] Live on the local virtual HEM: a key created with the description
      `xEXTAID` is listed with it unchanged — STEP-M4A-100 (2026-11-29), run
      20261129T084519Z, both policy legs: `tests/integration/keys.test.ts`.
