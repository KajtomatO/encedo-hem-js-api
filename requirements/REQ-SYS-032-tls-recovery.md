---
id: REQ-SYS-032
title: TLS recovery through the provisioning cloud
status: approved
priority: should
revision: 2
source: user decision 2026-11-03 ("refer to hem-tool recovery"); https://github.com/KajtomatO/encedo-hem-c-api; https://github.com/KajtomatO/encedo-hem-tool; ref/api/hem-api-1.2.2.yaml
depends_on: ["REQ-SYS-018", "REQ-SYS-014", "REQ-SYS-029", "REQ-AUTH-016"]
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
[YAML]. The library never reads the key: the bundle is sent to the device
verbatim as `{tls: <bundle>}`. Devices on a custom domain use their own
register endpoint.

**Rationale:** a wipe deletes the stored TLS key and certificate; the
device then serves plain HTTP only, and a certificate alone
(REQ-SYS-014) cannot help, since it needs an existing key. hem-tool's
`recovery` command is the user's way to recover a device today; this
library needs the same path to leave a device usable after the wipe of
the M3B cycle, and it is what M3B's TLS-import check can exercise without
a certificate file. Introduced after the M3A gate (user decision
2026-11-03).

**Acceptance criteria:**
- [ ] `TlsRecoveryRelay` has one call, `obtainBundle(genuine)`, with a
      default implementation for the Encedo endpoint and a configurable
      URL; a reply that is not a JSON object with `crt` is `HemRelayError`.
- [ ] `system.recoverTls()` runs attestation → relay → configuration write
      with the bundle verbatim (no field is dropped, renamed or
      re-encoded), scope `system:config`, and returns `{ rebootRequired }`;
      it works on an `http:` client and does not reboot by itself.
- [ ] With in-memory fakes, the bundle the relay returned is the `tls`
      value the device received, byte for byte.
- [ ] (M3B) attended: after the wipe of the cycle, the recovery restores
      HTTPS on the development device after a reboot, as hem-tool does.
