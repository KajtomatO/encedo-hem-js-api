---
id: REQ-AUTH-007
title: Renewal before expiry
status: verified
priority: must
revision: 5
source: start_point G11; ARCHITECTURE.md §5; https://github.com/KajtomatO/encedo-hem-c-api; user decision 2026-11-29 (firmware 1.3.x only); OAS 204-214, 231 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-004", "REQ-AUTH-006"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour"]
---

# Renewal before expiry

The session SHALL obtain a fresh token before using one that is within 60
seconds of its expiry.

**Rationale:** A token that expires between the client's check and the
device's check costs a failed call; firmware 1.3.1 answers an expired
token with 401 and closes the connection (OAS 204-214). A margin avoids
that; 60 seconds is the margin the C client uses [C-SDK]. Introduced in M1.
Revision 5 (M4, record-only): citations to the 1.3.1 contract; the
behaviour is client-side. With scope sets the margin applies to the entry
as a whole (REQ-AUTH-004): a lookup of any member inside the margin
obtains a new token. The M1B evidence is from firmware 1.2.2.

**Acceptance criteria:**
- [x] With an injected clock: at 61 seconds before expiry the cached token
      is used; at 60 seconds a login happens before the call.
- [x] Renewal happens on demand; the library starts no background timer.
- [x] (M1B) with a short configured lifetime, a call made after the token
      has passed its margin triggers a login and succeeds — 2026-10-09:
      `tokenLifetimeSeconds: 90`; a call 5 s after the login reused the
      token, a call 36 s after it logged in again (second proof accepted) and
      succeeded.
