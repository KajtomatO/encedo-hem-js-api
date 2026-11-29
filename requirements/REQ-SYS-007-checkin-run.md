---
id: REQ-SYS-007
title: One-call check-in
status: verified
priority: must
revision: 6
source: start_point M1.3; https://github.com/KajtomatO/encedo-hem-c-api; ref/api/hem-api-1.3.1.yaml (OAS 1800-1871, 1872-2037, 1951-1960 `iat` window)
depends_on: ["REQ-SYS-004", "REQ-SYS-005", "REQ-SYS-006"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# One-call check-in

The library SHALL provide a single check-in call that performs the device's
first step, the relay exchange and the device's second step, in that order.

**Rationale:** Most callers want the clock set, not three calls to sequence.
The same call is what the session engine uses for clock recovery. On
firmware 1.3.1 the device sets its clock only from an `iat` inside its
window, after the reply [OAS] 1951-1960, so a check-in that returns `OK`
does not by itself prove that the clock is set; the clock-recovery caller
re-reads the state as before (REQ-AUTH-009). The [C-SDK] relays to the
Encedo backend on firmware 1.3.1 with the unchanged cloud contract.
Introduced in M1; citations refreshed for firmware 1.3.1 in M4 (record-only
edit, meaning unchanged).

**Acceptance criteria:**
- [x] The three legs happen in order, and each value is passed to the next
      leg unchanged.
- [x] The result is the result of the second device step.
- [x] A failure names the leg that failed.
- [x] With no relay configured the call raises `HemUnsupportedError`.
- [x] A check-in never triggers another check-in.
- [x] (M1B) a check-in on the test device returns status `OK` and leaves the
      clock set; whether `newcrt` is reported is recorded (ARCHITECTURE.md
      §6, quirk 16) — firmware 1.2.2 record, kept as history. 2026-10-07:
      `checkin()` → `{status: "OK"}` in 564 ms, clock set afterwards;
      `newcrt` was not reported (the device's certificate had been renewed
      that day), nor `newfws`/`newuis`.
