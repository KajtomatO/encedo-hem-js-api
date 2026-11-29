---
id: REQ-API-010
title: Targeted API version exported
status: needs-reverify
priority: must
revision: 5
source: start_point G19; user decision 2026-11-29 (standing approval; firmware 1.3.x only); ref/api/hem-api-1.3.1.yaml (OAS 11 info.version, 14 APP_NAME, 452-463 key storage after the upgrade); ref/api/README.md
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#1-decisions-fixed", "ARCHITECTURE.md#4-public-api--conventions"]
---

# Targeted API version exported

The package SHALL export the API version it targets, `1.3.1`, as a constant.

**Rationale:** A caller checking compatibility needs two values: what the
library was written for, and what the device runs. The second comes from the
version operation (REQ-SYS-002). From 1.0.0 the library targets firmware
1.3.x only and the contract is the vendored OpenAPI description of firmware
1.3.1 (`info.version` "1.3.1", [OAS] 11; `APP_NAME` "Encedo nGINE FW
v1.3.1", [OAS] 14), whose SHA-256 is recorded in `ref/api/README.md`; 0.2.1
stays the last release for firmware 1.2.2 (user decision 2026-11-29). The
API has no version negotiation, so the constant and the firmware version
string are all a caller has. A device upgraded from 1.2.2 cannot read its
old key storage and must be wiped and initialised again [OAS] 452-463 — the
README says so next to the comparison. Introduced in M1; revised in M4 for
firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [ ] The exported constant equals `1.3.1`.
- [ ] The README explains how to compare it with the firmware version read
      from the device, states that 1.x supports firmware 1.3.x only and that
      devices on firmware 1.2.2 stay on 0.2.1, and notes the wipe and
      re-initialisation a device needs after its upgrade to 1.3.1
      ([OAS] 452-463).
- [ ] No source comment or TSDoc in `src/` cites `hem-api-1.2.2.yaml` as the
      contract (grep recorded); the bindings cite the vendored 1.3.1 file.
