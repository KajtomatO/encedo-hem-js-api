---
id: REQ-API-017
title: Coverage document for the 94 operations of OAS 1.3.1
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (standing approval; bind every non-DIAG operation, DIAG routes out of scope — a decision taken by Claude under that approval); ref/api/hem-api-1.3.1.yaml (94 operationIds under `paths`, OAS 626-8948; OAS 34 DIAG builds); ref/api/README.md (SHA-256 of the vendored file)
depends_on: []
supersedes: REQ-API-014
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#10-milestones"]
---

# Coverage document for the 94 operations of OAS 1.3.1

The repository SHALL contain a coverage document that maps every operation
of the vendored 1.3.1 reference either to the public call that sends it or
to a stated reason why it is out of scope.

**Rationale:** The 1.3.1 description has 94 operations (operationIds under
`paths`, [OAS] 626-8948): 17 under `/api/diag/` and 77 outside it. Four of
the 77 exist only in diagnostic builds as well — `GET
/api/system/upgrade/install_bl`, `POST /api/system/upgrade/upload_bootldr`,
`GET /api/system/upgrade/erase_cut/{us}` and `GET
/api/system/upgrade/res_stat`; the release images are built without DIAG
and answer 404 for them [OAS] 34. The user decided to bind every non-DIAG
operation and to keep the DIAG routes out of scope (user decision
2026-11-29), so 73 operations are bound and 21 are out of scope. Compared
with the 58 operations of 1.2.2, 15 are new and one path is renamed
(`list/{offset}/{count}` → `list/{offset}/{limit}`). Several operations are
hidden behind one call (path variants of the key and log listings, the
three unlock paths, the two random paths, attestation with and without a
nonce, the logger key with and without a nonce, the two check-in steps, the
login challenge and proof), so coverage has to be shown explicitly rather
than counted. Introduced in M4.

**Acceptance criteria:**
- [x] A unit test reads every operationId of `ref/api/hem-api-1.3.1.yaml`
      (94) and fails if any is missing from the document. — STEP-M4A-010 (2026-11-29),
      `tests/unit/coverage-doc.node.test.ts`.
- [x] The same test fails unless exactly the 21 DIAG-only operations (the 17
      under `/api/diag/` and the four `upgrade` sub-routes named above) are
      marked out of scope, each with its reason, and every other operation
      names a public call. — STEP-M4A-270 (2026-11-30): the `pending (STEP-…)`
      tolerance is gone; 73 bound rows each name calls of the public
      surface, every bound operation description is named by its row;
      `tests/unit/coverage-doc.node.test.ts` (negative run: a pending row
      fails).
- [x] No row says that an operation is not sent: the plain `GET
      /api/storage/unlock` (mode taken from the token scope) is reachable
      through a public call like the two suffixed paths. — STEP-M4A-270
      (2026-11-30): `storage.unlock(slot, access, { plainPath: true })` (bound by
      STEP-M4A-210); `tests/unit/coverage-doc.node.test.ts`.
- [x] Path variants covered by one call are listed under that call. —
      STEP-M4A-270 (2026-11-30): section "One call, several operations" of
      `docs/COVERAGE.md` (eight calls: `auth.login`, `system.checkin`,
      `system.attestation`, `keys.list`, `keys.listAll`, `crypto.random`,
      `storage.unlock`, `logger.list`); the test derives the list from the
      rows and fails on a missing or incomplete entry.
- [x] Each row names the milestone of its call (M1 to M4). — STEP-M4A-270
      (2026-11-30): one milestone per call (`M1; `keys.createWithRecord` M4`
      for a row whose calls differ), checked against the
      `Introduced in M<n>.` of each call's emitted documentation;
      `tests/unit/coverage-doc.node.test.ts`.
- [x] The test checks that the SHA-256 of `ref/api/hem-api-1.3.1.yaml`
      equals the value recorded in `ref/api/README.md`. — STEP-M4A-010 (2026-11-29),
      `tests/unit/coverage-doc.node.test.ts`.
