---
id: REQ-API-016
title: Migration notes from 0.2.1 to 1.0.0
status: verified
priority: must
revision: 6
source: user decision 2026-11-29 (standing approval; breaking changes allowed in 1.0.0 with migration notes); ref/api/hem-api-1.3.1.yaml (OAS 108, 339, 346, 434-438, 452-463, 478-480, 11397-11415, 11662-11679, 11708-11709); https://github.com/KajtomatO/encedo-hem-c-api (its "Migrating from 1.x" notes as the model)
depends_on: ["REQ-API-015"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#10-milestones"]
---

# Migration notes from 0.2.1 to 1.0.0

The migration notes of release 1.0.0 SHALL list every removal, incompatible
change and changed outcome of the public API between 0.2.1 and 1.0.0.

**Rationale:** The one breaking release is only acceptable to a consumer if
it says what moved (user decision 2026-11-29). The surface snapshot catches
removed and retyped exports, but not an outcome that changed under an
unchanged signature: a different error class, a different byte format, a
call that now does something else with the same input. Those are listed by
hand. The items the 1.3.1 contract forces are known now:

- the error class and `code` of a device 404 (not found, [OAS] 346, 434)
  and of a 503 (REQ-API-002);
- verify calls: an invalid signature or MAC is the device's 200
  `verified: false` ([OAS] 339), no longer a 406;
- ECDSA signatures in and out are raw `r || s`, not DER ([OAS] 436);
- `DeviceConfig.devid` removed ([OAS] 437);
- the ECB cipher algorithms removed ([OAS] 11708-11709);
- the agreed-key derivation input of cipher / wrap is `hkdf_ctx` plus
  `hkdf_salt`, not `ctx` ([OAS] 11662-11679);
- key update works field by field — an absent description is kept
  ([OAS] 478-480);
- the label and description limits 64 characters / 128 bytes
  ([OAS] 11397-11415);
- the firmware upload refuses an image of exactly 3 MiB ([OAS] 108);
- the CSR fields as bytes (REQ-API-004);
- firmware 1.3.x only; a device upgraded from 1.2.2 cannot read its key
  storage and must be wiped and initialised again ([OAS] 452-463).

Each M4A step that changes the surface or an outcome adds its items in the
same commit. Introduced in M4.

**Acceptance criteria:**
- [x] The notes are one document in `docs/`, linked from the README and from
      the CHANGELOG entry of 1.0.0. — STEP-M4A-010 (2026-11-29): `docs/MIGRATION-1.0.md`, linked
      from the README and the `Unreleased — 1.0.0` entry.
- [x] A unit test compares `tests/surface/public-api-0.2.1.txt` with the
      current surface and fails when a removed or changed entry is not
      named in the notes. — STEP-M4A-010 (2026-11-29), `tests/unit/migration-notes.node.test.ts`
      (negative run recorded in the step evidence).
- [x] The notes list every changed outcome of the rationale, each with what
      a 0.2.1 caller has to change. — STEP-M4A-010 (2026-11-29); items not yet in the code are
      marked planned with their step, and each step updates its item.
      STEP-M4A-270 (2026-11-30): every item is in the code; the done /
      planned markers and step ids are removed (a test refuses them) and the
      upgrade path from 1.2.2 is complete (wipe over plain HTTP, provision,
      TLS recovery; 1.2.x-derived keys and agreed-key ciphertexts,
      [OAS] 452-463, 5155-5162); `tests/unit/migration-notes.node.test.ts`.
- [x] The notes are re-checked against the `1.0.0-rc.1` build at the M4A
      gate (STEP-M4A-290) and against the final build at the release gate
      (STEP-M4B-020). — STEP-M4A-290 (2026-11-30), the M4A part:
      against the `1.0.0-rc.1` build of 061df80 the notes-vs-surface test
      passes (every removed or changed 0.2.1 entry named), the changed-outcome,
      upgrade-path and link tests pass, and the surface did not change at the
      gate (`npm run surface:update` added nothing), so no item was added.
      STEP-M4B-020 (2026-12-09), against the build of version 1.0.0 (the
      surface equal to the frozen one, REQ-API-015): `tests/unit/migration-notes.node.test.ts` passes
      (every removed or changed 0.2.1 entry named, the changed outcomes,
      the upgrade path, the links). What came after `1.0.0-rc.1` needs no
      item: STEP-M4B-030 only appends text to the messages of some device
      errors (class, status, operation, body and the old message as the
      prefix unchanged), STEP-M4B-040 adds the `./package.json` subpath
      (an addition), STEP-M4B-050 changes a test only. Two sentences were
      stale and are corrected: the TLS-recovery item said the provisioning
      cloud's acceptance "is checked on a physical device before 1.0.0";
      that check is carried by user decision (difference-log row D-27). The
      mobile-approval item said whether the Encedo app echoes `ctx` "is not
      yet confirmed on a real phone"; on the unit (2026-12-05) its replies
      to requests with `ctx` were refused with 401 (row D-33, settled). The
      same wording in the TSDoc of `MobileApprovalOptions.ctx` and
      `ApprovalDetails.ctx` is corrected too (comments only; the surface
      snapshot is unchanged).
