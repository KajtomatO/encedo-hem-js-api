---
id: REQ-SYS-014
title: TLS certificate and key import
status: verified
priority: must
revision: 5
source: start_point §5; user decision 2026-11-29 (standing approval; M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 46 HTTPS listener, 540-543 `/tmp` boot copies and check-in renewal, 2170-2189 PPA bootstrap, 2280-2306 TLS import, 10422-10459 `SystemConfigTlsImport`, 1935-1949 check-in `newcrt`); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-018"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#11-risks--open-questions"]
---

# TLS certificate and key import

The library SHALL provide a call that imports TLS material into the device
through `POST /api/system/config`.

**Rationale:** Two forms exist [OAS] 2280-2306, 10422-10459. A certificate
chain alone (`tls.crt`) replaces the stored certificate; it is checked
against the TLS private key the device already holds as `DNS:<hostname>`
(400 without one). A full bundle (`emp`, `key`, `crt`) brings a new private
key encrypted to the PPA secure element — **PPA only**; the OAS says not to
use it on EPA. Any TLS member that is not fully imported rejects the whole
request (400 or 500, empty body); identical material counts as imported;
the reply has `reboot_required:true` and the new certificate is served after
a reboot. On a PPA that is not initialised the same body is the HTTPS
bootstrap: the raw body is stored as `/tmp/tls.json`, accepted once per
power-up (409 afterwards) [OAS] 2170-2189, which is why the call works on an
`http:` client. Since 1.3.1 a PPA import also rewrites the `/tmp` boot
copies, so the imported material survives a classic wipe [OAS] 540-543,
2296-2306. Firmware 1.3.1 renews certificates delivered by check-in again
(`newcrt`, [OAS] 1935-1949), so this import is no longer the only renewal
route it was on 1.2.2 [C-SDK]. The `key` string has an exact shape (base64
of the 16-byte IV, `.`, base64 of the 64-byte ciphertext, 113 characters)
[OAS] 10440-10450, which the library checks before sending. The local virtual
HEM refuses a TLS import on an initialised module by its own description
(https://github.com/encedo/hem-playground), so the served-certificate check
is physical. Introduced in M3; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] A certificate chain alone is sent as `{tls: {crt}}`; a full bundle as
      `{tls: {emp, key, crt}}`.
- [x] The result reports `reboot_required`.
- [x] The call works on an `http:` client, since a device without TLS
      material serves only plain HTTP.
- [x] A bundle whose `key` does not match `^[A-Za-z0-9+/]{22}==\.[A-Za-z0-9+/=]{88}$`,
      or whose `emp` or `crt` bytes are empty, raises `HemValidationError`
      before sending (unit test). — STEP-M4A-220 (2026-11-29): the strict segment check of
      STEP-M4A-040 admits a subset of the pattern; `emp` over 128 bytes is
      refused too ([OAS] 10432-10438); `tests/unit/system-config-write.test.ts`.
- [x] The TSDoc states: bundle mode PPA only; certificate-only mode needs the
      stored `DNS:<hostname>` key; whole-request rejection; reboot needed;
      the not-initialised PPA bootstrap accepted once per power-up (409);
      survival of a classic wipe on PPA; check-in renewal as the alternative.
      — STEP-M4A-220 (2026-11-29): `SystemApi.importTls`; `tests/unit/tls-wipe-attestation-docs.node.test.ts`.
- [ ] (M4B) attended: a certificate is installed on the physical unit and
      served after a reboot, if the user chooses to — carried from M3B —
      user decision 2026-11-29. — STEP-M4B-010: not run; not chosen, so
      carried by the user decision of 2026-12-05 (the optional checks chosen
      were reboot and power, passphrase and storage, browser CORS and the
      approval on the paired phone); 1.0.0 is not blocked.
