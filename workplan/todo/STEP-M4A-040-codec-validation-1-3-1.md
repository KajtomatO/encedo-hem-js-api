---
id: STEP-M4A-040
title: "Codec and generic validation 1.3.1: strict base64/base64url, UTF-8 byte limits, empty optional binaries, label/descr limits, JSON size pre-checks"
milestone: M4A
implements: ["REQ-API-004", "REQ-API-005", "REQ-API-018", "REQ-API-019", "REQ-API-020", "REQ-SYS-012"]
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#6-protocol-bindings"]
depends_on: ["STEP-M4A-010"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** Everything the library sends as base64 is strict canonical standard base64, every caller-supplied base64 string is checked with a strict decoder, text limits are counted in UTF-8 bytes, an empty optional binary is refused before sending, and the label 64 / description 128 limits and the JSON size and structure limits are checked locally.

**Notes:**
- Strict base64 on input: standard alphabet, `=` padding, canonical, no
  whitespace; the empty string is invalid [OAS] 362-372, 415-417 — a
  violation costs a 400 (in JWTs 401/406). JSON limits: 7300 B [OAS] 352,
  at most 128 structural tokens and nesting depth 8 [OAS] 105-106. Label
  1..64 printable, description ≤ 128 B [OAS] 11397-11415. A known optional
  field that is empty, `null` or of the wrong type is 400 [OAS] 5343-5346.
- `src/codec/base64.ts`: a strict standard decoder (validation of strings
  the library forwards, e.g. a relay's `epk`) and a base64url decoder for
  JWT segments (`src/auth/session.ts`, `src/auth/approval.ts` use the
  two-alphabet decoder today); the tolerant decoder stays for device
  output. `src/codec/utf8.ts` / `src/codec/validate.ts`: byte-length
  helpers, `MAX_LABEL_LENGTH` 64, `MAX_DESCRIPTION_BYTES` 128 (constants
  only; the `EXTAID` rule is REQ-KEY-014, STEP-M4A-100),
  `validateBodySize` with the token/depth count, a non-empty-optional
  helper used by cipher, wrap, ECDH, KDF, HPKE, PQC.
- REQ-SYS-012: the configuration-write string fields use the UTF-8 byte
  helpers; the write semantics themselves are STEP-M4A-080. REQ-API-004:
  binary values stay `Uint8Array` at the surface.
- Migration note: the new limits and refusals.
- Unit: decoder vectors (URL-safe, unpadded, non-canonical last char,
  whitespace, empty), multi-byte UTF-8 limits, token counter at 128/129 and
  depth 8/9. Nothing reaches the device that it would accept, so no live
  test of its own. Size M.

**Definition of done**
- [ ] Strict and base64url decoders, byte-length helpers and limit constants in place and used.
- [ ] Body pre-check enforces 7300 B, 128 tokens, depth 8.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live: no test of its own; the baseline live run of STEP-M4A-060 shows the refusals never trigger on valid traffic.
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
