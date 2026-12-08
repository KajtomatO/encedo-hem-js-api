---
id: REQ-SYS-018
title: Secure-element attestation material
status: verified
priority: must
revision: 5
source: start_point §5; user decision 2026-11-29 (standing approval; M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 398-400 attestation on both builds, 436 raw `r||s`, 2561-2689 operation, 2571-2597 builds and reply table, 2599-2612 access, check order and routing, 2614-2619 `genuine` format, 2643-2649 409, 2670-2685 500 tags, 10707-10743 `SystemAttestationGetReply`); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-SYS-017", "REQ-API-004", "REQ-AUTH-030"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Secure-element attestation material

The library SHALL provide a call for `GET /api/system/config/attestation`
that returns the device's attestation material.

**Rationale:** The attestation proof lets a caller, or the vendor backend,
check that the hardware is genuine. Firmware 1.3.1 serves it on both builds
[OAS] 398-400, 2571: a provisioned PPA returns its certificate `crt`, a PPA
whose chip is not provisioned a CSR `csr` and the slot 1 public key `key`;
an EPA returns `crt` or `csr` of its attestation key, never `key`, and 409
without that key [OAS] 2573-2597, 2643-2649. `csr` is base64 DER PKCS#10
v1, not PEM [OAS] 10719-10728. The always-present `genuine` token is
`<SKID>.<TS>.<SIG>` with a raw `r || s` P-256 signature over SHA-256 of the
decimal TS string (it was DER on 1.2.2) [OAS] 436, 2614-2619. On an
initialised device any valid token is accepted (REQ-AUTH-030), on one that
is not initialised none (REQ-SYS-017) [OAS] 2599-2600. A 409 also means an
install, the post-init disk format or an FLS state [OAS] 2603-2608, 2643-2649.
The 500 body is a bare tag `atecc_1` … `atecc_5` that is not JSON
[OAS] 2670-2685. Since the operation exists on every build, a 404 no longer
means "no mass storage" (REQ-API-011). The [C-SDK] returns the CSR as
base64 text; this library returns bytes (REQ-API-004), a breaking change of
1.0.0 listed in the migration notes. The variant bound to a caller nonce is
REQ-SYS-036. Introduced in M3; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The result contains `genuine` (required), and `csr`, `key` and `crt`
      when present, with `csr`, `key` and `crt` as bytes. — STEP-M4A-220 (2026-11-29):
      `tests/unit/system-selftest-attestation.test.ts`.
- [x] A 500 with a short non-JSON body raises `HemDeviceError` with the body
      text available (REQ-API-003); the tags of 1.3.1 are `atecc_1` …
      `atecc_5`.
- [x] The operation is not marked PPA-only; its TSDoc states the build table
      of [OAS] 2573-2580, the `genuine` format with the raw `r || s`
      signature, and the 409 cases. — STEP-M4A-220 (2026-11-29): `SYSTEM_ATTESTATION` without
      `mscOnly`, scope any valid token; `tests/unit/tls-wipe-attestation-docs.node.test.ts`,
      `tests/unit/system-selftest-attestation.test.ts` (a 404 is `HemNotFoundError`).
- [x] Unit: a `genuine` that does not have three non-empty dot-separated
      segments raises `HemProtocolError`. — STEP-M4A-220 (2026-11-29): each segment must be
      base64 characters ([OAS] 10697-10698); `tests/unit/system-selftest-attestation.test.ts`.
- [x] Live on the local virtual HEM (rewritten from the open M3B box — user
      decision 2026-11-29): the module returns attestation material whose
      `genuine` has three segments and a 64-byte signature; the presence of
      `crt` / `csr` / `key` is recorded. — STEP-M4A-220 (2026-11-29), run 20261129T181412Z, hem-playground f475f49, both policy legs:
      `tests/integration/csr-attestation.test.ts` — `crt` only, `genuine`
      134 characters, SIG 64 bytes verifying as raw `r || s` with the key of
      `crt` (the harness's generated pair, D-12); also without a token on the
      wiped module (`tests/disposable/12-factory-wipe.test.ts`).
- [x] (M4B) the physical unit returns attestation material; its `genuine`
      signature verifies with the public key of the returned `crt` and the
      result is recorded. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/csr-attestation.test.ts`): `crt`, `csr` and `key`
      returned; the 3-segment `genuine`'s 64-byte raw `r || s` signature
      verifies with the key of `crt`, whose key id matches; `crt` is issued by
      `Encedo Custody CA` and valid to 2024-10-07 (expired at the run,
      recorded).
