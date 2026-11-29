---
id: STEP-M4A-210
title: "Logger and storage 1.3.1: logger-key proof label and verification, key with nonce, list page size and statistics, file id, format v2, 409; storage disks 0..1, 403"
milestone: M4A
implements: ["REQ-API-004", "REQ-API-011", "REQ-SYS-009", "REQ-SYS-010", "REQ-SYS-011", "REQ-SYS-030", "REQ-SYS-031", "REQ-SYS-040", "REQ-SYS-041"]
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

**Goal:** The audit-log calls follow 1.3.1 — the logger-key proof over `encedo-logger-key:v1:` ‖ nonce can be checked locally, a caller challenge is supported, listings take a page size, either-case file ids parse, the open file reports 409 and a short body is detected — and storage lock/unlock report the 1.3.1 statuses.

**Notes:**
- `GET /api/logger/key` [OAS] 7988-8046 (proof label ‖ nonce,
  [OAS] 512-513); `GET /api/logger/key/{nonce}` [OAS] 8047-8086 (nonce
  base64url 32..64 B, 9050-9062); `GET /api/logger/list`, `/{offset}`,
  `/{offset}/{limit}` [OAS] 8087-8228 (limit 0 → 400, > 128 capped, 9075;
  page statistics; ids either case 12838-12843); `GET /api/logger/{file}`
  [OAS] 8229-8336 (format v2 with signed lines [OAS] 442, 514-523; the open
  file 409; an I/O error can cut the body short). Storage
  `GET /api/storage/lock` [OAS] 7802-7865, `/unlock` 7866-7918,
  `/unlock/rw` 7919-7954, `/unlock/ro` 7955-7987 (disks 0..1; a bad disk
  digit 403, 7852-7856; mass-storage builds only, REQ-API-011).
- `src/api/logger.ts`: `LOGGER_KEY_PROOF_LABEL`, a local proof check
  (REQ-SYS-041) with Web Crypto Ed25519 — feature-detected, since not every
  browser has it (the outcome when absent decided and documented);
  `logger.keyChallenge(nonce)` (REQ-SYS-040, reply nonce must equal the
  challenge); list `limit`, statistics, either-case ids (today rejected);
  download 409 and a length check against `Content-Length`
  (REQ-API-004 bytes verbatim). `src/api/storage.ts`: 403 docs; the plain
  `/api/storage/unlock` (mode from the token scope) reachable through a
  public call, as REQ-API-017 requires.
- Unit: paths, nonce encoding, proof vectors (RFC 8032 key), list parsing,
  409 and short-body cases, storage statuses. Live (integration): the
  logger-key proof and a challenge proof verify locally; list paging with
  a limit; a v2 file downloaded; the open file 409. Live (disposable — on
  hardware it changes what the USB host sees): lock, unlock `ro` / `rw` on
  disks 0 and 1 (on the simulator state only).
- `(M4B)`: proofs, v2 header and line terminators, the USB host view
  (REQ-SYS-009, 010, 011, 030, 031, 040, 041). Size M.

**Definition of done**
- [ ] Proof label, challenge, local check, list page size, id case, 409 and short-body handling; storage statuses and the plain unlock path.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
