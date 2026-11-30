---
id: REQ-API-007
title: Every public operation documents its scope and milestone
status: needs-reverify
priority: must
revision: 7
source: start_point G23; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 244-257 scope check and any-valid-token endpoints, 263-288 scopes)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions"]
---

# Every public operation documents its scope and milestone

Every public operation SHALL carry documentation stating the token scope it
requires and the milestone that introduced it.

**Rationale:** Scopes decide what a token is allowed to do, so an integrator
needs to see them without reading the source. The milestone tells which
release an operation first appeared in. Firmware 1.3.1 adds two postures
besides "a named scope" and "no token": endpoints that need a valid token
but no particular scope (`GET /api/crypto/random`, `POST
/api/crypto/hpke/seal` with a `pubkey` recipient, `GET` and `POST
/api/system/config/attestation` without `kid`) [OAS] 252-257, and tokens
whose scope is an array of up to 8 exact values, of which the first match
grants access [OAS] 244-252, 263-268 — an operation that needs several
values in one token (for example a key-use value plus a second key-use
value) has to name all of them. How the library obtains such tokens is
REQ-AUTH-029 and REQ-AUTH-030; this requirement covers only what the
documentation says. Scope matching is exact since 1.3.1
[OAS] 244-247, so the documented scope is the literal value. Introduced in
M1; revised in M4 for firmware 1.3.1 — re-approved: user decision
2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] An automated check over the public API fails for any operation whose
      documentation lacks the scope or the milestone.
- [x] Operations that need no token state the scope as none.
- [x] The documentation comments are present in the published type
      declarations.
- [x] Operations that accept any valid token ([OAS] 252-257) state that
      instead of a scope name, and an operation that needs more than one scope
      value in its token names every value; the automated check accepts these
      two wordings and no other free text. — STEP-M4A-070 (2026-11-29): the
      wordings "any valid token" and backticked values joined by "and";
      `tests/support/doc-check.ts`, `tests/unit/doc-check.test.ts` (accepted
      and refused wordings), `tests/unit/operation-docs.node.test.ts` (each
      bound operation's wording derived from its description).
- [x] Operations added for firmware 1.3.1 state M4 as their milestone;
      operations of 0.2.1 keep their milestone. — STEP-M4A-270 (2026-11-30):
      `tests/unit/operation-docs.node.test.ts` (the 41 operations of 0.2.1
      with the milestones their tag-v0.2.1 declarations state, the 28 M3
      operations, every other public operation — 17 — states M4) and
      `tests/unit/coverage-doc.node.test.ts` (each `docs/COVERAGE.md` row's
      milestone equals the call's documentation).
