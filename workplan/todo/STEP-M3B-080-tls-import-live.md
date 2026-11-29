---
id: STEP-M3B-080
title: TLS import of the recovered certificate (certificate-only path), then reboot
milestone: M3B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#11-risks--open-questions"]
depends_on: ["STEP-M3B-020", "STEP-M3B-060"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: "Superseded by the firmware 1.3.1 milestone M4 (user decision 2026-11-29): 1.2.2 hardware verification abandoned; TLS import cannot be shown on the virtual HEM; it is carried to STEP-M4B-010 (REQ-SYS-014), the binding is STEP-M4A-220"
---

**Goal:** `system.importTls({ crt })` installs the certificate the recovery delivered (read back as DER from the served chain), the device reboots and serves it.

**Notes:**
- Attended: the certificate is obtained from the device's TLS handshake
  (Node `tls` peer certificate, DER), not from a file; after the import
  the user confirms the reboot. Settles REQ-SYS-014.

**Definition of done**
- [ ] Import accepted, `rebootRequired` recorded, the device serves after the reboot; finding next to the `(M3B)` box.
