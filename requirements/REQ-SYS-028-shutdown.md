---
id: REQ-SYS-028
title: Device shutdown
status: verified
priority: must
revision: 3
source: start_point §5; start_point M3.2; start_point M3.3; user decision 2026-11-29 (M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 3908-3945 operation, 3912-3925 effect and access)
depends_on: ["REQ-API-012", "REQ-API-013", "REQ-AUTH-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Device shutdown

The library SHALL provide a dedicated call for `GET /api/system/shutdown`
that shuts the device down.

**Rationale:** After a shutdown the device stops its USB link and its
services but is not powered off; it has to be power-cycled to be used again
[OAS] 3912-3917. It is a call of its own (REQ-API-012). On firmware 1.3.1 a
token is required in every device state, `system:shutdown` (or
`system:config`) is the exact scope, and a 409 means an install or the
post-init disk format is in progress [OAS] 3919-3925. Introduced in M3;
citations refreshed for firmware 1.3.1 in M4 (record-only edit, meaning
unchanged).

**Acceptance criteria:**
- [x] The scope used is `system:shutdown`; a token is always sent.
- [x] A dropped connection after the request is handled per REQ-API-013.
- [x] A 409 (install in progress) raises `HemDeviceStateError`.
- [ ] (M4B) attended and disruptive: exercised only if the user decides to,
      as the last action of a session — carried from M3B — user decision
      2026-11-29.
