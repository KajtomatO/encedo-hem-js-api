---
id: STEP-M4A-140
title: "ExDSA raw r||s, deterministic, prehashed ECDSA, Ed25519ctx; HMAC hash 1.3.1"
milestone: M4A
implements: ["REQ-OPS-001", "REQ-OPS-005", "REQ-OPS-006", "REQ-OPS-007"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: ["ea1437f", "60d5b5a", "2cfce81", "e21dbb6", "df15c20", "779405f", "1eddafe"]
  tests: ["tests/unit/crypto-sign-verify.test.ts", "tests/unit/crypto.test.ts", "tests/unit/crypto-ecdh.test.ts", "tests/integration/signatures.test.ts", "tests/integration/crypto.test.ts"]
  notes: "Implementation (2026-11-29): src/api/crypto.ts - SIGNATURE_ALGORITHMS gains the prehashed 'ECDSA' (fourth, nine entries, OAS 11911-11927); SignParams.det (sent only as det: true; false / undefined send nothing; non-boolean refused); VerifyParams.det typed undefined and refused when given; signBody(params, verify) checks every key-independent rule before sending: alg list, ctx 1..255 only with Ed25519ph / Ed25519ctx / Ed448 / Ed448ph, Ed25519ctx requires ctx (OAS 5816-5823, 5943-5951), det: true refused with EdDSA (OAS 11936-11941), ECDSA digest 20..64 B, with det exactly 32 / 48 / 64 B (OAS 11902-11910); verify caps sign at 148 B (new export MAX_EXDSA_SIGNATURE_BYTES, OAS 11977-11985). TSDoc of sign / verify / SignParams / VerifyParams: raw r || s (IEEE P1363) 64 / 96 / 132 / 64 B, Ed25519 64, Ed448 114, ECDSA takes the digest, det, statuses 400 (no ExDSA flag incl. a SECP key without the ExDSA mode, alg off the curve) / 404 / 406 (library only, sign) / 409, DER refused by the device on verify, imported public keys. crypto.hmac TSDoc: SHA2-* / SHA3-* keys, every failure incl. an unknown key 406 HemOperationFailedError on this route (OAS 5348-5351), 409 state; mode-0 alg still refused (quirk 10). src/api/peer.ts MAX_PEER_PUBKEY_BYTES = 70 (internal), applied by addAgreedKey to every agreed-key operation (hmac, hmacVerify, encrypt, decrypt, wrap, unwrap; shared pubkey schema OAS 11650-11660); crypto.ecdh left to STEP-M4A-160. Verify stays fail-closed (invokeVerify / required verified untouched, STEP-M4A-030). Surface: npm run surface:update - additions MAX_EXDSA_SIGNATURE_BYTES, SignParams.det, VerifyParams.det; one changed entry SIGNATURE_ALGORITHMS edited into tests/surface/public-api.txt by hand and named in docs/MIGRATION-1.0.md. Migration notes: 'ECDSA signatures are raw r || s, not DER' now Done; new items 'ExDSA sign and verify: SIGNATURE_ALGORITHMS gains ECDSA, det, and the 1.3.1 rules', 'Agreed-key modes: a raw peer key is at most 70 bytes', 'HMAC with a stored key: a missing key stays 406'. CHANGELOG Unreleased: 'Breaking - ExDSA sign and verify on firmware 1.3.1', 'Changed - agreed-key peer cap'. Unit: tests/unit/crypto-sign-verify.test.ts (nine-algorithm list, det bodies for the three hashed ECDSA algs, prehashed digests 20/32/48/64 and with det 32/48/64, 17 sign refusals and 13 more verify refusals with zero requests, det: false with EdDSA, 400/404/406/409 on sign, 400/404/409 on verify, 1.3.1 verify bodies, a raw P-256 r || s fixture made once with Web Crypto returned unchanged by sign and verified by Web Crypto in Node and Chromium, altered signature false); tests/unit/crypto.test.ts (hmac 406 not HemNotFoundError, 409, mode-0 alg refused); tests/unit/crypto-ecdh.test.ts (70-byte peer sent, 71 refused, all six agreed-key operations). npm run check: 149 files, 4662 tests passed (2 skipped, as before) in Node v24 and headless Chromium. The itLater todo of STEP-M4A-140 (P-256 DER) in tests/integration/signatures.test.ts is a real it() again with its verifies: REQ-OPS-006, REQ-OPS-007 tag: raw 64-byte signature, Web Crypto verifies it against the compressed point (Node raw import) without conversion, device true / false; derToRaw and the P-256 decompression helpers removed. Live: EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T110808Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), fwv 'Encedo nGINE FW v1.3.1-sim', https://test.localhost:18443, Compose project hem-js: PASSED on both legs (none, all) - integration 19 files, 103 passed (4 todo of later steps), disposable 5 files, 14 passed, leak check clean, no container or volume of hem-js left. Both legs: P-256 / P-384 / P-521 hashed and prehashed 64 / 96 / 132 B, Web Crypto and device verify true; secp256k1 64; Ed25519 64 (Web Crypto true); Ed448 / Ed448ph 114; Ed25519ctx 64, true with its context, false with another; det twice byte-equal (also prehashed, equal to hashed), random differ; ECDH-mode SECP256R1 sign 400 HemBadRequestError; DER (71/72 B) verify 400; Web Crypto P-256 signature on an imported ExDSA key true / other message false, sign with it 400; HMAC hash (tests/integration/crypto.test.ts, REQ-OPS-001 re-run) 32 B, deterministic, differs for another message; hmac verify round trip true / false; D-10 unchanged. No difference from the OAS; run entry in docs/FW-1.3.1-DIFFERENCES.md. REQ boxes ticked (revision bumped): REQ-OPS-006 rev 5 (boxes 2-5 and the live box; (M4B) open); REQ-OPS-007 rev 6 (boxes 3-4 and the live box; (M4B) open). REQ-OPS-001 (all boxes already checked; the live re-run passed) and REQ-OPS-005 (only (M4B) open) not edited. Decisions (conservative, under the standing approval; on the STEP-M4A-290 review list): det: false accepted with every algorithm and not sent; VerifyParams.det typed undefined; MAX_EXDSA_SIGNATURE_BYTES exported, MAX_PEER_PUBKEY_BYTES internal; the 70-byte peer cap on all agreed-key operations, not only HMAC; the ECDSA signature length per curve left to the device. No user decision was needed beyond these. Nothing touched a physical device, a hosted module or a hem.env file; api.encedo.com was contacted only by the harness check-ins. Review (2026-11-29): one finding, accepted - the CryptoApi.sign TSDoc said a context is sent only with the ph and ctx variants, leaving out plain Ed448; reworded to name Ed25519ph, Ed25519ctx, Ed448 and Ed448ph (OAS 11933-11935), which verify inherits (1eddafe). Comment-only, no behaviour change, so the live run 20261129T110808Z stands. Final npm run check: 149 files, 4662 tests passed (2 skipped) in Node v24 and headless Chromium."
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
- [x] Raw signatures, `det`, `ECDSA` prehash and `Ed25519ctx` rules bound and documented.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
