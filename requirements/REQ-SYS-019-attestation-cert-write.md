---
id: REQ-SYS-019
title: Write the attestation certificate
status: verified
priority: must
revision: 5
source: start_point §5; start_point M3.2; user decision 2026-11-29 (standing approval; M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 2968-3080 operation, 2976-2977 PPA only, 2979-2981 access, 2983-2990 check order, 2992-3001 `genuine` check, 3003-3006 `crt` check, 3008-3014 slot write order, 2905-2907 nonce-bound tokens refused, 11133-11156 `SystemProvisioningBody`)
depends_on: ["REQ-API-012", "REQ-API-011"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Write the attestation certificate

The library SHALL provide a dedicated call for `POST
/api/system/config/provisioning` that writes the attestation certificate
into the secure element.

**Rationale:** This is a one-shot factory step on a PPA: it works only on a
device that is not initialised and holds no certificate yet, with no token
and no TLS [OAS] 2968-2981. It is therefore a call of its own
(REQ-API-012). Firmware 1.3.1 changed its statuses: an initialised device,
an install or disk format in progress and an FLS state are 409 (the
initialised case was 403); a certificate already stored is 406 before the
body is read; a key mismatch or a certificate of 629..2048 bytes is 406; a
larger one or a bad `genuine` is 400 [OAS] 2983-2990, 11149-11156. The
`genuine` token must be the nonce-less form from REQ-SYS-018, at most 150
characters; a nonce-bound token (REQ-SYS-036) is at least 166 characters
and refused [OAS] 2905-2907, 11137-11148. The certificate has to fit 628
bytes of DER in the secure element slots [OAS] 3008-3014. The library checks
both lengths before sending. The local virtual HEM answers every write with
406 by its own description (https://github.com/encedo/hem-playground), and
the physical unit is already provisioned, so the success path is not
expected to run. Introduced in M3; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{genuine, crt}`; no `Authorization` header is sent.
- [x] A 409 (initialised, busy or FLS) raises `HemDeviceStateError`; a 406
      (already provisioned, key mismatch, certificate too large for the
      slots, write failure) raises `HemOperationFailedError`; a 400 raises
      `HemBadRequestError`. — STEP-M4A-220 (2026-11-29): `tests/unit/system-selftest-attestation.test.ts`
      (also 500 `HemDeviceError`).
- [x] The call is never repeated automatically.
- [x] A `genuine` longer than 150 characters or a certificate longer than
      628 bytes raises `HemValidationError` before sending, with a message
      that names the nonce-less token or the slot size (unit test). —
      STEP-M4A-220 (2026-11-29): `MAX_PROVISIONING_GENUINE_LENGTH`, `MAX_ATTESTATION_CERTIFICATE_BYTES`;
      `tests/unit/system-selftest-attestation.test.ts`.
- [x] Live on the local virtual HEM: on an initialised module the call
      raises `HemDeviceStateError`; the answer of a module that is not
      initialised is recorded in `docs/FW-1.3.1-DIFFERENCES.md`. — STEP-M4A-220 (2026-11-29), run 20261129T181412Z, hem-playground f475f49, both policy legs:
      409 on the initialised module (`tests/disposable/15-tls-import-recovery.test.ts`),
      406 after the factory wipe (`tests/disposable/12-factory-wipe.test.ts`, D-26).
- [ ] (M4B) not exercised unless the user provides a PPA in factory state
      and decides to — carried from M3B — user decision 2026-11-29. —
      STEP-M4B-010: not run, no PPA in factory state was provided; not
      chosen, so carried by the user decision of 2026-12-05 (no wipe, no
      provisioning); 1.0.0 is not blocked.
