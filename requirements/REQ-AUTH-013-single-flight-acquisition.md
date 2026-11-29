---
id: REQ-AUTH-013
title: Concurrent calls share one login
status: verified
priority: should
revision: 4
source: ARCHITECTURE.md §5; user decision 2026-11-29 (firmware 1.3.x only); OAS 734-739 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour"]
---

# Concurrent calls share one login

Concurrent calls that need a token for the same scope SHOULD share a single
login.

**Rationale:** Parallel calls on a cold cache would otherwise each start
their own slow login: firmware 1.3.1 delays every login reply to at least
500 ms, and to 1500 ms device-wide after more than three failures (OAS
734-739). Introduced in M1. Revision 4 (M4, record-only): citation to the
1.3.1 contract; "the same scope" is the same scope set (REQ-AUTH-004).

**Acceptance criteria:**
- [x] Five concurrent calls for one scope on an empty cache cause one
      challenge and one proof.
- [x] If that login fails, every waiting call is rejected with an error of
      the same class.
- [x] The next call after a failed login starts a new one.
