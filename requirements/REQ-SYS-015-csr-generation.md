---
id: REQ-SYS-015
title: Certificate signing request
status: verified
priority: must
revision: 5
source: start_point §5; user decision 2026-11-29 (standing approval; M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 444 PKCS#10 v1, 2308-2316 `gen_csr`, 10660-10665 `gen_csr` field, 10693-10705 `csr` and `genuine`)
depends_on: ["REQ-AUTH-005", "REQ-API-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Certificate signing request

The library SHALL provide a call that makes the device generate a
certificate signing request through `POST /api/system/config`.

**Rationale:** A caller that wants its own certificate authority to issue
the device certificate needs the device's CSR. On firmware 1.3.1 the `csr`
is base64 of a DER PKCS#10 v1 request for the stored key `DNS:<hostname>`
(subject C=UK, O=Encedo Limited, OU=EncedoKey, CN=`<hostname>`,
emailAddress=`<email>`, SAN DNS) — not PEM, as the 1.2.2 reference said —
and the reply adds a `genuine` attestation token `<SKID>.<TS>.<SIG>` with a
raw `r || s` signature when the device can produce one [OAS] 444,
2308-2316, 10693-10705. Binary values are bytes in the library
(REQ-API-004), so the CSR is returned as DER bytes, a breaking change of
1.0.0 listed in the migration notes (REQ-API-016). Without a stored key the
device answers 200 without `csr` and without an error [OAS] 2308-2316; the
library reports that as an error naming that cause. Introduced in M3;
revised in M4 for firmware 1.3.1 — re-approved: user decision 2026-11-29
(standing approval).

**Acceptance criteria:**
- [x] The request carries `gen_csr` set to true; the result contains the
      `csr`.
- [x] A success reply without `csr` raises `HemProtocolError`; on 1.3.1 its
      message also names the cause "no stored TLS key or CSR failure".
- [x] The call cannot be combined with a TLS import, because the device
      ignores `gen_csr` in that case [OAS] 10660-10665.
- [x] `csr` is returned as the decoded DER bytes; `genuine` is passed through
      as a string when present and is absent otherwise (unit test). —
      STEP-M4A-220 (2026-11-29): `CsrResult.csr: Uint8Array`; `tests/unit/system-config-write.test.ts`.
- [x] Live on the local virtual HEM (rewritten from the open M3B box — user
      decision 2026-11-29): the returned CSR is DER (an ASN.1 SEQUENCE) and
      whether `genuine` is present is recorded; if the module does not
      generate CSRs, the difference is logged in
      `docs/FW-1.3.1-DIFFERENCES.md` and the (M4B) criterion settles it. —
      STEP-M4A-220 (2026-11-29), run 20261129T181412Z, hem-playground f475f49, both policy legs: `tests/integration/csr-attestation.test.ts`, a 357-byte DER
      SEQUENCE, `genuine` absent (D-24).
- [x] (M4B) the physical unit returns a CSR and a `genuine` token; both are
      recorded. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/csr-attestation.test.ts`): a 376-byte DER CSR for
      the stored TLS key, with a `genuine` of 134 characters in 3 segments.
