---
id: REQ-TEST-001
title: Unit tests run without a device
status: verified
priority: must
revision: 9
source: start_point G21; user decision 2026-10-07 (Node transport guard, REQ-NET-013); user decision 2026-11-29 (M4A adds live runs on a local virtual HEM)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#9-directory-layout"]
---

# Unit tests run without a device

The unit test suite SHALL run to completion without a device and without
network access, using a substituted `fetch`.

**Rationale:** Unit tests are the offline base of every A part. They have
to run anywhere, including CI, where no device exists. Amended 2026-10-07:
since the Node.js transport (REQ-NET-013) bypasses `fetch`, the Node run
guards that path too. Introduced in M1.

Amended 2026-11-29 (record only, M4): from M4A on, an A part also has
unattended live runs against a local, disposable virtual HEM
(REQ-TEST-007; user decision 2026-11-29), so unit tests are no longer the
whole verification of an A part. They stay the only tests of the push and
pull-request CI runs and of the browser leg, and the statement is
unchanged. A local module listens on this machine's loopback, but it is
reached by its name (`test.localhost`, REQ-TEST-007), which the Node
guard of the second criterion does not let through. The criterion "every
binding has at least one unit test" applies to the bindings firmware
1.3.1 adds as well (the operations of the vendored reference that
REQ-API-017 maps to a call); it is re-checked at the M4A gate.

**Acceptance criteria:**
- [x] The test setup replaces the global `fetch` with one that fails the
      test, so an unsubstituted request cannot go unnoticed.
- [x] In the Node run the setup also blocks `node:https` and `node:http`
      requests to anything but the loopback address, so a client built
      without a `fetch` cannot reach the network from a unit test
      (`tests/support/setup.node.ts`; proven by the guard fixture run).
- [x] A shared fake-`fetch` module lives in `tests/support/` and is tagged
      `supports:`.
- [x] Every binding has at least one unit test asserting the request's
      method, path, headers and body, and the mapping of its response.
- [x] The suite passes on a machine with networking disabled.
