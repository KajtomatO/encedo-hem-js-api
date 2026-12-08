---
id: REQ-NET-012
title: Custom TLS trust through the caller's fetch documented
status: verified
priority: must
revision: 11
source: start_point §6 Q4; start_point G6; https://github.com/KajtomatO/encedo-hem-c-api; user decision 2026-10-07 (methods built on REQ-NET-013); user decision 2026-11-29 (standing approval; firmware 1.3.x only; the Node.js transport kept); ref/api/hem-api-1.3.1.yaml (OAS 46 TLS 1.3 only and cipher suites, 48 handshake failure, 330 HSTS, 452-463 TLS material after the upgrade, 540-543 certificate replaced by check-in); https://github.com/encedo/hem-playground (Caddy's local CA in front of the local virtual HEM)
depends_on: ["REQ-NET-001"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#7-transport", "ARCHITECTURE.md#11-risks--open-questions"]
---

# Custom TLS trust through the caller's fetch documented

The README SHALL document how a caller supplies a `fetch` with custom TLS
trust for a device certificate that the runtime does not trust by default.

**Rationale:** The dev device presented a public-CA certificate for
`my.ence.do` on firmware 1.2.2 [C-SDK], so default trust works only while
that certificate is valid and the device is addressed by that name. An IP
address, an expired certificate or a private one all need custom trust, and
the library deliberately has no TLS setting of its own. The Node methods
are built on the library's own Node.js transport (`createNodeFetch`,
REQ-NET-013) and passed as `fetch`; firmware 1.3.1 no longer needs that
transport for its header spelling, but it stays the default (user decision
2026-11-29, standing approval). Firmware 1.3.1 speaks **TLS 1.3 only**,
with the suites `TLS_CHACHA20_POLY1305_SHA256` and `TLS_AES_256_GCM_SHA384`,
and drops a failed handshake without any reply [OAS] 46, 48: a caller's
`fetch` or agent capped at TLS 1.2, or limited to other suites, reaches no
device. The initialised device serves the certificate of its keystore
record `DNS:<hostname>` [OAS] 46, which a check-in can now replace
(`newcrt`, [OAS] 540-543); after the upgrade from 1.2.2 the stored TLS key
and certificate cannot be read, so there is no HTTPS until the device is
wiped and initialised again [OAS] 452-463. HSTS is off by factory default;
when enabled, a browser that saw it upgrades later `http://` calls to the
same host [OAS] 330 — relevant to the plain-HTTP wipe of that recovery. The
local virtual HEM sits behind Caddy with a local CA that is new with every
fresh Caddy volume (https://github.com/encedo/hem-playground), so its live
runs use the documented `ca` method and exercise it on every run. Revised
in M4 for firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing
approval). Introduced in M1.

**Acceptance criteria:**
- [x] The README shows a working Node 24 method for trusting a certificate
      the runtime rejects, and one for connecting by IP address — both
      through `createNodeFetch`, passed as `fetch` (each exercised against
      a local HTTPS server with a self-signed certificate in the unit suite).
- [x] It states that browsers offer no such override.
- [x] It states that the library has no TLS option and does not recover
      automatically from an expired device certificate.
- [x] It states that the device speaks TLS 1.3 only, names the two cipher
      suites [OAS] 46, and says that a failed handshake gives no HTTP reply
      (reported as a transport failure, REQ-NET-006). — STEP-M4A-260
      (2026-11-30) wrote it, ticked at STEP-M4A-270 (2026-11-30): README
      "Trusting the device's TLS certificate"; `tests/unit/readme.node.test.ts`.
- [x] It notes that a device upgraded from 1.2.2 has no HTTPS until it is
      wiped and initialised again, and what HSTS then means for the
      plain-HTTP wipe [OAS] 330, 452-463. — STEP-M4A-270 (2026-11-30): README TLS
      section ("After the upgrade from firmware 1.2.2": HSTS factory default
      off, a browser that saw it upgrades `http://` to that host name, so
      the wipe runs from Node.js or by IP address; [OAS] 422 for the
      max-age) and the browser section's HSTS bullet;
      `tests/unit/readme.node.test.ts`.
- [x] Live on the local virtual HEM: the suite reaches the module through
      `createNodeFetch({ ca })` with Caddy's root as the only trust anchor
      (the README's method), and a call without it (and without
      `NODE_EXTRA_CA_CERTS`) fails with `HemUnreachableError`. — STEP-M4A-060 (2026-11-29): `tests/integration/reach.test.ts` (baseline run 20261129T045940Z, hem-playground f475f49, both policy legs): the module reached with `createNodeFetch({ ca })` and the exported Caddy root as the only anchor; the default transport without it (NODE_EXTRA_CA_CERTS unset by the run) HemUnreachableError (UNABLE_TO_GET_ISSUER_CERT_LOCALLY); every live transport uses the root (`deviceTransport()`).
- [x] (M1B) the documented method is used against the device, and the
      certificate's issuer, subject and validity are recorded — 2026-10-07:
      both README methods reached the device. Certificate: subject
      `CN=my.ence.do`; issuer `ZeroSSL ECC DV SSL CA 2` (ZeroSSL GmbH, AT);
      valid 2026-10-07 00:00:00 to 2027-01-05 23:59:59 GMT; chain through
      `Sectigo Public Server Authentication Root E46` to `USERTrust ECC
      Certification Authority`. Default (system) trust works. Firmware
      1.2.2 history.
- [x] (M4B) after the upgrade to 1.3.1 and the re-initialisation, the
      documented methods reach the device; the certificate's issuer,
      subject and validity and the negotiated TLS version and suite are
      recorded. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/reach.test.ts`, `transport.test.ts`), the unit
      upgraded and initialised again by the user before the step: by host name
      with an explicit `ca` (Node's bundled roots) and by IP address with the
      host name as `servername` both reached it; certificate subject
      `CN=my.ence.do`, issuer `ZeroSSL ECC DV SSL CA 2` (ZeroSSL GmbH, AT),
      valid 2026-12-02 00:00:00 to 2027-03-02 23:59:59 GMT, chain through
      `Sectigo Public Server Authentication Root E46` to `USERTrust ECC
      Certification Authority`; TLSv1.3 with `TLS_CHACHA20_POLY1305_SHA256`.
