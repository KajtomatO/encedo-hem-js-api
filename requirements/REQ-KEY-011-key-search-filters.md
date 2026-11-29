---
id: REQ-KEY-011
title: Key search filtered by type and usage flags
status: verified
priority: must
revision: 2
source: user decision 2026-11-29 (standing approval; bind every non-DIAG 1.3.1 operation); ref/api/hem-api-1.3.1.yaml (OAS 4427-4433 filters, 4509-4517 400, 11453-11466 request fields, 11417-11420 type names); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-KEY-003", "REQ-KEY-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Key search filtered by type and usage flags

The key search SHALL accept an optional key-type filter and an optional
usage-flag filter and send them as the `type` and `mode` members.

**Rationale:** Firmware 1.3.1 lets a search narrow its matches: `type` is
an exact type name (one of the 24 create names; `GENERIC_DER` is a 400),
and `mode` is one of `ECDH`, `ExDSA`, `ECDH,ExDSA`, `HPKE`, `ECDH_RAW`,
`ECDH_RAW,ExDSA`, matching every record that has all the listed flags —
`ECDH` also matches `ECDH,ExDSA` and `ECDH_RAW` keys, the `ECDH_RAW` values
match only keys with that flag; a filter that fits nothing gives an empty
page [OAS] 4427-4433, 11453-11466. A consumer that tags several keys with
one description prefix can pick the signing key without reading every
match. The library validates both against these lists before sending, as
it does for create (decision by Claude under the standing approval of
2026-11-29; the C-SDK passes them through). Introduced in M4.

**Acceptance criteria:**
- [x] `type` and `mode` are sent only when given, after `descr` and with
      `offset` / `limit` unchanged — unit-tested. — STEP-M4A-130 (2026-11-29): `SearchKeysParams.type` / `mode` sent after `descr`, before `offset` / `limit` (the OAS example order), only when given (tests/unit/keys-extras.test.ts, all 24 types and 6 modes).
- [x] A `type` outside the 24 names (incl. `GENERIC_DER`) or a `mode`
      outside the six literals raises `HemValidationError` with zero
      `fetch` calls. — STEP-M4A-130 (2026-11-29): `GENERIC_DER`, wrong case, unknown names, non-strings; `ExDSA,ECDH`, `ecdh`, empty, `null` — `HemValidationError` (parameter `type` / `mode`), zero requests (unit).
- [x] The TSDoc states the matching rules of `mode` above. — STEP-M4A-130 (2026-11-29): `keys.search` and `SearchKeysParams.mode` TSDoc.
- [x] Live on the local virtual HEM: of keys sharing a description prefix,
      a `type` filter returns only that type; `mode: ECDH` also returns an
      `ECDH_RAW` key; `mode: ECDH_RAW` does not return an `ECDH`-only key;
      a filter that fits nothing gives an empty page. — STEP-M4A-130 (2026-11-29): run 20261129T103553Z, both legs: `type` SECP256R1 / CURVE25519 / MLKEM768 only that type; `mode: ECDH` includes the ECDH_RAW X25519 key; `mode: ECDH_RAW` only that key, not the ECDH-only X25519; `type: ED448` an empty page.
