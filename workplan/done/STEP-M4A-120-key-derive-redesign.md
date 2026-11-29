---
id: STEP-M4A-120
title: "Key derive redesign: HKDF-SHA512, optional peer for an HMAC parent, hkdf_salt, SHA1 and SECP targets, 409 duplicate"
milestone: M4A
implements: ["REQ-KEY-009", "REQ-KEY-014", "REQ-TEST-011"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-100"]
evidence:
  commits: ["c933815", "40b80f3", "e3ef241", "c81c3a0", "7bdcf3f", "7cb2c08", "5008cbe"]
  tests: ["tests/unit/keys-update-import-derive.test.ts", "tests/unit/keys-derive-kdf.test.ts", "tests/unit/keys-derive-docs.node.test.ts", "tests/integration/keys-derive.test.ts", "tests/integration/keys-secp-mode.test.ts", "tests/integration/keys-m2.test.ts"]
  notes: "Implementation (2026-11-29): src/api/keymgmt.ts \u2014 DeriveKeyParams.peer optional (peer?: KeyPeer | undefined; absent = an HMAC SHA2-256/384/512 parent, no peer member sent, OAS 5142-5153), new DeriveKeyParams.hkdfSalt (1..128 B, sent last as hkdf_salt, empty refused, OAS 11629-11636, REQ-API-019); checks in the device order kid -> label -> type -> peer -> mode -> descr -> hkdf_salt (OAS 5178-5183); a raw peer capped at 67 B (MAX_DERIVE_PEER_PUBKEY_BYTES, internal; P-521 compressed point, the C SDK's cap; wire limit 70, OAS 11603-11611); scope keymgmt:gen kept; 409 re-messaged (the derived key is already stored among: storage full, FLS, busy / not initialised) and 406 re-messaged (unknown or unsuitable parent or peer incl. HPKE-only, another curve, wrong peer length / invalid point, no peer and not an HMAC SHA2 key, or an HKDF / storage failure); a 400 and a 503 keep their messages; the echo guard kept as a defence. src/api/peer.ts \u2014 optionalPeerFields (undefined = no fields; null and {} refused) and a max option on validatePubkey / peerFields (ECDH keeps the strict peer without a cap). src/api/key-type.ts \u2014 DERIVABLE_KEY_TYPES gains SHA1 (18, OAS 11590-11596). TSDoc of KeysApi.derive and DeriveKeyParams: IKM rules, HKDF-SHA512 salt/info formula, output lengths, SECP scalar reduction (FIPS 186-5 A.2.1), key id rule (OAS 4738-4740), targets, SECP mode ECDH default, no ATT, 1.2.x keys not reproduced, 409/406 meanings, scope. ARCHITECTURE.md \u00a76 quirks 4, 12, 21 marked history. README: an HMAC-parent example and a 'Key derivation is reproducible' bullet. Surface: npm run surface:update reported DERIVABLE_KEY_TYPES (SHA1 added) and DeriveKeyParams.peer (now optional) as changed and DeriveKeyParams.hkdfSalt as added; the two changed entries edited into tests/surface/public-api.txt by hand and named in docs/MIGRATION-1.0.md (new item 'Key derive: the peer is optional, hkdfSalt, SHA1 and SECP* targets, a reproducible KDF', with the changed outcomes 409 / 406 / SECP targets / not reproduced; the 'Already exists' item now says derive is done). CHANGELOG Unreleased: 'Breaking \u2014 key derive redesigned'. Unit: bodies over the 18 targets with ext_kid and with no peer (scope keymgmt:gen, mode ECDH for SECP* only); hkdf_salt last, the OAS hmacParent example (dGVuYW50LTQy); bounds sent (67-byte peer, 1- and 128-byte salt); refusals with zero requests (both peers, peer null / {}, 68-byte or non-Uint8Array pubkey, salt empty / 129 B / string / null, MLKEM512, bad mode, HPKE for AES256 / SHA1 / ED25519 / SECP256K1); 406 / 409 messages, 503 and 400 unchanged; echo guard. tests/unit/keys-derive-kdf.test.ts: tests/support/derive-ref.ts (Web Crypto HKDF-SHA512, SECP reduction, SHA-1 key id) reproduces vectors computed independently with Python hmac/hashlib from the RFC 7748 \u00a76.1 X25519 keys \u2014 SHA2-256 with and without salt, an HMAC-parent child, AES256, SHA1, the SECP256R1 scalar, all 18 output lengths. tests/unit/keys-derive-docs.node.test.ts holds the TSDoc and the migration item. npm run check (after c81c3a0): 147 files, 4408 tests passed (2 skipped, as before) in Node v24.21.0 and headless Chromium. (The first check of 40b80f3 failed operation-docs on 'Introduced in M2;' \u2014 fixed in c81c3a0 before any claim.) Live: EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T100117Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), fwv 'Encedo nGINE FW v1.3.1-sim', https://test.localhost:18443, Compose project hem-js: PASSED on both legs (none, all) \u2014 integration 18 files, 91 passed (5 todo of later steps), disposable 5 files, 14 passed, leak check clean, no container or volume of hem-js left. Findings (both legs, no difference from the OAS): SHA2-256 from a CURVE25519 parent and a local X25519 peer byte-exact with and without a 16-byte salt (device HMAC = local HMAC, key id = SHA-1 of the key); an HMAC-parent SHA2-256 child byte-exact; SHA1, CURVE25519 and SECP256R1 targets byte-exact by key id and public key; derived types SHA2-256, AES256, SHA1, PKEY,ECDH,CURVE25519, PKEY,ECDH,SECP256R1 (no ATT); a SECP256R1 target from a P-256 parent without mode is PKEY,ECDH,SECP256R1 and completes an ECDH; the same derive again 409 HemDeviceStateError (three cases); HPKE-only and peerless CURVE25519 parents 406 HemOperationFailedError; EHEMTEST-NOT-A-TYPE and MLKEM768 targets sent through the binding core 400, nothing created. Run entry in docs/FW-1.3.1-DIFFERENCES.md. The itLater todo of this step (keys-secp-mode SECP derive target) is a real test with its verifies: REQ-KEY-009 tag back; the 1.2.2 echo probe of keys-m2 is replaced by the 1.3.1 400 (REQ-TEST-011). REQ boxes ticked: REQ-KEY-009 rev 7 (body, validation, 409/406, documentation, both live boxes; the (M4B) box open); REQ-API-002 rev 9 (partial note on the TSDoc box: keys.derive done); REQ-TEST-011 rev 3 (note on box 2; no box changed). REQ-KEY-014 needed no edit (derive's EXTAID refusal was closed by STEP-M4A-100). Decisions (on the STEP-M4A-290 review list): scope keymgmt:gen and the echo guard kept; peer null / {} refused; the 67-byte cap for derive only; salt and peer caps internal; only 406 / 409 re-messaged; no public local-derive helper (test helper only); record-returning form and return_pubkey left to STEP-M4A-130. No user decision was needed beyond these. Not done here (reviewers next): the trace matrix and the move to done. Nothing touched a physical device, a hosted module or a hem.env file; api.encedo.com was contacted only by the harness check-ins. Finalized 2026-11-29: review found nothing to fix, so no code changed and the live run 20261129T100117Z stands; final npm run check on 5008cbe: 147 files, 4408 tests passed (2 skipped) in Node and Chromium; trace matrix regenerated."
reopened: []
cancelled: null
---

**Goal:** `keys.derive()` implements the 1.3.1 derivation: ECDH with a peer, or an HMAC SHA2 parent with no peer; HKDF-SHA512 with an optional salt and the documented info string, reproducible off the device; 18 target types incl. `SHA1` and `SECP*`; duplicates report 409.

**Notes:**
- `POST /api/keymgmt/derive` [OAS] 5132-5290, request 11576-11640:
  IKM = ECDH(kid, `ext_kid` or `pubkey`) or, with neither, the secret of an
  HMAC SHA2-256/384/512 parent; both peers → 400 [OAS] 5142-5153; KDF
  HKDF-SHA512, salt `hkdf_salt` (1..128 B, 11629-11636), info
  `encedo-derive:v1:<target type lowercase>` [OAS] 5155-5162; `SECP*`
  targets by scalar reduction [OAS] 5158, 5164-5167; six modes; descr ≤ 128
  B with `EXTAID` refused; duplicate 409 [OAS] 5170-5171; ML-KEM/ML-DSA or
  unknown targets 400; IKM failures 406. 1.2.x-derived keys are not
  reproducible [OAS] 5155-5162. Scope stays `keymgmt:gen` (both
  `keymgmt:gen` and `keymgmt:derive` grant, [OAS] 282, 285).
- `src/api/keymgmt.ts` (`DeriveKeyParams.peer?`, `hkdfSalt?`, TSDoc with the
  formula), `src/api/peer.ts` (an optional-peer variant; ECDH keeps the
  strict one), `src/api/key-type.ts` (`DERIVABLE_KEY_TYPES + SHA1`). The
  echo guard (reply kid = source kid → `HemProtocolError`) is kept as
  defence; quirks 4, 12, 21 become history.
- The former `(M2B)` box of REQ-KEY-009 (no `SECP*` derive, quirk 21) is
  a virtual-HEM criterion now: a `SECP256R1` target derives.
- REQ-TEST-011: the 1.2.2 derive record is removed from the live tests.
- Unit: HKDF-SHA512 with Web Crypto reproduces the derived secret for
  HMAC targets (with and without salt, HMAC and X25519 parents).
  Live (integration): derive an `SHA2-256` key and compare a device HMAC
  with a local HMAC under the locally derived key; `SECP256R1` target;
  second identical derive 409; HPKE-only parent 406.
- `(M4B)`: the `SECP256R1` no-mode derive and the byte-exact case on the
  physical unit (REQ-KEY-009). Size M.

**Definition of done**
- [x] Optional peer, salt, `SHA1`, `SECP*` targets and 409; derivation reproducible in a unit test; the former SECP box settled on the virtual HEM.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
