---
id: STEP-M3B-030
title: Administration live: config write and restore, CSR, self-test, attestation, certificate write expecting 406
milestone: M3B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
depends_on: ["STEP-M3B-020"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** The non-destructive administration calls are run on the device and their `(M3B)` boxes settled.

**Notes:**
- Integration tests under `tests/integration/`: a setting chosen by the
  user (proposal: `allowKeysearch`, read → change → restore), CSR
  generation, self-test with its duration, attestation material, and the
  attestation-certificate write with the material the device returned —
  expected to answer 406 (certificate already provisioned) on an
  initialised secure element; the binding and the mapping are exercised,
  the write itself cannot succeed (user decision 2026-11-03).
- Settles REQ-SYS-012, 015, 018, 019, 027.

**Definition of done**
- [ ] Integration tests green on the device; findings next to the `(M3B)` boxes.
- [ ] Any device behaviour that differs from the sources recorded in ARCHITECTURE.md §6.
