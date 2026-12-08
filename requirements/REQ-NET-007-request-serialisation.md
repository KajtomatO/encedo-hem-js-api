---
id: REQ-NET-007
title: One device request at a time
status: verified
priority: must
revision: 7
source: ARCHITECTURE.md §7; start_point §6 Q5; https://github.com/KajtomatO/encedo-hem-c-api; ref/api/hem-api-1.3.1.yaml (OAS 45-46 workers and listen backlog, 54 no pipelining, 157-166 busy window)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#7-transport", "ARCHITECTURE.md#11-risks--open-questions"]
---

# One device request at a time

A client SHALL have at most one device request in flight at a time, sending
queued requests in the order the calls were made.

**Rationale:** Firmware 1.3.1 serves plain HTTP with 2 workers and a
listen backlog of 2, HTTPS with 3 workers and a backlog of 6 [OAS] 45-46,
and does not support pipelining [OAS] 54. Firmware 1.2.2 could stall under
sustained load until it was power-cycled [C-SDK]; the physical 1.3.1 unit
did not stall in a one-minute run (2026-12-08,
`tests/attended/open-items-m4.test.ts`, item-load): 30 s of back-to-back
status and key-list calls from one client (392 calls, median 72 ms) and
30 s from three clients at once (404 calls, median 213 ms) ended with no
error and no restart — about 13 calls a second either way, with three
clients each call taking about three times as long. JavaScript callers
produce parallel calls easily (`Promise.all`), so the client queues them;
one request at a time also keeps the single-use login nonces and the
busy-window 409s [OAS] 157-166 in a predictable order. Revision 6 replaces
the 1.2.2 connection facts with the 1.3.1 ones (the device no longer closes
every connection itself); the statement and the criteria are unchanged, and
the (M1B) probe is firmware 1.2.2 history. Introduced in M1.

**Acceptance criteria:**
- [x] With N concurrent calls, `fetch` is invoked for the next request only
      after the previous one has settled and its body was read.
- [x] Requests leave in the order the calls were made.
- [x] A failed request does not block the ones behind it.
- [x] Requests to the cloud relays are not part of this queue.
- [x] (M1B) whether the device handles two parallel requests is probed and
      the finding recorded in ARCHITECTURE.md §11 (Q5) — 2026-10-12: two
      status requests at once, 5 rounds: both answered in ~400 ms every
      time; four at once, 2 rounds: two answered in ~400 ms, the other two
      in ~1 450 ms (about one TCP connect retry later); two logged-in
      clients listing at once, 3 rounds: all ok; no stall
      (tests/attended/parallel.test.ts).
