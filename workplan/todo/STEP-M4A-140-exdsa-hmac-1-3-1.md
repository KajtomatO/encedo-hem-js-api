---
id: STEP-M4A-140
title: "ExDSA raw r||s, deterministic, prehashed ECDSA, Ed25519ctx; HMAC hash 1.3.1"
milestone: M4A
implements: ["REQ-OPS-001", "REQ-OPS-005", "REQ-OPS-006", "REQ-OPS-007"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** ECDSA signatures in and out are raw `r || s`, verifiable with Web Crypto without conversion; `det` and the prehashed `ECDSA` algorithm are available; `Ed25519ctx` requires a context; HMAC hash and verify send the 1.3.1 bodies and document the 1.3.1 statuses.

**Notes:**
- `POST /api/crypto/exdsa/sign` [OAS] 5735-5863 and `/exdsa/verify`
  [OAS] 5864-5987 (schemas 11888-12021): raw `r || s` [OAS] 436; `det`
  (deterministic) and the prehashed `ECDSA` algorithm, `Ed25519ctx` needs
  `ctx` [OAS] 439-441; message caps per algorithm in the schemas.
  `POST /api/crypto/hmac/hash` [OAS] 5295-5435: `alg` validated but ignored
  with a stored key (5308-5309, quirk 10 still holds); a missing key stays
  406 here (5348-5351); `POST /api/crypto/hmac/verify` [OAS] 5437-5571
  bodies (the result is STEP-M4A-030). Peer public keys ≤ 70 B.
- `src/api/crypto.ts`: `SIGNATURE_ALGORITHMS + 'ECDSA'`, `det` option,
  `ctx` rules, TSDoc (raw format, statuses); `src/api/peer.ts` caps.
- Migration note: DER → raw `r || s` for sign and verify.
- Unit: request bodies per algorithm; a raw P-256 signature from a fixture
  verified with Web Crypto (IEEE P1363 is Web Crypto's format).
  Live (integration): P-256 and Ed25519 signatures verify locally without
  conversion; two `det: true` signatures are byte-equal; prehashed ECDSA
  verifies; HMAC hash/verify round trip.
- `(M4B)`: REQ-OPS-005, 006, 007 on the physical unit. Size M.

**Definition of done**
- [ ] Raw signatures, `det`, `ECDSA` prehash and `Ed25519ctx` rules bound and documented.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
