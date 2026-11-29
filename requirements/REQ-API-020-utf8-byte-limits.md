---
id: REQ-API-020
title: Text limits stated in bytes measured as UTF-8
status: approved
priority: must
revision: 2
source: user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 233 token ctx up to 64 bytes UTF-8, 1318-1326 ext/request ctx and note, 9502 login ctx)
depends_on: ["REQ-API-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions", "ARCHITECTURE.md#6-protocol-bindings"]
---

# Text limits stated in bytes measured as UTF-8

Where the reference limits a text parameter in bytes, the library SHALL
check that limit against the parameter's UTF-8 encoding.

**Rationale:** Firmware 1.3.1 states several text limits in bytes of UTF-8,
for example the token and approval-request context (1..64 bytes) and the
approval note (1..128 bytes) [OAS] 233, 1318-1326, 9502. JavaScript's
`String.length` counts UTF-16 code units, so a 40-character context in a
non-Latin script can pass a `.length` check and still exceed 64 bytes on the
device, which then refuses it or (for the login context) ignores it
silently [OAS] 9502. Limits stated in printable ASCII characters (label,
scope) are unaffected because one such character is one byte. Which
parameters carry which limit belongs to the binding requirements (for
example REQ-AUTH-014 for `ctx` and `note`); this one fixes how they are
measured. Introduced in M4.

**Acceptance criteria:**
- [x] The codec offers one UTF-8 byte-length helper (Web platform
      `TextEncoder`, no Node-only API) that every byte-limited text check
      uses; a grep of `src/` finds no `.length` comparison against a limit
      the reference states in bytes. — STEP-M4A-200 (2026-11-29): `utf8Length` (`src/codec/utf8.ts`, `TextEncoder`) through `validateText` (`src/codec/validate.ts`) for every byte-limited text: approval `ctx` / `note` (`checkApprovalDetails`, `src/auth/approval.ts`, also used by `auth.requestApproval` and the `mobileApproval` options) and the provisioning `user` / `email` / `hostname` / `origin`; the remaining `.length` comparisons in `src/` are on byte arrays or on limits stated in printable ASCII characters (labels, scope values, the configuration write's printable mode).
- [x] A unit test per byte-limited text parameter accepts a value at the
      limit made of multi-byte characters and refuses one byte more with
      `HemValidationError`, with zero `fetch` calls. — STEP-M4A-200 (2026-11-29): `tests/unit/approval-calls.test.ts`, `tests/unit/conformance.test.ts` (approval `ctx` and `note`), `tests/unit/approval-engine.test.ts` (`beginApproval`, no relay call), `tests/unit/mobile-login.test.ts` (`mobileApproval`, at construction), `tests/unit/provisioning.test.ts` (STEP-M4A-050: `user`, `email`, `hostname`, `origin`).
