---
id: STEP-M4A-150
title: "Cipher and wrap 1.3.1: ECB removed, ChaCha20-Poly1305, GCM IV, aad, hkdf_ctx + hkdf_salt, encedo- prefix, KEK size, unwrap 2064"
milestone: M4A
implements: ["REQ-API-005", "REQ-API-009", "REQ-API-019", "REQ-OPS-002", "REQ-OPS-003", "REQ-OPS-008", "REQ-OPS-009", "REQ-OPS-015"]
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

**Goal:** Encrypt, decrypt, wrap and unwrap speak 1.3.1: no ECB, ChaCha20-Poly1305 available, GCM with a 12-byte IV (decrypt 12 or 16), `aad` 1..256 B, ciphertexts up to 2064 B, and the agreed-key modes send `hkdf_ctx` and `hkdf_salt` — the 1.2.2 `ctx` field, which 1.3.1 silently ignores, is gone.

**Notes:**
- `POST /api/crypto/cipher/encrypt` [OAS] 5988-6143, `/decrypt`
  [OAS] 6144-6292, `/wrap` [OAS] 6293-6434, `/unwrap` [OAS] 6435-6574;
  schemas 11662-11722, 12023-12248. ECB removed [OAS] 11708-11709;
  ChaCha20-Poly1305 and `aad` up to 256 B [OAS] 439-441; agreed-key
  derivation input `hkdf_ctx` + `hkdf_salt` [OAS] 11662-11679, unknown
  fields ignored [OAS] 85-86 (today's `ctx` is a silent no-op — the
  highest-priority silent bug); a caller context starting with `encedo-`
  is 400 [OAS] 385-387; the KEK in mode 0 must have the exact key size.
- `src/api/crypto.ts`: `CIPHER_ALGORITHMS`, `cipherMode`, `encrypt`,
  `decrypt`, `addAad`, `addAgreedKey` (`ctx` → `hkdf_ctx`, new `hkdf_salt`,
  1..128 B, prefix refusal), `MAX_HKDF_CONTEXT_BYTES`, unwrap cap 2064; the
  agreed-key fields are shared with `hmac/hash` modes 1/2 (REQ-OPS-015).
  REQ-API-009 / REQ-API-019: plaintexts and unwrapped keys are `sensitive`;
  empty optional binaries refused.
- Migration notes: ECB gone, `ctx` → `hkdfCtx`/`hkdfSalt`, GCM IV.
- Unit: bodies per algorithm and mode; the local GCM derivation check of
  REQ-OPS-015 (HKDF with Web Crypto) against a fixture. Live (integration):
  AES-GCM, AES-CBC and ChaCha20-Poly1305 round trips; an altered GCM tag
  fails; wrap/unwrap round trip and a flipped bit; agreed-key HMAC equality
  with a local computation.
- REQ-API-005 boxes 1-2, left open by STEP-M4A-100: the 2064-byte decrypt /
  unwrap ciphertext is accepted and 2065 bytes refused before sending, which
  closes the boundary vectors of the size limits.
- `(M4B)`: REQ-OPS-002, 003, 008, 009, 015 on the physical unit. Size L.

**Definition of done**
- [ ] ECB removed, ChaCha20-Poly1305 and the IV/aad/size rules in place; `hkdf_ctx`/`hkdf_salt` sent; prefix refused.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
