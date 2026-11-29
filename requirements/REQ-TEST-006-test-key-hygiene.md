---
id: REQ-TEST-006
title: Test keys carry the EHEMTEST label prefix and are cleaned up
status: verified
priority: must
revision: 4
source: user decision 2026-10-06 (M1B decomposition); https://github.com/KajtomatO/encedo-hem-c-api (same rule and prefix on the same device); ref/api/hem-api-1.3.1.yaml (OAS 4774 create checks the label first, 4964-4965 and 11104-11106 a label is 1..64 printable ASCII)
depends_on: ["REQ-TEST-007", "REQ-TEST-009", "REQ-KEY-001", "REQ-KEY-007"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy"]
---

# Test keys carry the EHEMTEST label prefix and are cleaned up

Tests SHALL confine key creation and deletion on the device to keys whose
label starts with `EHEMTEST`.

**Rationale:** The prefix, reserved on the same device by the C client,
makes test keys recognisable, safely sweepable and distinct from anything
a person created, and the device accumulates nothing between runs.
Introduced in M1B.

Amended 2026-11-29 (record only, M4): the rule carries over unchanged to
firmware 1.3.1 and to both successors of REQ-TEST-005 — the local virtual
HEM (REQ-TEST-007) and the physical unit after its upgrade (REQ-TEST-009);
`depends_on` names them instead of the superseded REQ-TEST-005. A label on
1.3.1 is 1..64 printable ASCII ([OAS] 4964-4965, 11104-11106), which the
helper's `EHEMTEST-<time>-<n>` labels satisfy. The keys the simulated
authenticator pairs (REQ-TEST-013) are test keys in this sense and carry
the prefix too. On a fresh local module the sweep finds nothing; on a
module that is not yet initialised its login fails, which is correct — the
module has to be initialised first (REQ-TEST-012).

**Acceptance criteria:**
- [x] A shared helper produces unique labels `EHEMTEST-<time>-<n>`, records
      every key it creates, and deletes them in teardown — also after a
      failed test body.
- [x] A sweep at the start of the integration run deletes leftover
      `EHEMTEST` keys from interrupted earlier runs (Vitest global setup of
      the device configuration).
- [x] No integration or attended test creates a key with a label outside
      the helper (grep-checkable; enforced by a unit test).
- [x] No test deletes a key it did not create or sweep by prefix (review
      criterion at the B gate) — reviewed 2026-10-20 (see REQ-TEST-005).
- [x] (M1B) after the full M1B run the device lists no `EHEMTEST` key —
      2026-10-20 [device]: the sweep before the gate run found none, and
      the `device-policy` listing after it found none.
