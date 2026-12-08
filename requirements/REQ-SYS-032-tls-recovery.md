---
id: REQ-SYS-032
title: TLS recovery through the provisioning cloud
status: verified
priority: should
revision: 6
source: user decision 2026-11-03 ("refer to hem-tool recovery"); user decision 2026-11-29 (standing approval; M3B cancelled); https://github.com/KajtomatO/encedo-hem-c-api; https://github.com/KajtomatO/encedo-hem-tool; ref/api/hem-api-1.3.1.yaml (OAS 46 HTTPS listener, 436 raw `r||s` genuine, 452-463 upgrade from 1.2.2, 2170-2189 PPA bootstrap, 2280-2292 bundle mode PPA only, 2318-2325 wipe forms, 2614-2619 `genuine` format, 10140-10144 `hwv`)
depends_on: ["REQ-SYS-018", "REQ-SYS-014", "REQ-SYS-029", "REQ-SYS-002", "REQ-AUTH-016"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#3-component-overview", "ARCHITECTURE.md#11-risks--open-questions"]
---

# TLS recovery through the provisioning cloud

The library SHALL provide a call that restores the TLS material of a
device that has none, by presenting the device's attestation token to a
replaceable TLS-recovery relay and installing the bundle the relay returns
through the configuration write, unchanged.

Default relay, as the C client performs it and restored HTTPS on the
development device on 2026-07-22 [C-SDK]: `POST
https://api.encedo.com/domain/register/my` with `{genuine}` (unauthenticated,
over the relay's own `fetch`, always with verified TLS); the reply is a
JSON object carrying at least `crt`, normally `{emp, key, crt, …}`, in
which the fresh private key is encrypted to the device's secure element
[OAS] 2280-2292. The library never reads the key: the bundle is sent to the
device verbatim as `{tls: <bundle>}`. Devices on a custom domain use their
own register endpoint.

**Rationale:** On firmware 1.3.1 a device serves no HTTPS when it has no
usable TLS material: after the upgrade from 1.2.2, whose key storage 1.3.1
cannot read [OAS] 452-463, or after a factory wipe that formatted the PPA's
internal disk [OAS] 2318-2325, 46. A classic wipe keeps the PPA's TLS boot
files, so HTTPS starts again after it [OAS] 2318-2325; whether it still does
after the following initialisation is recorded on the physical unit
(REQ-SYS-016). A certificate alone (REQ-SYS-014) cannot help without a
stored key. hem-tool's `recovery` command is the user's way to recover a
device today, and the physical validation after the upgrade needs the same
path. Two 1.3.1 facts change the flow: the `genuine` signature is now raw
`r || s` (it was DER) [OAS] 436, 2614-2619, and whether the provisioning
cloud accepts that form is not recorded anywhere yet (the [C-SDK] has the
same open physical criterion); and the bundle's key-encrypted mode works
only on a PPA [OAS] 2280-2285, so the call reads the version first and
refuses an EPA build (`hwv` `EPA rev …`, [OAS] 10140-10144) before any relay
request — a choice made by Claude under the standing approval (user
decision 2026-11-29), on the STEP-M4A-290 review list. On a PPA that is not
initialised the write is the HTTPS bootstrap, accepted once per power-up
[OAS] 2170-2189. The local virtual HEM terminates TLS in its proxy and
refuses TLS imports on an initialised module
(https://github.com/encedo/hem-playground), so the recovery cannot be shown
there. Introduced after the M3A gate (user decision 2026-11-03); revised in
M4 for firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing
approval).

**Acceptance criteria:**
- [x] `TlsRecoveryRelay` has one call, `obtainBundle(genuine)`, with a
      default implementation for the Encedo endpoint and a configurable
      URL; a reply that is not a JSON object with `crt` is `HemRelayError`.
- [x] `system.recoverTls()` runs attestation → relay → configuration write
      with the bundle verbatim (no field is dropped, renamed or
      re-encoded), scope `system:config`, and returns `{ rebootRequired }`;
      it works on an `http:` client and does not reboot by itself.
- [x] With in-memory fakes, the bundle the relay returned is the `tls`
      value the device received, byte for byte.
- [x] Unit: on a device whose version reports an EPA build the call raises
      `HemUnsupportedError` and makes no relay request and no configuration
      write. — STEP-M4A-220 (2026-11-29): `tests/unit/tls-recovery.test.ts` (no attestation
      either; the attestation runs under the write's `system:config` token).
- [x] The TSDoc states when recovery is needed on 1.3.1, the raw `r || s`
      token, the once-per-power-up bootstrap and the EPA refusal. —
      STEP-M4A-220 (2026-11-29): `SystemApi.recoverTls`; `tests/unit/tls-wipe-attestation-docs.node.test.ts`.
- [ ] (M4B) attended: after the physical unit's upgrade to 1.3.1 and its
      wipe, the recovery with the 1.3.1 `genuine` token is accepted by the
      provisioning cloud and HTTPS is served after a reboot, as hem-tool
      does — carried from M3B — user decision 2026-11-29. — STEP-M4B-010:
      not run, the unit already served HTTPS with its TLS material
      (REQ-NET-012) and the step made no wipe; with difference-log row D-27,
      carried to a future unit that may be wiped by the user decision of
      2026-12-05, confirmed 2026-12-07; 1.0.0 is not blocked.
