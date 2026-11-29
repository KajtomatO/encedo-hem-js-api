---
id: REQ-SYS-004
title: Check-in step 1
status: verified
priority: must
revision: 5
source: start_point M1.3; ref/api/hem-api-1.3.1.yaml (OAS 1800-1871 operation, 1810-1812 access and busy 409, 1814-1835 challenge claims, 1837-1840 not refused in the soft brick, 1860-1861 409)
depends_on: ["REQ-API-006"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Check-in step 1

The library SHALL provide a call for `GET /api/system/checkin` that returns
the device-signed check-in token.

**Rationale:** Check-in is how the device's clock gets set and how the
vendor backend manages the device. The brief asks for its two device steps
to be exposed separately so the caller can relay the token itself. On
firmware 1.3.1 the call needs no token in any device state, is the one path
still served on a remotely soft-bricked device, and answers 409 while a
software install or the post-init disk format runs [OAS] 1810-1812,
1837-1840, 1860-1861; that 409 is the generic device-state error
(REQ-API-002). The token stays opaque to the library; its claims (`jti`
valid 120 s and single use, `iss`, `qid`, `aud` = `fwk`, `fws`, optional
`bls`, `uis`, `csn`) are listed in [OAS] 1814-1835. Introduced in M1;
citations refreshed for firmware 1.3.1 in M4 (record-only edit, meaning
unchanged).

**Acceptance criteria:**
- [x] No `Authorization` header is sent; the result is the `check` string,
      unmodified.
- [x] A reply without `check` raises `HemProtocolError`.
- [x] (M1B) the device returns a check-in token — firmware 1.2.2 record,
      kept as history. 2026-10-07: a 761-character JWT-shaped token with
      the claims `jti`, `iss`, `qid`, `aud`, `fws`, `bls`, `uis`, `csn`
      (tests/integration/checkin-health.test.ts).
