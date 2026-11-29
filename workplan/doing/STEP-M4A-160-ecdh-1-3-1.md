---
id: STEP-M4A-160
title: "ECDH 1.3.1: raw-Z policy 403, full-length Z, hashed outputs, hkdf_args"
milestone: M4A
implements: ["REQ-API-009", "REQ-OPS-010", "REQ-OPS-016", "REQ-TEST-014"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-100", "STEP-M4A-150"]
evidence:
  commits: ["93612e1", "8bbeeb2", "9a5e25e", "954a9aa", "adcc6b9"]
  tests: ["tests/unit/crypto-ecdh.test.ts", "tests/unit/conformance.test.ts", "tests/integration/ecdh.test.ts"]
  notes: "Implementation (2026-11-29): src/api/crypto.ts - crypto.ecdh: raw peer capped at 70 B (peerFields maxPubkeyBytes, OAS 11650-11660); an HKDF-* alg refused locally with a message naming crypto.ecdhHkdf, other non-hash names as before; a 403 to a request without alg re-raised as HemForbiddenError (status 403 kept, copyError) whose message names the raw_ecdh_enabled policy, the ECDH_RAW / ECDH_RAW,ExDSA key modes, alg / crypto.ecdhHkdf and the scope reading (OAS 6590-6599, 6699-6703); CRYPTO_ECDH sensitive. New crypto.ecdhHkdf(params: EcdhHkdfParams): Promise<Uint8Array[]> with spec CRYPTO_ECDH_HKDF (same path, required hkdf, sensitive): body {kid, ext_kid|pubkey, alg, hkdf_args}, always hkdf_args (also for one derivation), never the single hkdf_* fields; each item only the given fields (hkdf_salt, hkdf_ctx, hkdf_len); checked before sending: alg one of ECDH_HKDF_ALGORITHMS, 1..8 derivations, item an object, salt / info 1..128 B, info not starting with encedo-, length integer 16..128; reply: no ecdh beside hkdf, hkdf an array of exactly n base64 outputs of the requested or default (32 / 48 / 64) length, else HemProtocolError naming only the position. The HKDF field builders are shared with the agreed-key mode (hkdfInfoField / hkdfSaltField, used by addAgreedKey too). New exports ECDH_HKDF_ALGORITHMS, EcdhHkdfAlgorithm, EcdhHkdfParams, HkdfDerivation (salt, info, length), MAX_ECDH_HKDF_DERIVATIONS 8, MIN_HKDF_OUTPUT_BYTES 16, MAX_HKDF_OUTPUT_BYTES 128. TSDoc of ecdh rewritten (curves incl. Ed25519+ECDH, peer forms, full raw lengths per curve, the raw-secret rule and its 403 after the agreement, 400 / 403 / 404 / 406 / 409 meanings, HKDF names refused) and of ecdhHkdf; HemForbiddenError TSDoc names the ECDH_RAW flag. hkdf_args limits: 8 full items (128 B salt and info, 67 B pubkey) fit 7300 B, 128 tokens and 8 levels (unit test). Surface (npm run surface:update): additions only (CryptoApi.ecdhHkdf, EcdhHkdfParams.*, HkdfDerivation.*, the constants and types above); changed outcomes under unchanged signatures named in docs/MIGRATION-1.0.md, new item 'ECDH: the raw secret needs the policy or an ECDH_RAW key, and comes at full length' (403, full length, 400 / 404 / 406, 70-byte cap, HKDF names refused). CHANGELOG Unreleased: 'Breaking - ECDH on firmware 1.3.1', 'Added - crypto.ecdhHkdf'. docs/COVERAGE.md postCryptoEcdh row names crypto.ecdh and crypto.ecdhHkdf; README example (digest, ECDH_RAW raw, ecdhHkdf). Unit: tests/unit/crypto-ecdh.test.ts (ecdh: 400 / 404 / 406 / 409 classes, 403 hint without alg and none with alg, alg refusals incl. the three HKDF names, 70 / 71 B pubkey, full-length secrets returned; ecdhHkdf: bodies, scope, order, defaults, eight full items within the body limits, constants, 28 refusals with zero requests, encedo vs encedo-, eight reply-shape HemProtocolError cases, error classes, plain HTTP, RFC 5869 A.1 reproduced with Web Crypto HKDF from the fields sent; REQ-API-009: ecdh and ecdhHkdf errors for a 200 without the field, a non-JSON 200 and four malformed hkdf replies carry no secret); tests/unit/conformance.test.ts (sample, scope, optional base64 fields in hkdf_args, 9 boundary vectors, the fake device answers hkdf_args). No itLater named this step. Live: tests/integration/ecdh.test.ts reworked: the 1.2.2 quirk-9 exploration test replaced by the full-length ECDH_RAW P-384 / P-521 test; new ECDH_RAW X25519 test (pubkey and stored peer) and ecdhHkdf test (three HKDF-SHA2-256 derivations + one HKDF-SHA2-512 128 B through a stored peer); the mode-ECDH raw tests assert the branch of the module's policy (REQ-TEST-014) and the SHA2-384 digest is now asserted equal to the local digest. EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T123819Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), fwv 'Encedo nGINE FW v1.3.1-sim', https://test.localhost:18443, Compose project hem-js: PASSED on both legs (none, all) - integration 19 files, 114 passed, disposable 5 files, 14 passed, leak check clean, no container or volume of hem-js left. Results in docs/FW-1.3.1-DIFFERENCES.md (run entry; no difference from the OAS). A first run (20261129T122855Z) failed on leg none only: the HKDF test imported the same local public key as the stored-peer test, so the deterministic KID gave 409 (OAS: duplicate key); fixed with a fresh local peer (adcc6b9; leg all of that run already ran the fixed file), then the full re-run above. REQ boxes ticked (revision bumped): REQ-OPS-010 rev 5 (boxes 3-5 and both live legs); REQ-OPS-016 rev 2 (boxes 1-4); REQ-TEST-014 rev 4 (box 2 confirmation appended, already ticked). Open: REQ-OPS-010 / 016 (M4B) boxes; REQ-API-009 box 4 not ticked (ECDH and ecdhHkdf now covered; KDF, OTP, random, ML-KEM, X-Wing, HPKE belong to STEP-M4A-170..190); REQ-TEST-014 box 3 (STEP-M4A-290). Decisions (conservative, under the standing approval; appended to the STEP-M4A-290 review list): separate crypto.ecdhHkdf call always sending hkdf_args; HkdfDerivation members named salt / info / length; the encedo- prefix checked on the info only; the raw 403 stays HemForbiddenError with an extended message (no new class); the ecdhHkdf reply decoded tolerantly but count- and length-checked, the ecdh reply not length-checked; both specs sensitive. Nothing touched a physical device, a hosted module or a hem.env file; npm run check: 150 files, 4964 tests passed (2 skipped, as before) in Node v24 and headless Chromium. api.encedo.com was contacted only by the harness check-ins."
reopened: []
cancelled: null
---

**Goal:** `crypto.ecdh()` returns the full-length shared secret where the policy or key mode allows it and reports the 403 with a hint otherwise; hashed outputs and the on-device HKDF (`hkdf_args`) are available.

**Notes:**
- `POST /api/crypto/ecdh` [OAS] 6575-6737, schemas 12250-12362: without
  `alg` the raw `Z` only with policy `raw_ecdh_enabled` or an `ECDH_RAW`
  key, else 403 after the agreement [OAS] 474-477, 6590-6599, 6700-6703;
  full-length `Z` (12355-12356); hashed outputs; `hkdf_args` with 1..8
  derivations (12313-12346), `encedo-` prefix refused [OAS] 385-387; peer
  ≤ 70 B.
- `src/api/crypto.ts`: `ecdh` docs and the 403 hint (policy or `ECDH_RAW`,
  from STEP-M4A-100), a new `ecdhHkdf` call or option (REQ-OPS-016; shares
  the HKDF field builders of STEP-M4A-150), `sensitive` replies.
- REQ-TEST-014: the raw branch is read from `system.config()` and asserted
  per leg.
- Unit: bodies, the 403 mapping, `hkdf_args` limits (8, depth, token count).
  Live (integration, both legs): raw ECDH with an `ECDH` key → 403 on `0x0`,
  secret on `0x7`; an `ECDH_RAW` X25519 key's `Z` equals a local Web Crypto
  X25519; an HKDF output equals the local derivation.
- `(M4B)`: REQ-OPS-010, 016 on the physical unit. Size M.

**Definition of done**
- [x] Raw-Z rule, full `Z`, hashed outputs and `hkdf_args` bound; both policy branches asserted live.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
