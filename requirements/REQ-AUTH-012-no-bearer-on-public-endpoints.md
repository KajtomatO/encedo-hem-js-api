---
id: REQ-AUTH-012
title: No token on operations that need none
status: verified
priority: must
revision: 4
source: ARCHITECTURE.md §5; user decision 2026-11-29 (firmware 1.3.x only); OAS 204-214, 641, 713, 861, 930, 1309, 1414 (ref/api/hem-api-1.3.1.yaml)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#2-context--constraints"]
---

# No token on operations that need none

The library SHALL NOT send an `Authorization` header on an operation that
the contract marks as needing no token.

**Rationale:** The device validates a bearer token whenever the header is
present, also on endpoints that need none, and answers an invalid one with
401 and a closed connection (OAS 204-214). A stale token attached to the
status call would therefore make a healthy device look broken — right after
a reboot, which is when health checks matter most. Before initialisation
any header is a 401 on `auth/init` (OAS 877-881). Introduced in M1.
Revision 4 (M4, record-only): "the reference" (1.2.2 [YAML]) becomes the
1.3.1 contract, whose token-less operations carry `security: []` (e.g. OAS
641, 713, 861, 930, 1309, 1414); the provisioning calls are covered by
REQ-AUTH-021 and REQ-AUTH-022, the operations that work with and without a
token by REQ-SYS-017.

**Acceptance criteria:**
- [x] With tokens cached, the calls for status, version, check-in (both
      steps), login (both steps), `ext/request` and `ext/token` carry no
      `Authorization` header.
