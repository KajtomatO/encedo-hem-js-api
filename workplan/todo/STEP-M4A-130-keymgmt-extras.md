---
id: STEP-M4A-130
title: "Key-management extras: list with public keys, search type/mode/return_pubkey filters, create and derive return the stored record"
milestone: M4A
implements: ["REQ-KEY-010", "REQ-KEY-011", "REQ-KEY-012", "REQ-KEY-013", "REQ-TEST-014"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-100"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** A caller can list keys with their public keys, search by type and usage flags with public keys on request, and receive the stored record from create and derive; the policy-gated replies are asserted per policy leg.

**Notes:**
- `GET /api/keymgmt/list/{offset}/{limit}/pubkey` [OAS] 4331-4410 (keys
  added only with policy `pubkey_in_list`, otherwise accepted and ignored,
  4343-4347); search filters `type`, `mode` and `return_pubkey`
  [OAS] 4411-4545 (public keys only with `pubkey_in_search`, 4455-4459);
  create/derive reply `KeymgmtCreateReply` with the record and `pubkey` on
  request [OAS] 5225-5239, `return_pubkey` 11637-11640; public keys in
  replies [OAS] 11296-11308.
- `src/api/keymgmt.ts`: `KEY_LIST_PUBKEY` spec (scope `keymgmt:list`,
  TLS-only, added to `KEYMGMT_OPERATIONS`), `list({ withPubkey })` /
  `listAll`, `KeyEntry.pubkey?`, `SearchKeysParams.type/mode/returnPubkey`,
  a record-returning create and derive (additive; name chosen in the step,
  e.g. a result object carrying `kid` and `record?`). Coverage rows turn.
- REQ-TEST-014: the live tests read the policy from `system.config()` and
  assert the branch it prescribes; none skips because of it.
- Unit: request paths and bodies; parsing with and without `pubkey`.
  Live (integration, both legs): list and search with public keys present
  on the `0x7` leg and absent on the `0x0` leg; create returns the record.
- `(M4B)`: REQ-KEY-010 and 012 against the unit's own policy. Size M.

**Definition of done**
- [ ] `/pubkey` listing, search filters and record-returning create/derive bound; both policy branches asserted live.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
