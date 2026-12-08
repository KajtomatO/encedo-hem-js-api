---
id: REQ-SYS-042
title: EPA bootstrap of a device that is not initialised
status: verified
priority: should
revision: 3
source: user decision 2026-11-29 (standing approval; every non-DIAG operation bound; EPA-specific behaviour handled where the OAS defines replies, no EPA slot addressing helpers); ref/api/hem-api-1.3.1.yaml (OAS 26-35 builds, 2163-2168 busy 409, 2170-2176 bootstrap mode, 2191-2227 EPA `tls` / `att` and check order, 2495-2498 406, 2518-2523 409, 10461-10536 `SystemConfigBootstrapTlsEpa`, `SystemConfigBootstrapAtt`, `SystemConfigBootstrapRequest`, `SystemConfigBootstrapReply`)
depends_on: ["REQ-SYS-017", "REQ-API-004", "REQ-API-009", "REQ-API-012"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# EPA bootstrap of a device that is not initialised

The library SHALL provide a dedicated call that sends the EPA bootstrap — a
`tls` object with a plain private key and certificate, an `att` object with
the module seed, or both — through `POST /api/system/config` to a device
that is not initialised, and returns the attestation CSR and certificate
match the device reports.

- **Parameters** [OAS] 10461-10500: `tls` = optional `hostname` (1..55
  printable ASCII), `pkey` (DER, at most 128 bytes), `crt` (DER); `att` =
  `seed` (exactly 32 bytes), `epoch` (integer 0..65535), optional `crt`
  (DER, 1..2048 bytes). At least one of `tls` and `att`. A violation raises
  `HemValidationError` before sending.
- **Result** [OAS] 10518-10536: with `att` accepted, the CSR of the derived
  attestation key as DER bytes and `match` when an `att.crt` was sent;
  otherwise empty.
- **Secrets:** `seed` and `pkey` never appear in logs or error objects
  (REQ-API-009).

**Rationale:** On firmware 1.3.1 an EPA that is not initialised gets its
HTTPS material and its deterministic P-256 attestation key this way; each
of `tls` and `att` is accepted once per power-up (409 afterwards), neither
is 406, and a `tls` failure is not reported (HTTPS just does not start)
[OAS] 2191-2227. The key derived from `att` signs the attestation of
REQ-SYS-018, REQ-SYS-036 and REQ-SYS-037 on EPA. The PPA bootstrap is the
TLS bundle of REQ-SYS-014 (`att` is ignored on PPA [OAS] 2178-2189), so this
call is EPA-specific; the user decided that EPA behaviour is handled where
the OAS defines replies (user decision 2026-11-29). It is a dedicated call
because it is a once-per-power-up bring-up step with a secret seed. The
local virtual HEM seeds a PPA module only
(https://github.com/encedo/hem-playground) and the physical unit is a PPA,
so the call is unit-tested; priority `should`. Binding it was decided by
Claude under the standing approval and is on the STEP-M4A-290 review list.
Introduced in M4.

**Acceptance criteria:**
- [x] Unit (substituted `fetch`): `tls` and `att` are sent with base64 of
      the given bytes and no `Authorization` header; a reply
      `{"att":{"csr":…,"match":true}}` returns the CSR bytes and `match`;
      an empty 200 returns an empty result. — STEP-M4A-220 (2026-11-29): `system.bootstrapEpa`;
      `tests/unit/epa-bootstrap.test.ts`.
- [x] Unit: each parameter rule above is checked before sending (seed of 31
      bytes, epoch 65536 and 1.5, `att.crt` of 2049 bytes, `pkey` of 129
      bytes, neither object given). — STEP-M4A-220 (2026-11-29): `tests/unit/epa-bootstrap.test.ts`.
- [x] Unit: 409 raises `HemDeviceStateError`, 406 `HemOperationFailedError`,
      400 `HemBadRequestError`; no error object or log line contains the
      seed or the private key bytes. — STEP-M4A-220 (2026-11-29): the description is
      `sensitive` (no body, no cause on an error); the library writes no log
      lines; `tests/unit/epa-bootstrap.test.ts`.
- [x] The TSDoc states that the call is for EPA only, the once-per-power-up
      rule, that `tls` failures are silent, and points PPA users at
      REQ-SYS-014. — STEP-M4A-220 (2026-11-29): `SystemApi.bootstrapEpa` (a device that
      reports mass storage is refused before sending, a Claude choice on the
      STEP-M4A-290 review list); `tests/unit/tls-wipe-attestation-docs.node.test.ts`.
- [ ] (M4B) only if the user provides an EPA module that is not initialised:
      a bootstrap with `att` returns a CSR — otherwise this criterion stays
      open with that reason. — STEP-M4B-010: not run, no uninitialised EPA
      module was provided (the unit of the step is a PPA) and the bootstrap
      was not chosen — open with that reason, carried by the user decision
      of 2026-12-05 (no wipe, no provisioning); 1.0.0 is not blocked.
