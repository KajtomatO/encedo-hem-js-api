---
id: REQ-SYS-010
title: Paged audit-log listing
status: verified
priority: must
revision: 6
source: start_point §4; start_point M2.4; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 8087-8227 the three list routes, 8090-8108 files, `total` and retention, 8110-8115 build, route and access, 8189-8216 `{limit}`, 9064-9076 `LoggerOffset` / `LoggerLimit`, 12809-12844 `LoggerListReply`)
depends_on: ["REQ-AUTH-005", "REQ-API-011"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Paged audit-log listing

The library SHALL provide one paged operation for listing audit-log file ids
that covers `GET /api/logger/list`, `GET /api/logger/list/{offset}` and
`GET /api/logger/list/{offset}/{limit}`.

**Rationale:** The three paths differ only in whether an offset and a page
size are given; one operation with an offset and a limit parameter is
easier to use and to iterate. Firmware 1.3.1 adds the `{limit}` segment
(1..999 999 999, 0 is 400, values over 128 capped at 128) and the reply
fields `offset`, `listed` (required) and `oldest`, `newest`, `current`
[OAS] 8189-8216, 9064-9076, 12809-12844. `total` now counts only the
downloadable files — not `log.tmp` and not the file of the current
session, whose id is `current` and which cannot be downloaded while open
[OAS] 8090-8104, 12817-12820; on 1.2.2 it counted every directory entry.
Ids are 8 hex digits of either case [OAS] 12838-12843, so the library
accepts both and returns them in lower case (the id case `logger.download`
sends). Offsets have at most 9 significant digits [OAS] 9064-9069. The
operation is PPA only [OAS] 8110. Introduced in M2; revised in M4 for
firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The scope used is `logger:get`; an offset of zero and a non-zero
      offset each produce a valid request — `logger.list({ offset })`:
      `/api/logger/list` without an offset, `/list/{offset}` with one,
      STEP-M2A-070 (2026-10-27).
- [x] With a limit the request is `/api/logger/list/{offset}/{limit}` (offset
      0 when none is given); a limit of 0, a non-integer limit, and an
      offset or limit above 999 999 999 raise `HemValidationError` before
      sending — STEP-M4A-210 (2026-11-29): `tests/unit/logger.test.ts`, the boundary rows of
      `tests/unit/conformance.test.ts`.
- [x] The result contains `offset`, `total`, `listed` and the ids, plus
      `oldest`, `newest` and `current` when present; ids of 8 hex digits in
      either case are returned in lower case, an id of another shape raises
      `HemProtocolError` — STEP-M4A-210 (2026-11-29): `LogFileList`, `tests/unit/logger.test.ts`
      (`offset` and `listed` read as required, as OAS 12809-12811).
- [x] The documentation states the 1.3.1 meaning of `total` and `current`,
      how to page (until `offset` reaches `total` or a page is empty), and
      that the operation needs a PPA build — STEP-M4A-210 (2026-11-29): TSDoc of `logger.list`
      and `LogFileList`, `tests/unit/logger-storage-docs.node.test.ts`.
- [x] A negative or non-integer offset raises `HemValidationError`.
- [x] (M2B) the log files of the test device are listed — firmware 1.2.2
      record, kept as history. Live 2026-10-27 (STEP-M2B-060): `total` 64,
      64 ids on the first page (8 lower-case hex each), so no second page
      was needed.
- [x] Live on the local virtual HEM: a listing with limit 1 returns at most
      one id and `listed` ≤ 1; an offset equal to `total` returns an empty
      page; the fields present are recorded — STEP-M4A-210 (2026-11-29), run 20261129T170349Z, both legs: `total` 1,
      `offset`, `listed`, `oldest`, `newest`, `current` present, the current
      id not listed; limit 1 → one id; offset 1 → an empty page
      (`tests/integration/config-logger.test.ts`).
- [x] (M4B) the listing of the physical unit after its initialisation on
      1.3.1 is recorded. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/config-logger.test.ts`): `total` 4, four ids on the
      first page, the current file not listed; a limit of 1 gave one id, an
      offset of `total` an empty page.
