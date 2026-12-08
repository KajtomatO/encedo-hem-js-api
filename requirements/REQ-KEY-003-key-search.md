---
id: REQ-KEY-003
title: Find keys by description
status: verified
priority: must
revision: 7
source: start_point §3; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 4411-4544 search, 4420-4425 pattern, 4435-4442 access, 4450-4454 paging, 4529-4530 404, 11338-11361 envelope, 11422-11452 request); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-002", "REQ-KEY-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#11-risks--open-questions"]
---

# Find keys by description

The library SHALL provide a call for `POST /api/keymgmt/search` that finds
keys whose description starts with, ends with or contains given bytes.

On the wire the pattern is the strict base64 of 1 to 128 bytes, with a
leading `^` for a prefix match or a trailing `$` for a suffix match; no
marker is a substring match [OAS] 4420-4425, 11426-11435. The device
compares the decoded bytes; a record without a description, or with a
shorter one, never matches [OAS] 4423-4425.

**Rationale:** Key ids are assigned by the device, so a consumer that
restarts finds its root keys again by the description it gave them.
Firmware 1.3.1 [OAS]:
- the pattern is 1..128 decoded bytes (was 64) 4424; `offset` and `limit`
  are JSON numbers 0..65535, `limit` capped at 15 11437-11452;
- `offset` skips matching records; `total` counts every valid record of
  the storage, not the matches; `listed` is the number of entries 4450-4454,
  11355-11361;
- no match is a 200 with an empty page, and a 404 means only a route
  mismatch (a query string) 4529-4530 — so the 1.2.2-era remap of a 404 to
  an empty result goes;
- the new `type` / `mode` filters and `return_pubkey` are REQ-KEY-011 and
  REQ-KEY-012.

The anonymous prefix search (no token, a `^` pattern of at least 6 bytes,
`allow_keysearch` on) [OAS] 4435-4442 is deliberately not bound: the
library always authenticates, as the C-SDK does — decision by Claude under
the standing approval of 2026-11-29, recorded in the coverage document
(REQ-API-017). The `EXTAID` refusal of REQ-KEY-014 does not apply to a
search pattern; `^EXTAID` is how pairing records are found [OAS] 4472-4475.
Introduced in M1; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{descr}` plus `offset` and `limit` when given; the scope
      used is `keymgmt:search`; the result is a page with `total` and the
      matching keys.
- [x] An empty pattern or one longer than 128 bytes, an offset outside
      0..65535 or not an integer, or a limit outside 1..15 raises
      `HemValidationError` with zero `fetch` calls; a 128-byte pattern and an
      `EXTAID` pattern are sent — STEP-M4A-100 (2026-11-29):
      `validateSearchPattern`; `tests/unit/keys-list-search.test.ts`,
      `tests/unit/validate.test.ts`, `tests/unit/conformance.test.ts`.
- [x] No match is the device's 200 with an empty page; a 404 is not remapped
      and raises the not-found class of REQ-API-002 — unit test — STEP-M4A-100
      (2026-11-29): the 404 remap removed;
      `tests/unit/keys-list-search.test.ts`.
- [x] A helper returns the keys whose description equals given bytes
      exactly, by searching with a prefix and comparing the results.
- [x] The helper stops only on a page with no entries or when the offset
      reaches `total`, never merely because a page is short — STEP-M4A-100
      (2026-11-29): `findByDescription` advances by `listed`;
      `tests/unit/keys-list-search.test.ts`.
- [x] The documentation states the pattern limits, that `total` is the storage
      size, that a 404 is an error, and that the anonymous search is not used
      — STEP-M4A-100 (2026-11-29): TSDoc of `keys.search`, `SearchKeysParams`,
      `KeyPage.total`.
- [x] (M1B) a key created with a description is found again by it —
      firmware 1.2.2 record, kept as history. 2026-10-09:
      `findByDescription` returned exactly that key.
- [x] (M1B) prefix searches with needles of 1, 2 and 3 bytes are probed and
      the results recorded (ARCHITECTURE.md §11, risk 10) — firmware 1.2.2
      record, kept as history. 2026-10-09: prefix needles of 1 to 6 bytes, a
      3-byte suffix and `contains` needles at aligned and unaligned byte
      offsets all found the key, including a description built so that a
      base64-text comparison would miss (stored `e2 ff ff fe …`, needle
      `e2` = `^4g==`). The device compares decoded bytes; risk 10 does not
      hold (quirk 8 corrected). Also: a search with no match answers an
      empty list with `total` = the repository's record count (16), not 0.
- [x] Live on the local virtual HEM: a key created with a 128-byte description
      is found by a prefix, a suffix and a substring pattern and by
      `findByDescription`; a pattern that matches nothing gives an empty page
      whose `total` is the record count — STEP-M4A-100 (2026-11-29), run
      20261129T084519Z, both policy legs: `tests/integration/keys.test.ts`.
- [x] (M4B) the same on the physical 1.3.1 device, including an unaligned
      substring pattern. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/keys.test.ts`): a 128-byte description found by a
      prefix, a suffix and a substring (7 bytes at offset 61); the bytes `ff
      fe 10` found at the unaligned byte offset 2; a pattern that matches
      nothing gave an empty page whose `total` is the record count (16).
