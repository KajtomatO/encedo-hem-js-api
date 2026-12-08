---
id: REQ-KEY-004
title: Paged key listing
status: verified
priority: must
revision: 7
source: start_point §3; start_point M1.4; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 4122-4329 list routes, 4127-4134 record set, 4149-4152 paging, 4205-4234 statuses, 9008-9036 offset / limit, 11332-11361 envelope); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-KEY-005", "REQ-API-006"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Paged key listing

The library SHALL provide one paged operation for listing keys that covers
`GET /api/keymgmt/list`, `GET /api/keymgmt/list/{offset}` and `GET
/api/keymgmt/list/{offset}/{limit}`.

**Rationale:** The three paths differ only in which parameters are given.
One operation with an offset and a page size is simpler, and the device
never returns more than 15 keys per page [OAS] 9023-9036, 11363-11365. The
public-key form of the listing is REQ-KEY-010.

Firmware 1.3.1 [OAS]:
- the envelope has a new required counter `invalid` — records whose flash
  CRC fails; in a listing they take a page slot and are absent from `list`
  11338, 11347-11354;
- `listed` is the number of page slots used (entries + `invalid`), so the
  next page starts at `offset + listed` until `offset + listed >= total`
  4149-4152, 11358-11361. Advancing by the number of entries would re-read
  a record after an unreadable one, and a page of only unreadable records
  would end the walk early — the C-SDK changed its walk the same way;
- `deleted` counts the holes in the whole storage 11344-11346;
- the offset is at most 999999999, else 400 9008-9021;
- records are listed in write order, oldest first; the listing includes
  the TLS key and certificate (`GENERIC_DER`), on EPA the attestation
  records, and the `EXTAID` pairing records 4127-4132; an update moves a
  record to the end 11335-11337 (REQ-KEY-006);
- repository failures are 500 (was 406) 4229-4233.

The virtual HEM has no CRC-failed records, so the slot rule is
unit-tested only. Introduced in M1; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The scope used is `keymgmt:list`; any offset from 0 to 999999999 and any
      count from 1 to 15 produce a valid request — STEP-M4A-100 (2026-11-29):
      `tests/unit/keys-list-search.test.ts`.
- [x] A count outside 1..15, or an offset that is negative, not an integer or
      above 999999999, raises `HemValidationError` with zero `fetch` calls —
      STEP-M4A-100 (2026-11-29): `tests/unit/keys-list-search.test.ts`,
      `tests/unit/conformance.test.ts`.
- [x] A page contains `offset`, `total`, `listed`, `deleted`, `invalid` (0
      when the reply omits it) and the keys, each with `kid`, `type`, `label`,
      `created`, `updated` and `descr` (bytes) when present — STEP-M4A-100
      (2026-11-29): `KeyPage.invalid`; `tests/unit/keys-list-search.test.ts`,
      `tests/unit/conformance.test.ts`.
- [x] An iteration helper walks all pages, advancing by `listed`, and stops
      when `listed` is 0 or `offset + listed` reaches `total` — never merely
      because a page is short; unit-tested with a page holding unreadable
      records and with a page of only unreadable records — STEP-M4A-100
      (2026-11-29): `listAll` advances by `listed`;
      `tests/unit/keys-list-search.test.ts`.
- [x] The documentation states the record order, which system and pairing
      records appear, and the meaning of the four counters; no TSDoc says that
      labels and descriptions are available only here — STEP-M4A-100
      (2026-11-29): TSDoc of `keys.list`, `keys.listAll`, `KeyPage`.
- [x] (M1B) all keys of the test device are listed across at least two
      pages — firmware 1.2.2 record, kept as history. 2026-10-09: 16 keys,
      pages of 15 and 1; `listAll` returned all 16, no duplicates. The
      device also reported `deleted: 727` (records marked deleted, skipped
      by the listing).
- [x] Live on the local virtual HEM: with more than 15 records, the helper
      returns every record once, across at least two pages; each reply carries
      the four counters — STEP-M4A-100 (2026-11-29), run 20261129T084519Z,
      both policy legs: `tests/integration/keys.test.ts` (17 records, pages of
      15 and 2; the search envelope lacks `invalid` on the simulator,
      difference row D-18).
- [x] (M4B) the same on the physical 1.3.1 device. — STEP-M4B-010, integration
      run 2026-12-05 (`tests/integration/keys.test.ts`): 17 records across
      pages of 15 and 2, `listAll` 17, none unreadable; each reply carried the
      four counters (`deleted` 126, `invalid` 0).
